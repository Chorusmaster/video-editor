import json
import shutil
import uuid
from pathlib import Path, PureWindowsPath
from threading import RLock

from PIL import ImageFont

from app.models import FontAsset

MAX_FONT_SIZE = 30 * 1024 * 1024
_SIGNATURES = {
    b"\x00\x01\x00\x00": ("ttf", "font/ttf"),
    b"true": ("ttf", "font/ttf"),
    b"OTTO": ("otf", "font/otf"),
    b"wOFF": ("woff", "font/woff"),
    b"wOF2": ("woff2", "font/woff2"),
}
_LOCK = RLock()


class InvalidFontError(ValueError):
    pass


class FontNotFoundError(FileNotFoundError):
    pass


class FontStore:
    """Fonts people uploaded. Only the browser draws with them, never FFmpeg."""

    def __init__(self, data_directory: Path):
        self.directory = data_directory / "fonts"

    def add(self, filename: str, content: bytes) -> FontAsset:
        kind = _SIGNATURES.get(content[:4])
        if kind is None or len(content) > MAX_FONT_SIZE:
            raise InvalidFontError("Only TTF, OTF, WOFF, and WOFF2 fonts up to 30 MB are supported")
        with _LOCK:
            font_id = str(uuid.uuid4())
            staging = self.directory / f".{font_id}.tmp"
            staging.mkdir(parents=True)
            try:
                path = staging / f"font.{kind[0]}"
                path.write_bytes(content)
                family = _family_name(path, filename)
                existing = next((font for font in self.list() if font.family == family), None)
                if existing is not None:
                    return existing
                font = FontAsset(id=font_id, family=family, src=f"/api/fonts/{font_id}/content")
                (staging / "metadata.json").write_text(
                    json.dumps(font.model_dump(by_alias=True)), encoding="utf-8"
                )
                staging.replace(self.directory / font_id)
                return font
            finally:
                shutil.rmtree(staging, ignore_errors=True)

    def list(self) -> list[FontAsset]:
        if not self.directory.is_dir():
            return []
        fonts = [
            FontAsset.model_validate_json(path.read_text(encoding="utf-8"))
            for path in self.directory.glob("*/metadata.json")
            if not path.parent.name.startswith(".")
        ]
        return sorted(fonts, key=lambda font: font.family.casefold())

    def content(self, font_id: str) -> tuple[Path, str]:
        try:
            directory = self.directory / str(uuid.UUID(font_id))
        except ValueError as error:
            raise FontNotFoundError(font_id) from error
        path = next(directory.glob("font.*"), None)
        if path is None:
            raise FontNotFoundError(font_id)
        mime = next(mime for extension, mime in _SIGNATURES.values() if path.suffix == f".{extension}")
        return path, mime


def _family_name(path: Path, filename: str) -> str:
    try:
        family, style = ImageFont.truetype(str(path), 16).getname()
    except (OSError, ValueError):
        family, style = None, None
    if not family:
        # Some FreeType builds cannot open WOFF files, although browsers can.
        family = PureWindowsPath(filename.replace("/", "\\")).stem
    # Each file is its own entry, so "Montserrat Bold" does not hide "Montserrat".
    name = family if not style or style.casefold() == "regular" else f"{family} {style}"
    return "".join(char for char in name if char.isprintable() and char != '"').strip()[:200] or "Font"
