"""Runs exports one at a time in the background."""

import base64
import binascii
import shutil
import subprocess
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path
from threading import RLock

from PIL import Image, ImageOps, UnidentifiedImageError

from app.models import RenderRequest, RenderStatus
from app.rendering.graph import Source, build_plan
from app.rendering.tools import (
    NO_WINDOW,
    FfmpegUnavailableError,
    MediaInfo,
    RenderError,
    find_tool,
    probe,
    reads_options_from_files,
)
from app.storage import AssetStore

CRF = {"high": "17", "medium": "22", "low": "28"}
OUTPUT_NAME = "output.mp4"
KEEP_FINISHED_SECONDS = 24 * 60 * 60


class RenderNotFoundError(LookupError):
    pass


@dataclass
class RenderJob:
    id: str
    directory: Path
    request: RenderRequest
    assets: AssetStore
    status: str = "queued"
    progress: float = 0.0
    error: str | None = None
    finished_at: float | None = None
    process: subprocess.Popen | None = None
    lock: RLock = field(default_factory=RLock)

    def describe(self) -> RenderStatus:
        return RenderStatus(
            id=self.id, status=self.status, progress=self.progress, error=self.error
        )


class RenderManager:
    def __init__(self) -> None:
        self._jobs: dict[str, RenderJob] = {}
        self._lock = RLock()
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="render")

    def start(self, request: RenderRequest, data_directory: Path) -> RenderStatus:
        find_tool("ffmpeg")
        find_tool("ffprobe")
        renders_directory = data_directory / "renders"
        with self._lock:
            self._remove_old(renders_directory)
            job_id = str(uuid.uuid4())
            directory = renders_directory / job_id
            directory.mkdir(parents=True)
            job = RenderJob(job_id, directory, request, AssetStore(data_directory))
            self._jobs[job_id] = job
        self._executor.submit(self._run, job)
        return job.describe()

    def status(self, job_id: str) -> RenderStatus:
        return self._get(job_id).describe()

    def output(self, job_id: str) -> tuple[Path, str]:
        job = self._get(job_id)
        path = job.directory / OUTPUT_NAME
        if job.status != "done" or not path.is_file():
            raise RenderNotFoundError(job_id)
        return path, job.request.project.name

    def cancel(self, job_id: str) -> None:
        job = self._get(job_id)
        with job.lock:
            if job.status not in ("queued", "rendering"):
                return
            job.status = "cancelled"
            job.finished_at = time.time()
            if job.process is not None:
                job.process.kill()

    def _get(self, job_id: str) -> RenderJob:
        with self._lock:
            job = self._jobs.get(job_id)
        if job is None:
            raise RenderNotFoundError(job_id)
        return job

    def _remove_old(self, renders_directory: Path) -> None:
        """Drops expired exports and leftovers from earlier runs of the server."""
        limit = time.time() - KEEP_FINISHED_SECONDS
        for job in list(self._jobs.values()):
            if job.finished_at is not None and job.finished_at < limit:
                del self._jobs[job.id]
        if renders_directory.is_dir():
            for directory in renders_directory.iterdir():
                if directory.name not in self._jobs:
                    shutil.rmtree(directory, ignore_errors=True)

    def _run(self, job: RenderJob) -> None:
        with job.lock:
            if job.status != "queued":
                return
            job.status = "rendering"
        try:
            _render(job)
            outcome, error = "done", None
        except (RenderError, FfmpegUnavailableError) as failure:
            outcome, error = "failed", str(failure)
        except Exception as failure:  # The job must never stay "rendering" forever.
            outcome, error = "failed", f"Unexpected render failure: {failure}"
        with job.lock:
            job.process = None
            if job.status == "rendering":
                job.status, job.error = outcome, error
                job.progress = 1.0 if outcome == "done" else job.progress
                job.finished_at = time.time()
        if job.status != "done":
            shutil.rmtree(job.directory, ignore_errors=True)


