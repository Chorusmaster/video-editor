import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models import ProjectDocument
from app.project_store import ProjectStore
from app.settings import get_data_directory
from app.storage import AssetStore

client = TestClient(app)
PNG = bytes.fromhex(
    "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489"
    "0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082"
)


def project_payload(asset_id: str, project_id: str | None = None) -> dict:
    return {
        "id": project_id or str(uuid.uuid4()),
        "name": "Sample project",
        "width": 1920,
        "height": 1080,
        "frameRate": 30,
        "media": [{"assetId": asset_id}],
        "tracks": [
            {
                "id": "track-1",
                "name": "Video 1",
                "type": "video",
                "clips": [
                    {
                        "id": "clip-1",
                        "mediaId": asset_id,
                        "startFrame": 0,
                        "endFrame": 30,
                        "sourceOffsetFrame": 0,
                        "effects": [],
                    }
                ],
                "muted": False,
                "locked": False,
                "visible": True,
            }
        ],
        "createdAt": 1,
        "updatedAt": 2,
    }


def normalized_project_payload(project: dict) -> dict:
    return {
        **project,
        "tracks": [
            {
                **track,
                "clips": [
                    {
                        **clip,
                        "transform": {
                            "positionX": 0,
                            "positionY": 0,
                            "scale": 100,
                            "rotation": 0,
                            "opacity": 100,
                        },
                        "keyframes": {
                            "positionX": [],
                            "positionY": [],
                            "scale": [],
                            "rotation": [],
                            "opacity": [],
                        },
                    }
                    for clip in track["clips"]
                ],
            }
            for track in project["tracks"]
        ],
    }


def upload_png() -> str:
    response = client.post(
        "/api/assets",
        files={"file": ("still.png", PNG, "image/png")},
    )
    assert response.status_code == 201
    return response.json()["id"]


def test_projects_save_list_and_reopen_with_asset_references(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    asset_id = upload_png()
    project = project_payload(asset_id)

    saved = client.put(f"/api/projects/{project['id']}", json=project)

    assert saved.status_code == 200
    assert saved.json() == normalized_project_payload(project)
    assert client.get(f"/api/projects/{project['id']}").json() == normalized_project_payload(project)
    assert client.get("/api/projects").json() == [
        {
            "id": project["id"],
            "name": project["name"],
            "updatedAt": 2,
            "width": 1920,
            "height": 1080,
            "frameRate": 30,
            "clipCount": 1,
            "coverAssetId": asset_id,
        }
    ]


def test_delete_project_removes_it_and_releases_its_media(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    asset_id = upload_png()
    project = project_payload(asset_id)
    url = f"/api/projects/{project['id']}"
    assert client.put(url, json=project).status_code == 200

    assert client.delete(url).status_code == 204

    assert client.get(url).status_code == 404
    assert client.get("/api/projects").json() == []
    assert client.delete(url).status_code == 404
    assert client.delete(f"/api/assets/{asset_id}").status_code == 204


def test_save_rejects_unavailable_asset_reference(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    missing_asset = str(uuid.uuid4())
    project = project_payload(missing_asset)

    response = client.put(f"/api/projects/{project['id']}", json=project)

    assert response.status_code == 422
    assert "unavailable media asset" in response.json()["detail"]
    assert client.get("/api/projects").json() == []


def test_invalid_animation_does_not_overwrite_saved_project(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    asset_id = upload_png()
    original = project_payload(asset_id)
    assert client.put(f"/api/projects/{original['id']}", json=original).status_code == 200
    invalid = project_payload(asset_id, project_id=original["id"])
    invalid["name"] = "Invalid replacement"
    invalid["tracks"][0]["clips"][0]["transform"] = {"scale": 0}

    response = client.put(f"/api/projects/{invalid['id']}", json=invalid)

    assert response.status_code == 422
    assert client.get(f"/api/projects/{original['id']}").json() == normalized_project_payload(original)


def test_save_rejects_url_and_document_id_mismatch(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    project = project_payload(str(uuid.uuid4()))

    response = client.put(f"/api/projects/{uuid.uuid4()}", json=project)

    assert response.status_code == 422
    assert "does not match the URL" in response.json()["detail"]


def test_asset_delete_is_blocked_while_a_saved_clip_references_it(
    tmp_path, monkeypatch
) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    asset_id = upload_png()
    project = project_payload(asset_id)
    saved = client.put(f"/api/projects/{project['id']}", json=project)
    assert saved.status_code == 200

    deleted = client.delete(f"/api/assets/{asset_id}")

    assert deleted.status_code == 409
    assert client.get(f"/api/assets/{asset_id}/content").status_code == 200


def test_project_media_list_cannot_contain_unreferenced_assets(
    tmp_path, monkeypatch
) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    asset_id = upload_png()
    project = project_payload(asset_id)
    project["media"].append({"assetId": str(uuid.uuid4())})

    response = client.put(f"/api/projects/{project['id']}", json=project)

    assert response.status_code == 422
    assert "media references must match" in response.json()["detail"][0]["msg"]


def test_failed_atomic_save_preserves_previous_project(tmp_path, monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    asset_id = upload_png()
    store = ProjectStore(get_data_directory(), AssetStore(get_data_directory()))
    original = ProjectDocument.model_validate(project_payload(asset_id))
    store.save(original)

    replacement_payload = project_payload(asset_id, project_id=original.id)
    replacement_payload["name"] = "Updated name"
    replacement = ProjectDocument.model_validate(replacement_payload)

    def fail_replace(source, destination) -> None:
        raise OSError("simulated filesystem error")

    monkeypatch.setattr("app.project_store.os.replace", fail_replace)
    with pytest.raises(OSError, match="simulated filesystem error"):
        store.save(replacement)

    assert store.get(original.id).name == "Sample project"
