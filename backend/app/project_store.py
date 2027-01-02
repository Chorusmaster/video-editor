import json
import os
import tempfile
from threading import RLock
import uuid
from pathlib import Path

from app.models import AssetUsage, ProjectDocument, ProjectSummary
from app.storage import AssetNotFoundError, AssetStore


class ProjectNotFoundError(FileNotFoundError):
    pass


class ProjectValidationError(ValueError):
    pass


class AssetInUseError(ValueError):
    pass


_PROJECT_FILE_LOCK = RLock()


class ProjectStore:
    def __init__(self, data_directory: Path, assets: AssetStore):
        self.projects_directory = data_directory / "projects"
        self.assets = assets

    def save(self, project: ProjectDocument) -> ProjectDocument:
        path = self._path(project.id)
        if project.id != path.stem:
            raise ProjectValidationError("Project ID must be a canonical UUID")
        with _PROJECT_FILE_LOCK:
            self.validate_assets(project)
            self._write(path, project)
            return project

    def _write(self, path: Path, project: ProjectDocument) -> None:
        self.projects_directory.mkdir(parents=True, exist_ok=True)
        temporary_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="w",
                encoding="utf-8",
                dir=self.projects_directory,
                prefix=f".{project.id}.",
                suffix=".tmp",
                delete=False,
            ) as temporary_file:
                temporary_path = Path(temporary_file.name)
                temporary_file.write(
                    project.model_dump_json(by_alias=True, exclude_none=True)
                )
                temporary_file.flush()
                os.fsync(temporary_file.fileno())
            os.replace(temporary_path, path)
        finally:
            if temporary_path is not None and temporary_path.exists():
                temporary_path.unlink()

    def asset_usage(self, asset_id: str) -> list[AssetUsage]:
        """Saved projects with clips that use an asset."""
        self.assets.get(asset_id)
        return [
            AssetUsage(project_id=project.id, project_name=project.name, clip_count=count)
            for _, project in self._documents()
            if (count := _clips_using(project, asset_id))
        ]

    def remove_asset(self, asset_id: str, remove_clips: bool = False) -> None:
        with _PROJECT_FILE_LOCK:
            self.assets.get(asset_id)
            used_in = [
                (path, project)
                for path, project in self._documents()
                if _clips_using(project, asset_id)
            ]
            if used_in and not remove_clips:
                raise AssetInUseError("Media asset is referenced by a saved project clip")
            for path, project in used_in:
                self._write(path, _without_asset(project, asset_id))
            self.assets.remove(asset_id)

    def _documents(self) -> list[tuple[Path, ProjectDocument]]:
        return [
            (path, ProjectDocument.model_validate_json(path.read_text(encoding="utf-8")))
            for path in sorted(self.projects_directory.glob("*.json"))
        ]

    def get(self, project_id: str) -> ProjectDocument:
        path = self._path(project_id)
        if not path.is_file():
            raise ProjectNotFoundError(project_id)
        project = ProjectDocument.model_validate_json(path.read_text(encoding="utf-8"))
        self.validate_assets(project)
        return project

    def remove(self, project_id: str) -> None:
        path = self._path(project_id)
        with _PROJECT_FILE_LOCK:
            try:
                path.unlink()
            except FileNotFoundError as error:
                raise ProjectNotFoundError(project_id) from error

    def list(self) -> list[ProjectSummary]:
        if not self.projects_directory.exists():
            return []
        projects = [
            ProjectDocument.model_validate_json(path.read_text(encoding="utf-8"))
            for path in self.projects_directory.glob("*.json")
        ]
        return [
            ProjectSummary.from_project(project)
            for project in sorted(projects, key=lambda item: item.name.casefold())
        ]

    def validate_assets(self, project: ProjectDocument) -> None:
        for reference in project.media:
            try:
                self.assets.get(reference.asset_id)
            except AssetNotFoundError as error:
                raise ProjectValidationError(
                    f"Project references unavailable media asset '{reference.asset_id}'"
                ) from error

    def _path(self, project_id: str) -> Path:
        try:
            normalized_id = str(uuid.UUID(project_id))
        except ValueError as error:
            raise ProjectValidationError("Project ID must be a UUID") from error
        if normalized_id != project_id:
            raise ProjectValidationError("Project ID must be a canonical UUID")
        return self.projects_directory / f"{normalized_id}.json"


def _clips_using(project: ProjectDocument, asset_id: str) -> int:
    return sum(clip.media_id == asset_id for track in project.tracks for clip in track.clips)


def _without_asset(project: ProjectDocument, asset_id: str) -> ProjectDocument:
    tracks = []
    for track in project.tracks:
        clips = [clip for clip in track.clips if clip.media_id != asset_id]
        if clips or not track.clips:
            tracks.append(track.model_copy(update={"clips": clips}))
    end_frame = max((clip.end_frame for track in tracks for clip in track.clips), default=None)
    return project.model_copy(
        update={
            "tracks": tracks,
            "media": [reference for reference in project.media if reference.asset_id != asset_id],
            "duration_frames": end_frame,
        }
    )
