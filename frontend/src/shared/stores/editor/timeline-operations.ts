import type { Clip, MediaFile, MediaType, Project, Track, TrackType } from '@/shared/types'
import {
  cloneClipKeyframes,
  evaluateClipProperty,
} from '@/features/preview/clip-properties'

export interface SplitClips {
  left: Clip
  right: Clip
}

export function durationFramesForMedia(media: MediaFile, frameRate: number): number {
  if (media.type === 'image') return Math.round(5 * frameRate)
  if (typeof media.duration !== 'number' || !Number.isFinite(media.duration)) return 0
  // Short animations repeat until the clip is long enough to work with.
  const repeats = media.loops && media.duration > 0 ? Math.ceil(3 / media.duration) : 1
  return Math.round(media.duration * repeats * frameRate)
}

export function canPlace(
  track: Track,
  startFrame: number,
  endFrame: number,
  ignoreClipId?: string,
): boolean {
  return track.clips.every((clip) =>
    clip.id === ignoreClipId
    || endFrame <= clip.startFrame
    || startFrame >= clip.endFrame,
  )
}

export function isFramePosition(value: number): boolean {
  return Number.isInteger(value) && value >= 0
}

export function constrainResizeBoundary(
  track: Track,
  clipId: string,
  edge: 'start' | 'end',
  preferredFrame: number,
  mediaType: MediaType,
  sourceDurationFrames?: number,
): number {
  const clip = track.clips.find((item) => item.id === clipId)
  if (!clip) return preferredFrame

  if (edge === 'start') {
    const previousEnd = Math.max(
      0,
      ...track.clips
        .filter((item) => item.id !== clipId && item.endFrame <= clip.startFrame)
        .map((item) => item.endFrame),
    )
    const earliestSourceFrame = mediaType === 'image'
      ? 0
      : clip.startFrame - clip.sourceOffsetFrame
    const minimum = Math.max(previousEnd, earliestSourceFrame, 0)
    return Math.max(minimum, Math.min(preferredFrame, clip.endFrame - 1))
  }

  const nextStart = Math.min(
    Number.POSITIVE_INFINITY,
    ...track.clips
      .filter((item) => item.id !== clipId && item.startFrame >= clip.endFrame)
      .map((item) => item.startFrame),
  )
  const sourceEnd = mediaType === 'image' || sourceDurationFrames === undefined
    ? Number.POSITIVE_INFINITY
    : clip.startFrame + sourceDurationFrames - clip.sourceOffsetFrame
  const maximum = Math.min(nextStart, sourceEnd)
  return Math.min(maximum, Math.max(preferredFrame, clip.startFrame + 1))
}

export function splitClipAt(clip: Clip, frame: number, rightClipId: string): SplitClips {
  const splitOffset = frame - clip.startFrame
  const left = createClipSegment(clip, 0, splitOffset, clip.startFrame)
  const right = createClipSegment(clip, splitOffset, clip.endFrame - clip.startFrame, frame)
  return {
    left: { ...left, endFrame: frame },
    right: { ...right, id: rightClipId },
  }
}

export function keepClipRightOf(clip: Clip, frame: number): Clip {
  const offset = frame - clip.startFrame
  const segment = createClipSegment(clip, offset, clip.endFrame - clip.startFrame, frame)
  segment.sourceOffsetFrame = clip.sourceOffsetFrame + offset
  return segment
}

export function keepClipLeftOf(clip: Clip, frame: number): Clip {
  const segment = createClipSegment(clip, 0, frame - clip.startFrame, clip.startFrame)
  segment.endFrame = frame
  return segment
}

export function resizeClipAnimation(clip: Clip, startFrame: number, endFrame: number): Clip {
  const oldDuration = clip.endFrame - clip.startFrame
  const newDuration = endFrame - startFrame
  if (startFrame >= clip.startFrame) {
    const retainedEnd = Math.min(oldDuration, endFrame - clip.startFrame)
    const segment = createClipSegment(
      clip,
      startFrame - clip.startFrame,
      retainedEnd,
      startFrame,
    )
    segment.endFrame = endFrame
    return segment
  }

  const addedFrames = clip.startFrame - startFrame
  const keyframes = cloneClipKeyframes(clip.keyframes)
  for (const property of Object.keys(keyframes) as Array<keyof typeof keyframes>) {
    keyframes[property] = keyframes[property]
      .map((keyframe) => ({ ...keyframe, frame: keyframe.frame + addedFrames }))
      .filter((keyframe) => keyframe.frame < newDuration)
  }
  return {
    ...clip,
    startFrame,
    endFrame,
    transform: {
      positionX: evaluateClipProperty(clip, 'positionX', 0),
      positionY: evaluateClipProperty(clip, 'positionY', 0),
      scale: evaluateClipProperty(clip, 'scale', 0),
      rotation: evaluateClipProperty(clip, 'rotation', 0),
      opacity: evaluateClipProperty(clip, 'opacity', 0),
    },
    keyframes,
  }
}

export function duplicateClipAt(clip: Clip, id: string, startFrame: number): Clip {
  const duration = clip.endFrame - clip.startFrame
  return {
    ...clip,
    id,
    startFrame,
    endFrame: startFrame + duration,
    ...(clip.transform ? { transform: { ...clip.transform } } : {}),
    ...(clip.keyframes ? { keyframes: cloneClipKeyframes(clip.keyframes) } : {}),
    ...cloneClipContent(clip),
    effects: clip.effects.map((effect) => ({ ...effect })),
  }
}

