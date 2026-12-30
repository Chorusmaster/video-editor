import pytest
from pydantic import ValidationError

from app.models import ProjectDocument


@pytest.fixture
def project_payload() -> dict:
    return {
        "id": "project-1",
        "name": "Sample",
        "width": 1920,
        "height": 1080,
        "frameRate": 30,
        "media": [{"assetId": "asset-1"}],
        "tracks": [
            {
                "id": "track-1",
                "name": "Video 1",
                "type": "video",
                "clips": [
                    {
                        "id": "clip-1",
                        "mediaId": "asset-1",
                        "startFrame": 0,
                        "endFrame": 90,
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


def test_project_contract_round_trips_camel_case(project_payload: dict) -> None:
    project = ProjectDocument.model_validate(project_payload)
    normalized_payload = {
        **project_payload,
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
            for track in project_payload["tracks"]
        ],
    }

    assert project.model_dump(by_alias=True, exclude_none=True) == normalized_payload


def test_project_contract_rejects_non_frame_positions(project_payload: dict) -> None:
    project_payload["tracks"][0]["clips"][0]["startFrame"] = 1.5

    with pytest.raises(ValidationError):
        ProjectDocument.model_validate(project_payload)


def test_project_contract_rejects_missing_media_reference(project_payload: dict) -> None:
    project_payload["tracks"][0]["clips"][0]["mediaId"] = "missing"

    with pytest.raises(ValidationError, match="media references must match"):
        ProjectDocument.model_validate(project_payload)


@pytest.mark.parametrize(
    "animation",
    [
        {
            "transform": {"scale": 0},
        },
        {
            "transform": {"opacity": 101},
        },
        {
            "keyframes": {"positionX": [{"frame": 2, "value": 1}, {"frame": 2, "value": 2}]},
        },
        {
            "keyframes": {"positionX": [{"frame": 90, "value": 1}]},
        },
        {
            "keyframes": {"scale": [{"frame": 2, "value": 0}]},
        },
    ],
)
def test_project_contract_rejects_invalid_clip_animation(
    project_payload: dict, animation: dict
) -> None:
    project_payload["tracks"][0]["clips"][0].update(animation)

    with pytest.raises(ValidationError):
        ProjectDocument.model_validate(project_payload)
