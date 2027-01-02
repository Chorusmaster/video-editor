import base64
import io
import shutil
import subprocess
import time
import uuid

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.main import app
from app.models import ProjectDocument
from app.rendering.graph import Source, build_plan, evaluate
from app.rendering.tools import MediaInfo

client = TestClient(app)
needs_ffmpeg = pytest.mark.skipif(
    shutil.which("ffmpeg") is None or shutil.which("ffprobe") is None,
    reason="FFmpeg is not installed",
)

TEXT = {
    "content": "Hi",
    "fontFamily": "Arial",
    "fontSize": 20,
    "bold": False,
    "italic": False,
    "align": "center",
    "color": "#ffffff",
    "strokeColor": "#000000",
    "strokeWidth": 0,
}


def png(size: tuple[int, int], color: tuple[int, ...]) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGBA", size, color).save(buffer, "PNG")
    return buffer.getvalue()


def track(kind: str, *clips: dict, **settings) -> dict:
    return {
        "id": str(uuid.uuid4()), "name": kind, "type": kind, "clips": list(clips),
        "muted": False, "locked": False, "visible": True, **settings,
    }


def clip(start: int, end: int, **fields) -> dict:
    return {
        "id": str(uuid.uuid4()), "startFrame": start, "endFrame": end,
        "sourceOffsetFrame": 0, "effects": [], **fields,
    }


def project(*tracks: dict, width: int = 160, height: int = 90) -> dict:
    media = sorted({c["mediaId"] for t in tracks for c in t["clips"] if "mediaId" in c})
    return {
        "id": str(uuid.uuid4()), "name": "My: film", "width": width, "height": height,
        "frameRate": 10, "media": [{"assetId": asset} for asset in media],
        "tracks": list(tracks), "createdAt": 1, "updatedAt": 1,
    }


@pytest.fixture(autouse=True)
def data_directory(tmp_path, monkeypatch):
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    return tmp_path


def upload(content: bytes, name: str = "picture.png") -> str:
    response = client.post("/api/assets", files={"file": (name, content)})
    assert response.status_code == 201
    return response.json()["id"]


def render(request: dict, path) -> list[Image.Image]:
    """Exports a project and returns its frames."""
    started = client.post("/api/renders", json=request)
    assert started.status_code == 202, started.text
    url = f"/api/renders/{started.json()['id']}"
    deadline = time.time() + 60
    while (status := client.get(url).json())["status"] in ("queued", "rendering"):
        assert time.time() < deadline
        time.sleep(0.05)
    assert status["status"] == "done", status
    response = client.get(f"{url}/file")
    assert "My_%20film.mp4" in response.headers["content-disposition"]
    path.write_bytes(response.content)
    subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(path), "-vf", "scale=in_color_matrix=bt709",
         str(path.parent / "frame%03d.png")],
        check=True,
    )
    return [Image.open(file).convert("RGB") for file in sorted(path.parent.glob("frame*.png"))]


def assert_color(image: Image.Image, point: tuple[int, int], expected: tuple[int, int, int]) -> None:
    actual = image.getpixel(point)
    assert all(abs(a - b) <= 12 for a, b in zip(actual, expected)), (point, actual, expected)


@needs_ffmpeg
def test_render_composites_tracks_crops_and_animates(tmp_path) -> None:
    halves = Image.new("RGB", (200, 100), (255, 0, 0))
    halves.paste((0, 0, 255), (100, 0, 200, 100))
    buffer = io.BytesIO()
    halves.save(buffer, "PNG")
    background, green = upload(buffer.getvalue()), upload(png((50, 50), (0, 255, 0, 255)))
    moving = clip(
        5, 15, mediaId=green,
        transform={"scale": 20},
        keyframes={
            "positionX": [{"frame": 0, "value": -60}, {"frame": 8, "value": 60}],
            "opacity": [{"frame": 0, "value": 100}, {"frame": 8, "value": 50}],
        },
    )
    text = clip(0, 20, text=TEXT, transform={"positionY": 30})
    request = {
        "project": project(
            # Only the blue half is left and fills the frame's height.
            track("video", clip(0, 20, mediaId=background, crop={"left": 50})),
            track("video", moving),
            track("text", text),
        ),
        "textImages": {
            text["id"]: {
                "png": base64.b64encode(png((40, 20), (255, 255, 255, 255))).decode(),
                "width": 20, "height": 10,
            }
        },
    }

    (tmp_path / "out").mkdir()
    frames = render(request, tmp_path / "out" / "x.mp4")

    assert len(frames) == 20
    assert_color(frames[0], (80, 20), (0, 0, 255))
    assert_color(frames[0], (20, 20), (0, 0, 0))
    assert_color(frames[0], (80, 75), (255, 255, 255))
    assert_color(frames[4], (40, 45), (0, 0, 255))
    assert_color(frames[5], (20, 45), (0, 255, 0))
    assert_color(frames[9], (80, 45), (0, 191, 64))
    assert_color(frames[13], (140, 45), (0, 128, 0))
    assert_color(frames[15], (140, 45), (0, 0, 0))


