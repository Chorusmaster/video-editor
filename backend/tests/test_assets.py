import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082"
)
MP3 = b"ID3\x04\x00\x00\x00\x00\x00\x00" + bytes.fromhex("fffb9064")
MP4 = bytes.fromhex("000000186674797069736f6d0000020069736f6d69736f6d32")


@pytest.mark.parametrize(
    ("filename", "content", "expected_type"),
    [
        ("frame.png", PNG, "image"),
        ("music.mp3", MP3, "audio"),
        ("clip.mp4", MP4, "video"),
    ],
)
def test_upload_list_and_range_content(
    tmp_path, monkeypatch, filename: str, content: bytes, expected_type: str
) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))

    uploaded = client.post(
        "/api/assets",
        files={"file": (filename, content, "application/octet-stream")},
    )

    assert uploaded.status_code == 201
    asset = uploaded.json()
    assert asset["type"] == expected_type
    assert asset["name"] == filename
    assert asset["src"].startswith(f"/api/assets/{asset['id']}/content")
    assert asset["size"] == len(content)
    assert client.get("/api/assets").json() == [asset]

    ranged = client.get(asset["src"], headers={"Range": "bytes=0-7"})
    assert ranged.status_code == 206
    assert ranged.content == content[:8]
    assert ranged.headers["content-range"] == f"bytes 0-7/{len(content)}"
    assert ranged.headers["accept-ranges"] == "bytes"

    complete = client.get(asset["src"])
    assert complete.status_code == 200
    assert complete.content == content


def test_unsupported_file_is_rejected_without_saving(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))

    response = client.post(
        "/api/assets",
        files={"file": ("notes.txt", b"not media", "text/plain")},
    )

    assert response.status_code == 415
    assert client.get("/api/assets").json() == []


def test_unsatisfiable_range_returns_416(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    uploaded = client.post(
        "/api/assets",
        files={"file": ("frame.png", PNG, "image/png")},
    )

    response = client.get(
        uploaded.json()["src"],
        headers={"Range": f"bytes={len(PNG)}-"},
    )

    assert response.status_code == 416
    assert response.headers["content-range"] == f"bytes */{len(PNG)}"


def test_delete_removes_asset_and_content(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    uploaded = client.post(
        "/api/assets",
        files={"file": ("frame.png", PNG, "image/png")},
    )
    asset = uploaded.json()

    deleted = client.delete(f"/api/assets/{asset['id']}")

    assert deleted.status_code == 204
    assert client.get("/api/assets").json() == []
    assert client.get(asset["src"]).status_code == 404
