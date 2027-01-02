"""Locates FFmpeg and reads the properties of source media."""

import json
import os
import re
import shutil
import subprocess
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

# Keeps a console window from flashing up on Windows.
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)


class FfmpegUnavailableError(RuntimeError):
    pass


class RenderError(RuntimeError):
    pass


@dataclass(frozen=True)
class MediaInfo:
    """Display size of the picture (after rotation and pixel aspect) and audio."""

    width: int | None
    height: int | None
    has_audio: bool
    color_matrix: str | None = None
    # Needed for transparent WebM, which FFmpeg's own decoders flatten.
    decoder: str | None = None


def find_tool(name: str) -> str:
    configured = os.environ.get(f"VIDEO_EDITOR_{name.upper()}")
    path = shutil.which(configured or name)
    if path is None:
        raise FfmpegUnavailableError(
            f"{name} was not found. Install FFmpeg and add it to PATH, "
            f"or set VIDEO_EDITOR_{name.upper()} to its full path."
        )
    return path


@lru_cache
def reads_options_from_files(ffmpeg: str) -> bool:
    """FFmpeg 7 replaced -filter_complex_script with the generic -/option form."""
    output = subprocess.run(
        [ffmpeg, "-version"], capture_output=True, text=True, creationflags=NO_WINDOW
    ).stdout
    match = re.match(r"ffmpeg version n?(\d+)\.", output)
    return match is None or int(match.group(1)) >= 7


def probe(path: Path) -> MediaInfo:
    result = subprocess.run(
        [find_tool("ffprobe"), "-v", "error", "-show_streams", "-of", "json", str(path)],
        capture_output=True,
        text=True,
        encoding="utf-8",
        creationflags=NO_WINDOW,
    )
    if result.returncode != 0:
        raise RenderError(f"Unable to read {path.name}: {result.stderr.strip()[-300:]}")
    streams = json.loads(result.stdout).get("streams", [])
    has_audio = any(stream.get("codec_type") == "audio" for stream in streams)
    video = next(
        (
            stream
            for stream in streams
            if stream.get("codec_type") == "video"
            and not stream.get("disposition", {}).get("attached_pic")
        ),
        None,
    )
    if video is None:
        return MediaInfo(None, None, has_audio)

    width, height = int(video["width"]), int(video["height"])
    ratio = re.fullmatch(r"(\d+):(\d+)", video.get("sample_aspect_ratio", ""))
    if ratio and int(ratio[1]) and int(ratio[2]):
        width = max(1, round(width * int(ratio[1]) / int(ratio[2])))
    if _rotation(video) % 180 == 90:
        width, height = height, width

    matrix = video.get("color_space")
    if matrix in (None, "unknown"):
        # Browsers treat untagged HD video as BT.709; FFmpeg would assume BT.601.
        matrix = "bt709" if int(video["height"]) >= 720 else "smpte170m"
    tags = {key.lower(): value for key, value in video.get("tags", {}).items()}
    decoder = _ALPHA_DECODERS.get(video.get("codec_name")) if tags.get("alpha_mode") == "1" else None
    return MediaInfo(width, height, has_audio, _SCALE_MATRICES.get(matrix), decoder)


_ALPHA_DECODERS = {"vp8": "libvpx", "vp9": "libvpx-vp9"}


_SCALE_MATRICES = {
    "bt709": "bt709",
    "smpte170m": "smpte170m",
    "bt470bg": "bt470",
    "smpte240m": "smpte240m",
    "fcc": "fcc",
    "bt2020nc": "bt2020",
}


def _rotation(stream: dict) -> int:
    for side_data in stream.get("side_data_list", []):
        if "rotation" in side_data:
            return round(float(side_data["rotation"])) % 360
    return round(float(stream.get("tags", {}).get("rotate", 0))) % 360
