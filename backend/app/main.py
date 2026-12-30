from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.routers.assets import router as assets_router
from app.routers.projects import router as projects_router
from app.settings import get_frontend_origin

app = FastAPI(title="Video Editor API")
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
app.include_router(projects_router)
