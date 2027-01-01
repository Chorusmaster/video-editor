from fastapi import APIRouter, Depends, HTTPException

from app.models import ProjectDocument, ProjectSummary
from app.project_store import (
    ProjectNotFoundError,
    ProjectStore,
    ProjectValidationError,
)
from app.dependencies import get_project_store

router = APIRouter(prefix="/api/projects", tags=["projects"])


@router.get(
    "",
    response_model=list[ProjectSummary],
    response_model_exclude_none=True,
)
def list_projects(
    store: ProjectStore = Depends(get_project_store),
) -> list[ProjectSummary]:
    return store.list()


@router.put(
    "/{project_id}",
    response_model=ProjectDocument,
    response_model_exclude_none=True,
)
def save_project(
    project_id: str,
    project: ProjectDocument,
    store: ProjectStore = Depends(get_project_store),
) -> ProjectDocument:
    if project.id != project_id:
        raise HTTPException(status_code=422, detail="Project ID does not match the URL")
    try:
        return store.save(project)
    except ProjectValidationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.get(
    "/{project_id}",
    response_model=ProjectDocument,
    response_model_exclude_none=True,
)
def get_project(
    project_id: str,
    store: ProjectStore = Depends(get_project_store),
) -> ProjectDocument:
    try:
        return store.get(project_id)
    except ProjectNotFoundError as error:
        raise HTTPException(status_code=404, detail="Project not found") from error
    except ProjectValidationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@router.delete("/{project_id}", status_code=204)
def delete_project(
    project_id: str,
    store: ProjectStore = Depends(get_project_store),
) -> None:
    try:
        store.remove(project_id)
    except ProjectNotFoundError as error:
        raise HTTPException(status_code=404, detail="Project not found") from error
    except ProjectValidationError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
