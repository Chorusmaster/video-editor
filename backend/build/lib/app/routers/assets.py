import re
from collections.abc import Iterator
from pathlib import Path

from fastapi import APIRouter, Depends, File, Header, HTTPException, Query, UploadFile
from fastapi.responses import Response, StreamingResponse

from app.media_processing import MediaProcessingError
from app.models import AssetUsage, MediaAsset
from app.dependencies import get_asset_store, get_project_store
from app.project_store import AssetInUseError, ProjectStore
from app.rendering.tools import FfmpegUnavailableError
from app.storage import AssetNotFoundError, AssetStore, InvalidMediaError

router = APIRouter(prefix="/api/assets", tags=["assets"])
BYTE_RANGE = re.compile(r"bytes=(\d*)-(\d*)")


@router.post("", response_model=MediaAsset, response_model_exclude_none=True, status_code=201)
def upload_asset(
    file: UploadFile = File(...),
    store: AssetStore = Depends(get_asset_store),
) -> MediaAsset:
    try:
        return store.add(file.filename or "", file.file)
    except (InvalidMediaError, MediaProcessingError) as error:
        raise HTTPException(status_code=415, detail=str(error)) from error
    except FfmpegUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error


@router.get("", response_model=list[MediaAsset], response_model_exclude_none=True)
def list_assets(store: AssetStore = Depends(get_asset_store)) -> list[MediaAsset]:
    return store.list()


@router.delete("/{asset_id}", status_code=204)
def delete_asset(
    asset_id: str,
    remove_clips: bool = Query(default=False, alias="removeClips"),
    store: ProjectStore = Depends(get_project_store),
) -> Response:
    try:
        store.remove_asset(asset_id, remove_clips)
    except AssetNotFoundError as error:
        raise HTTPException(status_code=404, detail="Media asset not found") from error
    except AssetInUseError as error:
        raise HTTPException(status_code=409, detail=str(error)) from error
    return Response(status_code=204)


@router.get("/{asset_id}/usage", response_model=list[AssetUsage])
def get_asset_usage(
    asset_id: str,
    store: ProjectStore = Depends(get_project_store),
) -> list[AssetUsage]:
    try:
        return store.asset_usage(asset_id)
    except AssetNotFoundError as error:
        raise HTTPException(status_code=404, detail="Media asset not found") from error


@router.get("/{asset_id}/waveform")
def get_asset_waveform(
    asset_id: str,
    store: AssetStore = Depends(get_asset_store),
) -> Response:
    """One byte for the peak level of every 1/100 s; empty without sound."""
    try:
        levels = store.waveform(asset_id)
    except AssetNotFoundError as error:
        raise HTTPException(status_code=404, detail="Media asset not found") from error
    except FfmpegUnavailableError as error:
        raise HTTPException(status_code=503, detail=str(error)) from error
    return Response(levels, media_type="application/octet-stream")


@router.get("/{asset_id}/content")
def get_asset_content(
    asset_id: str,
    range_header: str | None = Header(default=None, alias="Range"),
    store: AssetStore = Depends(get_asset_store),
) -> Response:
    try:
        asset, path = store.get(asset_id)
    except AssetNotFoundError as error:
        raise HTTPException(status_code=404, detail="Media asset not found") from error

    size = path.stat().st_size
    start, end, partial = _parse_range(range_header, size)
    if start is None or end is None:
        return Response(
            status_code=416,
            headers={"Content-Range": f"bytes */{size}", "Accept-Ranges": "bytes"},
        )

    length = end - start + 1
    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(length),
    }
    if partial:
        headers["Content-Range"] = f"bytes {start}-{end}/{size}"

    return StreamingResponse(
        _read_range(path, start, length),
        status_code=206 if partial else 200,
        media_type=_mime_type(path),
        headers=headers,
    )


def _parse_range(value: str | None, size: int) -> tuple[int | None, int | None, bool]:
    if value is None:
        return (0, size - 1, False) if size else (None, None, False)

    match = BYTE_RANGE.fullmatch(value.strip())
    if match is None or "," in value or size == 0:
        return None, None, True

    first, last = match.groups()
    if not first and not last:
        return None, None, True
    if not first:
        suffix_length = int(last)
        if suffix_length <= 0:
            return None, None, True
        return max(0, size - suffix_length), size - 1, True

    start = int(first)
    end = min(int(last), size - 1) if last else size - 1
    if start >= size or end < start:
        return None, None, True
    return start, end, True


def _read_range(path: Path, start: int, length: int) -> Iterator[bytes]:
    with path.open("rb") as source:
        source.seek(start)
        remaining = length
        while remaining:
            chunk = source.read(min(1024 * 1024, remaining))
            if not chunk:
                break
            remaining -= len(chunk)
            yield chunk


def _mime_type(path: Path) -> str:
    import filetype

    kind = filetype.guess(str(path))
    return kind.mime if kind else "application/octet-stream"
