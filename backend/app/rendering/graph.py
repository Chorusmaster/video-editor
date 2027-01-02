"""Translates a project into an FFmpeg filter graph.

The result has to match the browser preview, so the geometry here mirrors
`PreviewPanel.vue` and `clip-properties.ts`. Compositing happens in RGB like in
CSS, and pictures are resampled with premultiplied alpha to keep edges clean.
"""

import math
from bisect import bisect_right
from dataclasses import dataclass, field
from fractions import Fraction
from pathlib import Path

from app.models import Clip, ClipKeyframe, ProjectDocument
from app.rendering.tools import MediaInfo

SAMPLE_RATE = 48000
# Transparent border that lets a moving or rotated edge fade out smoothly.
MARGIN = 2


@dataclass(frozen=True)
class Source:
    path: Path
    info: MediaInfo
    still: bool = False
    # Text has an intrinsic size in project pixels; media is fitted to the frame.
    size: tuple[float, float] | None = None
    # Length of an animation that repeats for the whole clip.
    loop_seconds: float | None = None

    @property
    def translucent(self) -> bool:
        return self.still or self.info.decoder is not None


@dataclass
class RenderPlan:
    inputs: list[str] = field(default_factory=list)
    graph: str = ""
    # Extra files the graph refers to, written next to it.
    files: dict[str, str] = field(default_factory=dict)
    total_frames: int = 0
    has_audio: bool = False


def evaluate(base: float, keyframes: list[ClipKeyframe], frame: int, angle: bool = False) -> float:
    if not keyframes:
        return base
    index = bisect_right([keyframe.frame for keyframe in keyframes], frame) - 1
    if index < 0:
        return keyframes[0].value
    current = keyframes[index]
    if index == len(keyframes) - 1:
        return current.value
    following = keyframes[index + 1]
    progress = (frame - current.frame) / (following.frame - current.frame)
    return current.value + _delta(current.value, following.value, angle) * progress


def _delta(start: float, end: float, angle: bool) -> float:
    return (end - start + 540) % 360 - 180 if angle else end - start


def _expression(base: float, keyframes: list[ClipKeyframe], angle: bool = False) -> str:
    """Piecewise-linear value of a property; `ld(0)` holds the clip-relative frame."""
    if not keyframes:
        return f"({base:.6f})"
    pieces = [f"({keyframes[0].value:.6f})"]
    for current, following in zip(keyframes, keyframes[1:]):
        slope = _delta(current.value, following.value, angle) / (following.frame - current.frame)
        pieces.append(f"({current.value:.6f}+({slope:.9f})*(ld(0)-{current.frame}))")
    pieces.append(f"({keyframes[-1].value:.6f})")

    # A balanced tree keeps the nesting shallow however many keyframes there are.
    def choose(first: int, last: int) -> str:
        if first == last:
            return pieces[first]
        middle = (first + last + 1) // 2
        return (
            f"if(lt(ld(0),{keyframes[middle - 1].frame}),"
            f"{choose(first, middle - 1)},{choose(middle, last)})"
        )

    return choose(0, len(pieces) - 1)