def _render(job: RenderJob) -> None:
    request, directory = job.request, job.directory
    plan = build_plan(request.project, _prepare_sources(job), request.height)
    # FFmpeg runs inside the job directory, so the graph can use bare filenames
    # and never has to escape a Windows path.
    (directory / "graph.txt").write_text(plan.graph, encoding="utf-8")
    for name, content in plan.files.items():
        (directory / name).write_text(content, encoding="utf-8")

    ffmpeg = find_tool("ffmpeg")
    graph_option = (
        "-/filter_complex" if reads_options_from_files(ffmpeg) else "-filter_complex_script"
    )
    command = [
        ffmpeg, "-hide_banner", "-loglevel", "error", "-nostdin", "-y",
        *plan.inputs,
        graph_option, "graph.txt",
        "-map", "[video]",
        "-c:v", "libx264", "-preset", "medium", "-crf", CRF[request.quality],
        "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
        "-frames:v", str(plan.total_frames),
    ]
    if plan.has_audio:
        command += ["-map", "[audio]", "-c:a", "aac", "-b:a", "192k"]
    command += ["-movflags", "+faststart", "-progress", "pipe:1", "-nostats", "partial.mp4"]

    log_path = directory / "ffmpeg.log"
    with log_path.open("wb") as log:
        with job.lock:
            if job.status != "rendering":
                return
            job.process = subprocess.Popen(
                command,
                cwd=directory,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE,
                stderr=log,
                text=True,
                encoding="utf-8",
                creationflags=NO_WINDOW,
            )
        process = job.process
        assert process.stdout is not None
        with process.stdout:
            for line in process.stdout:
                key, _, value = line.strip().partition("=")
                if key == "frame" and value.isdigit():
                    job.progress = min(0.99, int(value) / plan.total_frames)
        return_code = process.wait()

    if job.status != "rendering":
        return
    if return_code != 0:
        details = log_path.read_text(encoding="utf-8", errors="replace").strip()
        raise RenderError(f"FFmpeg stopped with an error: {details[-600:] or return_code}")
    (directory / "partial.mp4").replace(directory / OUTPUT_NAME)


def _prepare_sources(job: RenderJob) -> dict[str, Source]:
    sources: dict[str, Source] = {}
    by_asset: dict[str, Source] = {}
    for track in job.request.project.tracks:
        if not track.visible:
            continue
        for clip in track.clips:
            if clip.text is not None:
                source = _text_source(job, clip.id, clip.text.content)
                if source is not None:
                    sources[clip.id] = source
                continue
            assert clip.media_id is not None
            if clip.media_id not in by_asset:
                asset, path = job.assets.get(clip.media_id)
                by_asset[clip.media_id] = (
                    _image_source(path, job.directory / f"image{len(by_asset)}.png")
                    if asset.type == "image"
                    else Source(
                        path.resolve(),
                        probe(path),
                        loop_seconds=asset.duration if asset.loops else None,
                    )
                )
            sources[clip.id] = by_asset[clip.media_id]
    return sources


def _text_source(job: RenderJob, clip_id: str, content: str) -> Source | None:
    image = job.request.text_images.get(clip_id)
    if image is None:
        if content.strip():
            raise RenderError(f"The picture of the text “{content.strip()[:40]}” is missing.")
        return None
    path = job.directory / f"text{len(list(job.directory.glob('text*.png')))}.png"
    try:
        path.write_bytes(base64.b64decode(image.png, validate=True))
        with Image.open(path, formats=["PNG"]) as picture:
            width, height = picture.size
    except (binascii.Error, UnidentifiedImageError) as error:
        raise RenderError("The text pictures could not be read.") from error
    return Source(
        Path(path.name), MediaInfo(width, height, False), still=True, size=(image.width, image.height)
    )


def _image_source(path: Path, converted: Path) -> Source:
    """Applies the EXIF orientation, which browsers honour and FFmpeg does not."""
    try:
        with Image.open(path) as picture:
            upright = ImageOps.exif_transpose(picture).convert("RGBA")
    except (UnidentifiedImageError, OSError):
        return Source(path.resolve(), probe(path), still=True)
    upright.save(converted, compress_level=1)
    return Source(Path(converted.name), MediaInfo(*upright.size, False), still=True)
