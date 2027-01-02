import os
from pathlib import Path


def get_data_directory() -> Path:
    configured = os.environ.get("VIDEO_EDITOR_DATA_DIR")
    return Path(configured).expanduser() if configured else Path.home() / ".video-editor"


def get_frontend_origin() -> str:
    return os.environ.get("VIDEO_EDITOR_FRONTEND_ORIGIN", "http://localhost:5173")
