import json
import os
import tempfile
from threading import RLock
import uuid
from pathlib import Path

from app.models import ProjectDocument, ProjectSummary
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
            self._validate_assets(project)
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
                return project
            finally:
                if temporary_path is not None and temporary_path.exists():
                    temporary_path.unlink()

    def remove_asset(self, asset_id: str) -> None:
        with _PROJECT_FILE_LOCK:
            self.assets.get(asset_id)
            for path in self.projects_directory.glob("*.json"):
                project = ProjectDocument.model_validate_json(
                    path.read_text(encoding="utf-8")
                )
                if any(
                    clip.media_id == asset_id
                    for track in project.tracks
                    for clip in track.clips
                ):
                    raise AssetInUseError(
                        "Media asset is referenced by a saved project clip"
                    )
            self.assets.remove(asset_id)

    def get(self, project_id: str) -> ProjectDocument:
        path = self._path(project_id)
        if not path.is_file():
            raise ProjectNotFoundError(project_id)
        project = ProjectDocument.model_validate_json(path.read_text(encoding="utf-8"))
        self._validate_assets(project)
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

    def _validate_assets(self, project: ProjectDocument) -> None:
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
