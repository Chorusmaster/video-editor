from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse

from app.dependencies import get_font_store
from app.fonts import MAX_FONT_SIZE, FontNotFoundError, FontStore, InvalidFontError
from app.models import FontAsset

router = APIRouter(prefix="/api/fonts", tags=["fonts"])


@router.post("", response_model=FontAsset, status_code=201)
def upload_font(
    file: UploadFile = File(...),
    store: FontStore = Depends(get_font_store),
) -> FontAsset:
    try:
        return store.add(file.filename or "", file.file.read(MAX_FONT_SIZE + 1))
    except InvalidFontError as error:
        raise HTTPException(status_code=415, detail=str(error)) from error


@router.get("", response_model=list[FontAsset])
def list_fonts(store: FontStore = Depends(get_font_store)) -> list[FontAsset]:
    return store.list()


@router.get("/{font_id}/content")
def get_font_content(
    font_id: str,
    store: FontStore = Depends(get_font_store),
) -> FileResponse:
    try:
        path, mime = store.content(font_id)
    except FontNotFoundError as error:
        raise HTTPException(status_code=404, detail="Font not found") from error
    return FileResponse(path, media_type=mime)