@needs_ffmpeg
def test_render_mixes_sound_at_its_place_and_skips_muted_tracks(tmp_path) -> None:
    tone = tmp_path / "tone.wav"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "sine=440:d=1", str(tone)], check=True
    )
    asset = upload(tone.read_bytes(), "tone.wav")
    request = {
        "project": project(
            track("audio", clip(10, 20, mediaId=asset)),
            track("audio", clip(0, 10, mediaId=asset), muted=True),
        ),
        "height": 46,
        "quality": "low",
    }
    (tmp_path / "out").mkdir()

    frames = render(request, tmp_path / "out" / "x.mp4")

    assert frames[0].size == (82, 46)
    samples = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", str(tmp_path / "out" / "x.mp4"),
         "-ac", "1", "-ar", "1000", "-f", "u8", "-"],
        check=True, capture_output=True,
    ).stdout
    assert max(abs(value - 128) for value in samples[100:900]) <= 1
    assert max(abs(value - 128) for value in samples[1100:1900]) > 5


def test_render_needs_clips_and_known_media() -> None:
    empty = client.post("/api/renders", json={"project": project()})
    assert empty.status_code == 422
    missing = project(track("video", clip(0, 5, mediaId=str(uuid.uuid4()))))
    response = client.post("/api/renders", json={"project": missing})
    assert response.status_code == 422
    assert "unavailable media asset" in response.json()["detail"]
    assert client.get("/api/renders/unknown").status_code == 404


def test_render_explains_a_missing_ffmpeg(monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_FFMPEG", "no-such-ffmpeg")
    asset = upload(png((4, 4), (0, 0, 0, 255)))
    response = client.post(
        "/api/renders", json={"project": project(track("video", clip(0, 5, mediaId=asset)))}
    )
    assert response.status_code == 503
    assert "VIDEO_EDITOR_FFMPEG" in response.json()["detail"]


def test_keyframes_hold_at_the_ends_and_rotate_the_short_way() -> None:
    document = ProjectDocument.model_validate(project(track("text", clip(
        0, 30, text=TEXT,
        keyframes={"rotation": [{"frame": 10, "value": 350}, {"frame": 20, "value": 10}]},
    ))))
    keyframes = document.tracks[0].clips[0].keyframes.rotation
    assert [evaluate(0, keyframes, frame, angle=True) for frame in (0, 15, 25)] == [350, 360, 10]


def test_plan_puts_later_tracks_on_top(tmp_path) -> None:
    first, second = clip(0, 5, text=TEXT), clip(0, 5, text=TEXT)
    document = ProjectDocument.model_validate(
        project(track("text", first), track("text", second))
    )
    source = {
        item["id"]: Source(tmp_path / name, MediaInfo(10, 10, False), still=True, size=(10, 10))
        for item, name in ((first, "first.png"), (second, "second.png"))
    }
    plan = build_plan(document, source)
    assert plan.inputs[1].endswith("first.png") and plan.inputs[3].endswith("second.png")
    assert plan.graph.index("[base0][layer0]") < plan.graph.index("[base1][layer1]")


@pytest.mark.parametrize(
    "fields",
    [
        {},
        {"text": TEXT, "mediaId": "a"},
        {"text": {**TEXT, "color": "red"}},
        {"text": TEXT, "crop": {"left": 60, "right": 50}},
    ],
)
def test_invalid_clip_content_is_rejected(fields) -> None:
    document = project(track("text", clip(0, 5, **fields)))
    url = f"/api/projects/{document['id']}"
    assert client.put(url, json=document).status_code == 422