def build_plan(
    project: ProjectDocument,
    sources: dict[str, Source],
    output_height: int | None = None,
) -> RenderPlan:
    """`sources` is keyed by clip ID. Later tracks are composited on top."""
    plan = RenderPlan()
    rate = Fraction(project.frame_rate).limit_denominator(1001)
    fps = f"{rate.numerator}/{rate.denominator}"
    clips = [
        (track, clip)
        for track in project.tracks
        if track.visible
        for clip in sorted(track.clips, key=lambda item: item.start_frame)
    ]
    plan.total_frames = max(
        (clip.end_frame for track in project.tracks for clip in track.clips), default=0
    )
    chains = [
        f"color=c=black:s={project.width}x{project.height}:r={fps},"
        f"trim=end_frame={plan.total_frames},format=gbrp[base0]"
    ]
    audio: list[str] = []
    layers = 0

    for track, clip in clips:
        source = sources.get(clip.id)
        if source is None:
            continue
        shows_picture = track.type != "audio" and source.info.width is not None
        plays_sound = source.info.has_audio and not track.muted and clip.volume != 0
        if not shows_picture and not plays_sound:
            continue

        index = plan.inputs.count("-i")
        if source.info.decoder:
            plan.inputs += ["-c:v", source.info.decoder]
        if source.loop_seconds:
            length = (clip.end_frame - clip.start_frame) / rate
            plan.inputs += [
                "-stream_loop", "-1",
                "-t", f"{_loop_start(clip, source, rate) + float(length) + 1:.6f}",
            ]
        elif not source.still:
            # Read about a second more on both sides, so that the filters can pick
            # the exact frames whatever the source's own frame rate is.
            first = clip.source_offset_frame - _lead_in(clip, rate)
            length = clip.end_frame - clip.start_frame + _lead_in(clip, rate)
            plan.inputs += [
                "-ss", f"{float(first / rate):.6f}",
                "-t", f"{float(length / rate) + 1:.6f}",
            ]
        plan.inputs += ["-i", str(source.path)]

        if shows_picture:
            chains.append(
                _picture_chain(project, clip, source, index, layers, fps, rate, plan)
            )
            x, y = _overlay_position(project, clip, source)
            chains.append(
                f"[base{layers}][layer{layers}]overlay=x={x}:y={y}:format=gbrp:"
                f"eof_action=pass[base{layers + 1}]"
            )
            layers += 1
        if plays_sound:
            chains.append(_audio_chain(clip, index, len(audio), rate))
            audio.append(f"[sound{len(audio)}]")

    width, height = output_size(project, output_height)
    chains.append(
        f"[base{layers}]scale={width}:{height}:flags=lanczos:out_color_matrix=bt709:"
        "out_range=tv,format=yuv420p,setsar=1[video]"
    )
    if audio:
        duration = float(plan.total_frames / rate)
        # The browser plays every source at its own level, so do not normalise.
        mix = (
            f"{''.join(audio)}amix=inputs={len(audio)}:normalize=0:duration=longest,"
            "alimiter=level=false,"
            if len(audio) > 1
            else audio[0]
        )
        chains.append(f"{mix}apad,atrim=end={duration:.6f}[audio]")
        plan.has_audio = True
    plan.graph = ";\n".join(chains)
    return plan


def _lead_in(clip: Clip, rate: Fraction) -> int:
    return min(clip.source_offset_frame, math.ceil(rate))


def _loop_start(clip: Clip, source: Source, rate: Fraction) -> float:
    assert source.loop_seconds
    return float(clip.source_offset_frame / rate) % source.loop_seconds


def output_size(project: ProjectDocument, height: int | None) -> tuple[int, int]:
    """H.264 with 4:2:0 chroma needs even dimensions."""
    target = height or project.height
    return (
        max(2, round(project.width * target / project.height / 2) * 2),
        max(2, round(target / 2) * 2),
    )


def _base_size(project: ProjectDocument, clip: Clip, source: Source) -> tuple[float, float]:
    """Size of the picture in project pixels at 100% scale."""
    if source.size:
        return source.size
    width, height = _cropped_size(clip, source)
    fit = min(project.width / width, project.height / height)
    return width * fit, height * fit


def _cropped_size(clip: Clip, source: Source) -> tuple[float, float]:
    assert source.info.width and source.info.height
    if clip.crop is None:
        return source.info.width, source.info.height
    return (
        source.info.width * (100 - clip.crop.left - clip.crop.right) / 100,
        source.info.height * (100 - clip.crop.top - clip.crop.bottom) / 100,
    )


def _max_scale(clip: Clip) -> float:
    values = [keyframe.value for keyframe in clip.keyframes.scale] or [clip.transform.scale]
    return max(values) / 100


def _is_animated(clip: Clip) -> bool:
    keys = clip.keyframes
    return bool(keys.position_x or keys.position_y or keys.scale or keys.rotation)


