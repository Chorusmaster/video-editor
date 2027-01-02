from app.fonts import FontStore
from app.project_store import ProjectStore
from app.settings import get_data_directory
from app.storage import AssetStore


def get_asset_store() -> AssetStore:
    return AssetStore(get_data_directory())


def get_font_store() -> FontStore:
    return FontStore(get_data_directory())


def get_project_store() -> ProjectStore:
    data_directory = get_data_directory()
    return ProjectStore(data_directory, AssetStore(data_directory))
