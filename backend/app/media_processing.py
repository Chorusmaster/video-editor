"""Prepares uploaded media: animated pictures and sound levels."""

import math
import subprocess
import sys
import tempfile
from array import array
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageFilter

from app.rendering.tools import NO_WINDOW, find_tool

# The editor relies on this number of levels per second of sound.
WAVEFORM_RATE = 100
_WAVEFORM_SAMPLES = 80
_MAX_ANIMATION_RATE = 50


class MediaProcessingError(RuntimeError):
    pass


@dataclass(frozen=True)
class Animation:
    width: int
    height: int
    duration: float


def is_animated(path: Path) -> bool:
    """Whether an image file (GIF, WebP, or PNG) has more than one frame."""
    try:
        with Image.open(path) as picture:
            return getattr(picture, "n_frames", 1) > 1
    except (OSError, SyntaxError, ValueError):
        return False


def convert_animation(source: Path, destination: Path) -> Animation:
    """Turns an animated image into a WebM video that keeps its transparency.

    Pillow decodes the frames, because many FFmpeg builds cannot read animated
    WebP. The timing matches what browsers do with the original file.
    """
    ffmpeg = find_tool("ffmpeg")
    try:
        with Image.open(source) as picture:
            _keep_transparency(picture)
            width, height = picture.size
            durations = [_frame_duration(picture, index) for index in range(picture.n_frames)]
            total = sum(durations)
            step = math.gcd(*durations)
            rate = min(_MAX_ANIMATION_RATE, 1000 / step)
            count = max(1, round(total * rate / 1000))
            _encode(ffmpeg, _frames(picture, durations, rate, count), (width, height), rate, destination)
    except (OSError, SyntaxError, ValueError) as error:
        raise MediaProcessingError(f"Unable to read the animation: {error}") from error
    return Animation(width, height, count / rate)


def _keep_transparency(picture: Image.Image) -> None:
    """Shows uncovered areas of a WebP as transparent, like browsers do.

    A file whose frames are all opaque, but smaller than the picture, is not
    marked as transparent. Pillow then drops the alpha its decoder provides.
    """
    if picture.format == "WEBP" and getattr(picture, "rawmode", None) == "RGBX":
        picture._mode, picture.rawmode = "RGBA", "RGBA"


def _frame_duration(picture: Image.Image, index: int) -> int:
    picture.seek(index)
    picture.load()
    duration = round(picture.info.get("duration") or 0)
    # Browsers slow such frames down, and files are made with that in mind.
    return 100 if duration <= 10 else duration


def _frames(
    picture: Image.Image, durations: list[int], rate: float, count: int
) -> Iterator[bytes]:
    shown, ends, data = -1, 0, b""
    for number in range(count):
        time = number * 1000 / rate
        # The small allowance keeps rounding from holding a frame too long.
        while shown < 0 or (time >= ends - 0.01 and shown < len(durations) - 1):
            shown += 1
            ends += durations[shown]
            picture.seek(shown)
            data = _without_dark_edges(picture.convert("RGBA")).tobytes()
        yield data


def _without_dark_edges(frame: Image.Image) -> Image.Image:
    """Continues colours under transparent pixels, where video blurs them."""
    alpha = frame.getchannel("A")
    if alpha.getextrema()[0] == 255:
        return frame
    surroundings = frame.convert("RGBa").filter(ImageFilter.BoxBlur(2)).convert("RGBA")
    colors = Image.composite(frame, surroundings, alpha.point(lambda value: 255 if value else 0))
    colors.putalpha(alpha)
    return colors


def _encode(
    ffmpeg: str,
    frames: Iterator[bytes],
    size: tuple[int, int],
    rate: float,
    destination: Path,
) -> None:
    command = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
        "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{size[0]}x{size[1]}",
        "-framerate", f"{rate:.6f}", "-i", "pipe:0",
        "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuva420p",
        "-c:v", "libvpx-vp9", "-crf", "18", "-b:v", "0", "-g", "30",
        "-auto-alt-ref", "0", "-row-mt", "1", "-cpu-used", "4",
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-f", "webm", str(destination),
    ]
    with tempfile.TemporaryFile() as log:
        process = subprocess.Popen(
            command, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=log,
            creationflags=NO_WINDOW,
        )
        assert process.stdin is not None
        try:
            for frame in frames:
                process.stdin.write(frame)
            process.stdin.close()
        except BrokenPipeError:
            pass  # FFmpeg stopped early and explains why in its log.
        except BaseException:
            process.kill()
            process.wait()
            raise
        if process.wait() != 0:
            log.seek(0)
            details = log.read().decode("utf-8", "replace").strip()
            raise MediaProcessingError(f"Unable to convert the animation: {details[-300:]}")


def read_waveform(path: Path) -> bytes:
    """Peak level of every 1/100 s of sound, one byte each; empty without sound."""
    process = subprocess.Popen(
        [
            find_tool("ffmpeg"), "-hide_banner", "-loglevel", "error", "-nostdin",
            "-i", str(path), "-map", "0:a:0?", "-ac", "1",
            "-af", "aresample=async=1:first_pts=0",
            "-ar", str(WAVEFORM_RATE * _WAVEFORM_SAMPLES), "-f", "s16le", "pipe:1",
        ],
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        creationflags=NO_WINDOW,
    )
    assert process.stdout is not None
    levels = bytearray()
    with process.stdout as stream:
        while block := stream.read(_WAVEFORM_SAMPLES * 2 * 1000):
            samples = array("h", block[: len(block) // 2 * 2])
            if sys.byteorder == "big":
                samples.byteswap()
            for start in range(0, len(samples), _WAVEFORM_SAMPLES):
                part = samples[start : start + _WAVEFORM_SAMPLES]
                levels.append(min(255, round(max(max(part), -min(part)) / 32767 * 255)))
    # FFmpeg reports an error when there is no sound at all, which is fine here.
    process.wait()
    return bytes(levels)