def _is_simple(project: ProjectDocument, clip: Clip, source: Source) -> bool:
    """Whether the picture can be placed with a plain scale and overlay."""
    if _is_animated(clip):
        return False
    width, height = _base_size(project, clip, source)
    scale = clip.transform.scale / 100
    return (
        clip.transform.rotation % 360 == 0
        and width * scale <= project.width * 2
        and height * scale <= project.height * 2
    )


def _simple_size(project: ProjectDocument, clip: Clip, source: Source) -> tuple[int, int]:
    width, height = _base_size(project, clip, source)
    scale = clip.transform.scale / 100
    return max(1, round(width * scale)), max(1, round(height * scale))


def _overlay_position(project: ProjectDocument, clip: Clip, source: Source) -> tuple[int, int]:
    if not _is_simple(project, clip, source):
        return -MARGIN, -MARGIN
    width, height = _simple_size(project, clip, source)
    return (
        round((project.width - width) / 2 + clip.transform.position_x),
        round((project.height - height) / 2 + clip.transform.position_y),
    )


def _picture_chain(
    project: ProjectDocument,
    clip: Clip,
    source: Source,
    index: int,
    layer: int,
    fps: str,
    rate: Fraction,
    plan: RenderPlan,
) -> str:
    duration = clip.end_frame - clip.start_frame
    steps: list[str] = []
    if source.still:
        steps += ["format=gbrap", "premultiply=inplace=1"]
    else:
        matrix = f":in_color_matrix={source.info.color_matrix}" if source.info.color_matrix else ""
        if source.loop_seconds:
            steps.append(f"setpts=PTS-{_loop_start(clip, source, rate):.6f}/TB")
        steps += [
            f"fps={fps}:start_time=0",
            f"scale={source.info.width}:{source.info.height}:flags=bicubic{matrix}",
            "format=gbrap",
        ]
        if source.translucent:
            steps.append("premultiply=inplace=1")
    if clip.crop is not None:
        crop_width, crop_height = (max(1, round(side)) for side in _cropped_size(clip, source))
        left = min(round(source.info.width * clip.crop.left / 100), source.info.width - crop_width)
        top = min(round(source.info.height * clip.crop.top / 100), source.info.height - crop_height)
        steps.append(f"crop={crop_width}:{crop_height}:{left}:{top}:exact=1")

    transform: list[str] = []
    if _is_simple(project, clip, source):
        width, height = _simple_size(project, clip, source)
        steps.append(f"scale={width}:{height}:flags=bicubic")
    else:
        prepared, transform = _affine_steps(project, clip, source)
        steps += prepared

    if source.translucent or transform:
        # FFmpeg darkens the picture when it overlays premultiplied planar RGB.
        transform.append("unpremultiply=inplace=1")
    if source.still and not _is_animated(clip):
        # The same picture every time, so it only has to be transformed once.
        steps += transform
        transform = []
    if source.still:
        steps += ["loop=loop=-1:size=1", f"settb=1/({fps})", "setpts=N"]
    else:
        # Hold the last picture if the video track ends before the clip does.
        steps += ["tpad=stop=-1:stop_mode=clone", f"settb=1/({fps})"]
    first = 0 if source.still or source.loop_seconds else _lead_in(clip, rate)
    steps += [f"trim=start_frame={first}:end_frame={first + duration}", "setpts=PTS-STARTPTS", "setsar=1"]
    steps += transform
    steps += _opacity_steps(clip, layer, duration, rate, plan)
    steps.append(f"setpts=PTS+{clip.start_frame}")
    return f"[{index}:v:0]{','.join(steps)}[layer{layer}]"


