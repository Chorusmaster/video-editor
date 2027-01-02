from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers.assets import router as assets_router
from app.dependencies import get_asset_store
from app.routers.fonts import router as fonts_router
from app.routers.projects import router as projects_router
from app.routers.renders import router as renders_router
from app.settings import get_frontend_origin


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    get_asset_store().maintain()
    yield


app = FastAPI(title="Video Editor API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[get_frontend_origin()],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "Range"],
    expose_headers=["Accept-Ranges", "Content-Range"],
)


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}


app.include_router(assets_router)
app.include_router(fonts_router)
app.include_router(projects_router)
app.include_router(renders_router)
