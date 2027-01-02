import json
import logging
import shutil
import time
import uuid
from pathlib import Path, PureWindowsPath
from typing import BinaryIO

import filetype

from app.media_processing import (
    MediaProcessingError,
    convert_animation,
    is_animated,
    read_waveform,
)
from app.models import MediaAsset, MediaType
from app.rendering.tools import FfmpegUnavailableError

logger = logging.getLogger(__name__)


class InvalidMediaError(ValueError):
    pass


class AssetNotFoundError(FileNotFoundError):
    pass


class AssetStore:
    def __init__(self, data_directory: Path):
        self.assets_directory = data_directory / "assets"

    def add(self, filename: str, source: BinaryIO) -> MediaAsset:
        name = PureWindowsPath(filename.replace("/", "\\")).name.strip()
        if not name:
            raise InvalidMediaError("A filename is required")

        self.assets_directory.mkdir(parents=True, exist_ok=True)
        asset_id = str(uuid.uuid4())
        staging_directory = self.assets_directory / f".{asset_id}.tmp"
        staging_directory.mkdir()

        try:
            size = 0
            probe_path = staging_directory / "upload"
            with probe_path.open("wb") as destination:
                while chunk := source.read(1024 * 1024):
                    destination.write(chunk)
                    size += len(chunk)

            kind = filetype.guess(str(probe_path))
            media_type = self._media_type(kind.mime if kind else None)
            if kind is None or media_type is None:
                raise InvalidMediaError("The uploaded file is not a supported image, video, or audio file")

            source_path = staging_directory / f"source.{kind.extension}"
            probe_path.replace(source_path)
            asset = MediaAsset(
                id=asset_id,
                name=name,
                type=media_type,
                src=f"/api/assets/{asset_id}/content",
                size=size,
            )
            if media_type == "image" and is_animated(source_path):
                asset = self._convert_animation(asset, source_path)
            self._write_metadata(staging_directory, asset)
            staging_directory.replace(self.assets_directory / asset_id)
            return asset
        finally:
            if staging_directory.exists():
                shutil.rmtree(staging_directory)

    def list(self) -> list[MediaAsset]:
        if not self.assets_directory.exists():
            return []
        return [
            self._read_metadata(directory)
            for directory in sorted(self.assets_directory.iterdir())
            if not directory.name.startswith(".") and (directory / "metadata.json").is_file()
        ]

    def get(self, asset_id: str) -> tuple[MediaAsset, Path]:
        try:
            normalized_id = str(uuid.UUID(asset_id))
        except ValueError as error:
            raise AssetNotFoundError(asset_id) from error

        directory = self.assets_directory / normalized_id
        asset = self._read_metadata(directory)
        source_path = next(directory.glob("source.*"), None)
        if source_path is None or not source_path.is_file():
            raise AssetNotFoundError(asset_id)
        return asset, source_path

    def remove(self, asset_id: str) -> None:
        _, source_path = self.get(asset_id)
        directory = source_path.parent
        # Without its metadata the asset is gone, even if Windows still keeps the
        # file open for a browser; `maintain` clears up what is left over.
        (directory / "metadata.json").unlink()
        for _ in range(5):
            shutil.rmtree(directory, ignore_errors=True)
            if not directory.exists():
                return
            time.sleep(0.1)

    def waveform(self, asset_id: str) -> bytes:
        asset, source_path = self.get(asset_id)
        if asset.type == "image" or asset.loops:
            return b""
        cached = source_path.with_name("waveform.bin")
        if cached.is_file():
            return cached.read_bytes()
        levels = read_waveform(source_path)
        temporary = source_path.with_name(f".{uuid.uuid4()}.tmp")
        temporary.write_bytes(levels)
        temporary.replace(cached)
        return levels

    def maintain(self) -> None:
        """Removes leftovers and converts animations uploaded as still images."""
        if not self.assets_directory.is_dir():
            return
        for directory in list(self.assets_directory.iterdir()):
            if directory.is_dir() and not (directory / "metadata.json").is_file():
                shutil.rmtree(directory, ignore_errors=True)
        for asset in self.list():
            if asset.type != "image":
                continue
            try:
                _, source_path = self.get(asset.id)
                if is_animated(source_path):
                    converted = self._convert_animation(asset, source_path)
                    self._write_metadata(source_path.parent, converted)
            except (AssetNotFoundError, FfmpegUnavailableError, MediaProcessingError) as error:
                logger.warning("Animation %s stays a still image: %s", asset.name, error)

    @staticmethod
    def _convert_animation(asset: MediaAsset, source_path: Path) -> MediaAsset:
        temporary = source_path.with_name("converting.webm")
        try:
            animation = convert_animation(source_path, temporary)
            source_path.unlink()
            temporary.replace(source_path.with_name("source.webm"))
        finally:
            temporary.unlink(missing_ok=True)
        return asset.model_copy(
            update={
                "type": "video",
                "loops": True,
                "width": animation.width,
                "height": animation.height,
                "duration": animation.duration,
            }
        )

    @staticmethod
    def _write_metadata(directory: Path, asset: MediaAsset) -> None:
        temporary = directory / ".metadata.tmp"
        temporary.write_text(
            json.dumps(asset.model_dump(by_alias=True, exclude_none=True)), encoding="utf-8"
        )
        temporary.replace(directory / "metadata.json")

    @staticmethod
    def _read_metadata(directory: Path) -> MediaAsset:
        metadata_path = directory / "metadata.json"
        if not metadata_path.is_file():
            raise AssetNotFoundError(directory.name)
        return MediaAsset.model_validate_json(metadata_path.read_text(encoding="utf-8"))

    @staticmethod
    def _media_type(mime_type: str | None) -> MediaType | None:
        if mime_type is None:
            return None
        prefix = mime_type.split("/", maxsplit=1)[0]
        if prefix == "image":
            return "image"
        if prefix == "video":
            return "video"
        if prefix == "audio":
            return "audio"
        return None
