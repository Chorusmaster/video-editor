import type { Clip, MediaFile, MediaType, Project, Track, TrackType } from '@/shared/types'

export interface SplitClips {
  left: Clip
  right: Clip
}

export function durationFramesForMedia(media: MediaFile, frameRate: number): number {
  if (media.type === 'image') return Math.round(5 * frameRate)
  return typeof media.duration === 'number' && Number.isFinite(media.duration)
    ? Math.round(media.duration * frameRate)
    : 0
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
  return {
    left: { ...clip, endFrame: frame, effects: clip.effects.map((effect) => ({ ...effect })) },
    right: {
      ...clip,
      id: rightClipId,
      startFrame: frame,
      sourceOffsetFrame: clip.sourceOffsetFrame + frame - clip.startFrame,
      effects: clip.effects.map((effect) => ({ ...effect })),
    },
  }
}

export function keepClipRightOf(clip: Clip, frame: number): Clip {
  return {
    ...clip,
    startFrame: frame,
    sourceOffsetFrame: clip.sourceOffsetFrame + frame - clip.startFrame,
  }
}

export function keepClipLeftOf(clip: Clip, frame: number): Clip {
  return { ...clip, endFrame: frame }
}

export function duplicateClipAt(clip: Clip, id: string, startFrame: number): Clip {
  const duration = clip.endFrame - clip.startFrame
  return {
    ...clip,
    id,
    startFrame,
    endFrame: startFrame + duration,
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

export function reconcileProjectMedia(project: Project): void {
  const usedIds = new Set(project.tracks.flatMap((track) => track.clips.map((clip) => clip.mediaId)))
  const existing = project.media.filter((reference) => usedIds.delete(reference.assetId))
  project.media = [
    ...existing,
    ...[...usedIds].map((assetId) => ({ assetId })),
  ]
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
