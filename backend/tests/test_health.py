from fastapi.testclient import TestClient

from app.main import app
from app.settings import get_data_directory, get_frontend_origin

client = TestClient(app)


def test_health_check() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_data_directory_can_be_configured(monkeypatch, tmp_path) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    assert get_data_directory() == tmp_path


def test_frontend_origin_is_restricted() -> None:
    assert get_frontend_origin() == "http://localhost:5173"

    allowed = client.options(
        "/health",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
        },
    )
    denied = client.get("/health", headers={"Origin": "https://example.invalid"})

    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert "access-control-allow-origin" not in denied.headers