def _affine_steps(
    project: ProjectDocument, clip: Clip, source: Source
) -> tuple[list[str], list[str]]:
    """Scales the picture once, then moves, zooms, and rotates it every frame."""
    frame_width, frame_height = project.width + 2 * MARGIN, project.height + 2 * MARGIN
    base_width, base_height = _base_size(project, clip, source)
    # Scaling down in advance avoids aliasing; enlarging stops at the frame size.
    prescale = min(
        _max_scale(clip), project.width / base_width, project.height / base_height
    )

    def fitted(size: float, limit: int) -> int:
        # Matching parity keeps the picture exactly centred in its border.
        rounded = max(1, min(limit, round(size)))
        if (limit - rounded) % 2:
            rounded += 1 if rounded < limit else -1
        return max(1, rounded)

    width = fitted(base_width * prescale, project.width)
    height = fitted(base_height * prescale, project.height)
    prepare = [
        f"scale={width}:{height}:flags=bicubic",
        f"pad={frame_width}:{frame_height}:(ow-iw)/2:(oh-ih)/2:black@0",
    ]

    keys, values = clip.keyframes, clip.transform
    shared = (
        "st(0,on-1);"
        f"st(1,({_expression(values.rotation, keys.rotation, angle=True)})*PI/180);"
        f"st(2,({_expression(values.scale, keys.scale)})/100);"
        f"st(3,{_expression(values.position_x, keys.position_x)});"
        f"st(4,{_expression(values.position_y, keys.position_y)});"
    )
    center_x, center_y = frame_width / 2, frame_height / 2
    options = []
    for corner, (x, y) in enumerate(
        ((0, 0), (frame_width, 0), (0, frame_height), (frame_width, frame_height))
    ):
        dx, dy = f"({x - center_x}-ld(3))", f"({y - center_y}-ld(4))"
        # Separate factors absorb the rounding of the prepared width and height.
        options.append(
            f"x{corner}='{shared}{center_x}+({dx}*cos(ld(1))+{dy}*sin(ld(1)))"
            f"*{width / base_width:.9f}/ld(2)'"
        )
        options.append(
            f"y{corner}='{shared}{center_y}+({dy}*cos(ld(1))-{dx}*sin(ld(1)))"
            f"*{height / base_height:.9f}/ld(2)'"
        )
    animate = f"perspective={':'.join(options)}:sense=source:eval=frame:interpolation=linear"
    return prepare, [animate]


def _opacity_steps(
    clip: Clip, layer: int, duration: int, rate: Fraction, plan: RenderPlan
) -> list[str]:
    keyframes = clip.keyframes.opacity
    initial = evaluate(clip.transform.opacity, keyframes, 0) / 100
    name = f"colorchannelmixer@opacity{layer}"
    mixer = f"{name}=aa={initial:.5f}"
    if not keyframes:
        return [] if initial == 1 else [mixer]

    lines = []
    previous = initial
    for frame in range(1, duration):
        value = evaluate(clip.transform.opacity, keyframes, frame) / 100
        if value == previous:
            continue
        previous = value
        # Half a frame early, so that rounding cannot delay it by a frame.
        time = float((Fraction(frame) - Fraction(1, 2)) / rate)
        lines.append(f"{time:.6f} {name} aa {value:.5f};")
    if not lines:
        return [mixer]
    filename = f"opacity{layer}.txt"
    plan.files[filename] = "\n".join(lines) + "\n"
    return [f"sendcmd=f={filename}", mixer]


def _audio_chain(clip: Clip, index: int, number: int, rate: Fraction) -> str:
    duration = float((clip.end_frame - clip.start_frame) / rate)
    first = float(_lead_in(clip, rate) / rate)
    delay = round(clip.start_frame / rate * SAMPLE_RATE)
    volume = 1.0 if clip.volume is None else min(1.0, max(0.0, clip.volume))
    return (
        f"[{index}:a:0]aresample={SAMPLE_RATE}:async=1:first_pts=0,"
        f"aformat=sample_fmts=fltp:channel_layouts=stereo,atrim=start={first:.6f}:end={first + duration:.6f},"
        f"asetpts=PTS-STARTPTS,volume={volume:.4f},adelay={delay}S:all=1[sound{number}]"
    )
