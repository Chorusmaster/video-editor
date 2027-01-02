from functools import lru_cache

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from app.dependencies import get_project_store
from app.models import RenderRequest, RenderStatus
from app.project_store import ProjectStore, ProjectValidationError
from app.rendering.jobs import RenderManager, RenderNotFoundError
from app.rendering.tools import FfmpegUnavailableError
from app.settings import get_data_directory

router = APIRouter(prefix="/api/renders", tags=["renders"])


@lru_cache
def get_render_manager() -> RenderManager:
    return RenderManager()


@router.post("", response_model=RenderStatus, response_model_exclude_none=True, status_code=202)
def start_render(
    request: RenderRequest,
    store: ProjectStore = Depends(get_project_store),
    manager: RenderManager = Depends(get_render_manager),
) -> RenderStatus:
    if not any(track.clips for track in request.project.tracks):
        raise HTTPException(status_code=422, detail="The project has no clips to export")
    try:
        store.validate_assets(request.project)
        return manager.start(request, get_data_directory())
    except ProjectValidationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    except FfmpegUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.get("/{render_id}", response_model=RenderStatus, response_model_exclude_none=True)
def get_render(
    render_id: str,
    manager: RenderManager = Depends(get_render_manager),
) -> RenderStatus:
    try:
        return manager.status(render_id)
    except RenderNotFoundError as error:
        raise HTTPException(status_code=404, detail="Export not found") from error


@router.get("/{render_id}/file")
def download_render(
    render_id: str,
    manager: RenderManager = Depends(get_render_manager),
) -> FileResponse:
    try:
        path, name = manager.output(render_id)
    except RenderNotFoundError as error:
        raise HTTPException(status_code=404, detail="Export not found") from error
    filename = "".join("_" if char in '<>:"/\\|?*' or ord(char) < 32 else char for char in name)
    return FileResponse(path, media_type="video/mp4", filename=f"{filename.strip(' .') or 'video'}.mp4")


@router.delete("/{render_id}", status_code=204)
def cancel_render(
    render_id: str,
    manager: RenderManager = Depends(get_render_manager),
) -> None:
    try:
        manager.cancel(render_id)
    except RenderNotFoundError as error:
        raise HTTPException(status_code=404, detail="Export not found") from error
