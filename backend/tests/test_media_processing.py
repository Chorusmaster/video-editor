import io
import subprocess
import uuid

import pytest
from PIL import Image, ImageDraw, ImageFont

from app.main import app
from app.storage import AssetStore
from fastapi.testclient import TestClient
from tests.test_renders import assert_color, clip, needs_ffmpeg, project, render, track, upload

client = TestClient(app)
RED, GREEN, BLUE = (255, 0, 0), (0, 255, 0), (0, 0, 255)


@pytest.fixture(autouse=True)
def data_directory(tmp_path, monkeypatch):
    monkeypatch.setenv("VIDEO_EDITOR_DATA_DIR", str(tmp_path))
    return tmp_path


def animation(kind: str, durations=(100, 200, 100)) -> bytes:
    """Three coloured frames; the right half is transparent."""
    frames = []
    for color in (RED, GREEN, BLUE):
        frame = Image.new("RGBA", (160, 90), (0, 0, 0, 0))
        ImageDraw.Draw(frame).rectangle((0, 0, 79, 89), fill=color)
        frames.append(frame)
    buffer = io.BytesIO()
    options = {"lossless": True} if kind == "WEBP" else {"disposal": 2}
    frames[0].save(
        buffer, kind, save_all=True, append_images=frames[1:],
        duration=list(durations), loop=0, **options,
    )
    return buffer.getvalue()


@needs_ffmpeg
@pytest.mark.parametrize("kind", ["GIF", "WEBP"])
def test_animation_becomes_a_looping_transparent_video(tmp_path, kind: str) -> None:
    content = animation(kind)
    response = client.post("/api/assets", files={"file": (f"a.{kind.lower()}", content)})
    asset = response.json()

    assert response.status_code == 201, asset
    assert asset["type"] == "video" and asset["loops"] is True
    assert (asset["width"], asset["height"]) == (160, 90)
    assert asset["duration"] == pytest.approx(0.4)
    assert asset["size"] == len(content)
    assert client.get(asset["src"]).headers["content-type"] == "video/webm"

    background = io.BytesIO()
    Image.new("RGB", (160, 90), (255, 255, 255)).save(background, "PNG")
    (tmp_path / "out").mkdir()
    frames = render(
        {"project": project(
            track("video", clip(0, 30, mediaId=upload(background.getvalue()))),
            # Starts on the second frame of the animation.
            track("video", clip(2, 30, mediaId=asset["id"], sourceOffsetFrame=5)),
        )},
        tmp_path / "out" / "x.mp4",
    )

    assert_color(frames[0], (40, 45), (255, 255, 255))
    cycle = [RED, GREEN, GREEN, BLUE]
    for number in range(2, 30):
        assert_color(frames[number], (40, 45), cycle[(number - 2 + 5) % 4])
        assert_color(frames[number], (120, 45), (255, 255, 255))


def test_still_gif_stays_an_image() -> None:
    buffer = io.BytesIO()
    Image.new("P", (4, 4)).save(buffer, "GIF")
    asset = client.post("/api/assets", files={"file": ("a.gif", buffer.getvalue())}).json()
    assert asset["type"] == "image" and "loops" not in asset


def test_animation_explains_a_missing_ffmpeg(monkeypatch) -> None:
    monkeypatch.setenv("VIDEO_EDITOR_FFMPEG", "no-such-ffmpeg")
    response = client.post("/api/assets", files={"file": ("a.gif", animation("GIF"))})
    assert response.status_code == 503
    assert client.get("/api/assets").json() == []


@needs_ffmpeg
def test_startup_converts_old_animations_and_removes_leftovers(tmp_path, monkeypatch) -> None:
    with monkeypatch.context() as patch:
        patch.setattr("app.storage.is_animated", lambda path: False)
        old = client.post("/api/assets", files={"file": ("a.gif", animation("GIF"))}).json()
    assert old["type"] == "image"
    leftover = tmp_path / "assets" / str(uuid.uuid4())
    leftover.mkdir()
    assert len(client.get("/api/assets").json()) == 1

    AssetStore(tmp_path).maintain()

    assert not leftover.exists()
    [asset] = client.get("/api/assets").json()
    assert asset["id"] == old["id"] and asset["loops"] is True


@needs_ffmpeg
def test_waveform_follows_the_volume(tmp_path) -> None:
    sound = tmp_path / "sound.wav"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
         "sine=440:d=2,volume='if(lt(t,1),0,4)':eval=frame", str(sound)],
        check=True,
    )
    asset = upload(sound.read_bytes(), "sound.wav")
    for _ in range(2):  # The second answer comes from the cache.
        levels = client.get(f"/api/assets/{asset}/waveform").content
        assert len(levels) == pytest.approx(200, abs=2)
        assert max(levels[:95]) <= 2
        assert min(levels[110:190]) > 90

    silent = tmp_path / "silent.mp4"
    subprocess.run(
        ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "color=s=16x16:d=1", str(silent)], check=True
    )
    silent_id = upload(silent.read_bytes(), "silent.mp4")
    response = client.get(f"/api/assets/{silent_id}/waveform")
    assert response.status_code == 200 and response.content == b""


def test_removing_media_can_take_its_clips_along() -> None:
    def picture(color: str) -> str:
        buffer = io.BytesIO()
        Image.new("RGB", (4, 4), color).save(buffer, "PNG")
        return upload(buffer.getvalue())

    kept, removed = picture("red"), picture("blue")
    document = project(
        track("video", clip(0, 5, mediaId=kept), clip(5, 20, mediaId=removed)),
        track("video", clip(0, 5, mediaId=removed)),
    )
    url = f"/api/projects/{document['id']}"
    assert client.put(url, json=document).status_code == 200

    assert client.get(f"/api/assets/{kept}/usage").json()[0]["clipCount"] == 1
    assert client.get(f"/api/assets/{removed}/usage").json() == [
        {"projectId": document["id"], "projectName": "My: film", "clipCount": 2}
    ]
    assert client.delete(f"/api/assets/{removed}").status_code == 409
    assert client.delete(f"/api/assets/{removed}?removeClips=true").status_code == 204

    saved = client.get(url).json()
    assert saved["media"] == [{"assetId": kept}]
    assert [[item["mediaId"] for item in row["clips"]] for row in saved["tracks"]] == [[kept]]
    assert saved["durationFrames"] == 5


def test_fonts_are_named_after_their_contents_and_kept_once() -> None:
    path = ImageFont.load_default(16).path
    path.seek(0)
    content = path.read()

    first = client.post("/api/fonts", files={"file": ("whatever.ttf", content)})
    again = client.post("/api/fonts", files={"file": ("other.ttf", content)})

    assert first.status_code == 201
    assert "whatever" not in first.json()["family"]
    assert again.json() == first.json()
    assert client.get("/api/fonts").json() == [first.json()]
    served = client.get(first.json()["src"])
    assert served.content == content and served.headers["content-type"] == "font/ttf"
    assert client.post("/api/fonts", files={"file": ("a.ttf", b"nope")}).status_code == 415
    assert client.get("/api/fonts/../secret/content").status_code == 404
