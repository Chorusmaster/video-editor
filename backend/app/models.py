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


class ClipTransform(ContractModel):
    position_x: float = Field(default=0, allow_inf_nan=False)
    position_y: float = Field(default=0, allow_inf_nan=False)
    scale: float = Field(default=100, gt=0, allow_inf_nan=False)
    rotation: float = Field(default=0, allow_inf_nan=False)
    opacity: float = Field(default=100, ge=0, le=100, allow_inf_nan=False)


class ClipKeyframe(ContractModel):
    frame: StrictInt = Field(ge=0)
    value: float = Field(allow_inf_nan=False)


class ClipKeyframes(ContractModel):
    position_x: list[ClipKeyframe] = Field(default_factory=list)
    position_y: list[ClipKeyframe] = Field(default_factory=list)
    scale: list[ClipKeyframe] = Field(default_factory=list)
    rotation: list[ClipKeyframe] = Field(default_factory=list)
    opacity: list[ClipKeyframe] = Field(default_factory=list)


class Clip(ContractModel):
    id: str = Field(min_length=1)
    media_id: str = Field(min_length=1)
    start_frame: StrictInt = Field(ge=0)
    end_frame: StrictInt = Field(gt=0)
    source_offset_frame: StrictInt = Field(ge=0)
    volume: float | None = None
    transform: ClipTransform = Field(default_factory=ClipTransform)
    keyframes: ClipKeyframes = Field(default_factory=ClipKeyframes)
    effects: list[Effect] = Field(default_factory=list)

    @model_validator(mode="after")
    def validate_frames_and_keyframes(self) -> "Clip":
        if self.end_frame <= self.start_frame:
            raise ValueError("endFrame must be greater than startFrame")
        duration = self.end_frame - self.start_frame
        for property_name in ("position_x", "position_y", "scale", "rotation", "opacity"):
            keyframes = getattr(self.keyframes, property_name)
            previous_frame = -1
            for keyframe in keyframes:
                if keyframe.frame <= previous_frame or keyframe.frame >= duration:
                    raise ValueError(
                        f"{property_name} keyframes must be ordered and within the clip duration"
                    )
                if property_name == "scale" and keyframe.value <= 0:
                    raise ValueError("scale keyframes must be positive")
                if property_name == "opacity" and not 0 <= keyframe.value <= 100:
                    raise ValueError("opacity keyframes must be between 0 and 100")
                previous_frame = keyframe.frame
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
    width: StrictInt
    height: StrictInt
    frame_rate: float
    duration_frames: StrictInt | None = None
    clip_count: StrictInt
    cover_asset_id: str | None = None

    @classmethod
    def from_project(cls, project: ProjectDocument) -> "ProjectSummary":
        visual_clips = [
            clip
            for track in project.tracks
            if track.type == "video" and track.visible
            for clip in track.clips
        ]
        cover = min(visual_clips, key=lambda clip: clip.start_frame, default=None)
        return cls(
            id=project.id,
            name=project.name,
            updated_at=project.updated_at,
            width=project.width,
            height=project.height,
            frame_rate=project.frame_rate,
            duration_frames=project.duration_frames,
            clip_count=sum(len(track.clips) for track in project.tracks),
            cover_asset_id=cover.media_id if cover else None,
        )
