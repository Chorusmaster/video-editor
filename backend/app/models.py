from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, model_validator


def to_camel(value: str) -> str:
    first, *rest = value.split("_")
    return first + "".join(part.capitalize() for part in rest)


class ContractModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        extra="forbid",
        populate_by_name=True,
    )


MediaType = Literal["image", "video", "audio"]
TrackType = Literal["video", "audio", "text"]
EffectType = Literal["brightness", "contrast", "saturation", "blur"]


class MediaAsset(ContractModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    type: MediaType
    src: str = Field(min_length=1)
    size: StrictInt = Field(ge=0)
    last_modified: StrictInt | None = None
    duration: float | None = Field(default=None, gt=0)
    width: StrictInt | None = Field(default=None, gt=0)
    height: StrictInt | None = Field(default=None, gt=0)


class ProjectMediaReference(ContractModel):
    asset_id: str = Field(min_length=1)


class Effect(ContractModel):
    id: str = Field(min_length=1)
    type: EffectType
    value: float
    enabled: bool


class Clip(ContractModel):
    id: str = Field(min_length=1)
    media_id: str = Field(min_length=1)
    start_frame: StrictInt = Field(ge=0)
    end_frame: StrictInt = Field(gt=0)
    source_offset_frame: StrictInt = Field(ge=0)
    volume: float | None = None
    effects: list[Effect] = Field(default_factory=list)

    @model_validator(mode="after")
    def end_must_follow_start(self) -> "Clip":
        if self.end_frame <= self.start_frame:
            raise ValueError("endFrame must be greater than startFrame")
        return self


class Track(ContractModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    type: TrackType
    clips: list[Clip]
    muted: bool
    locked: bool
    visible: bool


class ProjectDocument(ContractModel):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)
    width: StrictInt = Field(gt=0)
    height: StrictInt = Field(gt=0)
    frame_rate: float = Field(gt=0)
    duration_frames: StrictInt | None = Field(default=None, gt=0)
    media: list[ProjectMediaReference]
    tracks: list[Track]
    created_at: StrictInt
    updated_at: StrictInt

    @model_validator(mode="after")
    def clips_must_reference_project_media(self) -> "ProjectDocument":
        media_ids = [reference.asset_id for reference in self.media]
        clip_ids = {
            clip.media_id
            for track in self.tracks
            for clip in track.clips
        }
        if len(media_ids) != len(set(media_ids)) or set(media_ids) != clip_ids:
            raise ValueError(
                "project media references must match the assets used by its clips"
            )
        return self


class ProjectSummary(ContractModel):
    id: str
    name: str
    updated_at: StrictInt