function cloneClipContent(clip: Clip): Partial<Clip> {
  return {
    ...(clip.text ? { text: { ...clip.text } } : {}),
    ...(clip.crop ? { crop: { ...clip.crop } } : {}),
  }
}

function createClipSegment(
  clip: Clip,
  fromOffset: number,
  toOffset: number,
  startFrame: number,
): Clip {
  const duration = toOffset - fromOffset
  const keyframes = cloneClipKeyframes(clip.keyframes)
  const transform = {
    positionX: evaluateClipProperty(clip, 'positionX', fromOffset),
    positionY: evaluateClipProperty(clip, 'positionY', fromOffset),
    scale: evaluateClipProperty(clip, 'scale', fromOffset),
    rotation: evaluateClipProperty(clip, 'rotation', fromOffset),
    opacity: evaluateClipProperty(clip, 'opacity', fromOffset),
  }
  for (const property of Object.keys(keyframes) as Array<keyof typeof keyframes>) {
    const sourceKeyframes = clip.keyframes?.[property] ?? []
    keyframes[property] = keyframes[property]
      .filter((keyframe) => keyframe.frame >= fromOffset && keyframe.frame < toOffset)
      .map((keyframe) => ({ ...keyframe, frame: keyframe.frame - fromOffset }))
    if (
      fromOffset > 0
      && sourceKeyframes.length > 0
      && !keyframes[property].some((keyframe) => keyframe.frame === 0)
    ) {
      keyframes[property].unshift({ frame: 0, value: transform[property] })
    }
    if (
      duration > 0
      && toOffset < clip.endFrame - clip.startFrame
      && sourceKeyframes.some((keyframe) => keyframe.frame >= toOffset)
    ) {
      const boundaryFrame = duration - 1
      if (!keyframes[property].some((keyframe) => keyframe.frame === boundaryFrame)) {
        keyframes[property].push({
          frame: boundaryFrame,
          value: evaluateClipProperty(clip, property, fromOffset + boundaryFrame),
        })
        keyframes[property].sort((left, right) => left.frame - right.frame)
      }
    }
  }
  return {
    ...clip,
    startFrame,
    endFrame: startFrame + duration,
    sourceOffsetFrame: clip.sourceOffsetFrame + fromOffset,
    transform,
    keyframes,
    ...cloneClipContent(clip),
    effects: clip.effects.map((effect) => ({ ...effect })),
  }
}

export function firstAvailableStartAfter(track: Track, clip: Clip): number {
  const duration = clip.endFrame - clip.startFrame
  let candidate = clip.endFrame
  const laterClips = track.clips
    .filter((item) => item.id !== clip.id && item.endFrame > candidate)
    .sort((left, right) => left.startFrame - right.startFrame)

  for (const occupied of laterClips) {
    if (candidate + duration <= occupied.startFrame) return candidate
    if (candidate < occupied.endFrame) candidate = occupied.endFrame
  }
  return candidate
}

export function nearestAvailableStartFrame(
  track: Track,
  preferredStartFrame: number,
  duration: number,
  ignoreClipId?: string,
): number {
  const occupied = track.clips
    .filter((clip) => clip.id !== ignoreClipId)
    .sort((left, right) => left.startFrame - right.startFrame)
  const candidates = new Set<number>([Math.max(0, preferredStartFrame), 0])

  for (const clip of occupied) {
    candidates.add(Math.max(0, clip.startFrame - duration))
    candidates.add(Math.max(0, clip.endFrame))
  }

  return [...candidates]
    .filter((startFrame) => canPlace(track, startFrame, startFrame + duration, ignoreClipId))
    .sort((left, right) =>
      Math.abs(left - preferredStartFrame) - Math.abs(right - preferredStartFrame)
      || left - right,
    )[0] ?? Math.max(0, preferredStartFrame)
}

export function removeEmptyTracks(project: Project): void {
  project.tracks = project.tracks.filter((track) => track.clips.length > 0)
}

/** Takes every clip of a media file out of a project. */
export function removeMediaFromProject(project: Project, mediaId: string): void {
  for (const track of project.tracks) {
    track.clips = track.clips.filter((clip) => clip.mediaId !== mediaId)
  }
  removeEmptyTracks(project)
  reconcileProjectMedia(project)
  const endFrame = Math.max(0, ...project.tracks.flatMap((track) =>
    track.clips.map((clip) => clip.endFrame)))
  project.durationFrames = endFrame || undefined
}

export function reconcileProjectMedia(project: Project): void {
  const usedIds = new Set(project.tracks.flatMap((track) => track.clips.flatMap((clip) => clip.mediaId ?? [])))
  const existing = project.media.filter((reference) => usedIds.delete(reference.assetId))
  project.media = [
    ...existing,
    ...[...usedIds].map((assetId) => ({ assetId })),
  ]
}

/**
 * Later tracks are closer to the viewer and shown higher in the timeline, so a
 * new picture goes on top of the others and new sound goes underneath.
 */
export function insertTrack(project: Project, track: Track): void {
  if (track.type === 'audio') project.tracks.unshift(track)
  else project.tracks.push(track)
}

export function createTrack(project: Project, type: TrackType, id: string): Track {
  const count = project.tracks.filter((track) => track.type === type).length + 1
  return {
    id,
    name: `${type === 'video' ? 'Video' : type === 'audio' ? 'Audio' : 'Text'} ${count}`,
    type,
    clips: [],
    muted: false,
    locked: false,
    visible: true,
  }
}
