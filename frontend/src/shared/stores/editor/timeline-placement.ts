import type { Track } from '@/shared/types'
import { canPlace, nearestAvailableStartFrame } from './timeline-operations'

interface SnapAnchor {
  frame: number
  clipEdgeOffset: number
}

export function snapBoundaryFrame(
  track: Track,
  preferredFrame: number,
  playheadFrame: number,
  pixelsPerFrame: number,
  enabled: boolean,
  ignoreClipId?: string,
  thresholdPixels = 8,
  anchorTracks: Track[] = [track],
): number {
  if (!enabled || pixelsPerFrame <= 0) return preferredFrame
  const anchors = [
    0,
    playheadFrame,
    ...anchorTracks.flatMap((item) => item.clips
      .filter((clip) => clip.id !== ignoreClipId)
      .flatMap((clip) => [clip.startFrame, clip.endFrame])),
  ]
  const nearest = anchors
    .map((frame) => ({
      frame,
      distancePixels: Math.abs(preferredFrame - frame) * pixelsPerFrame,
    }))
    .filter(({ distancePixels }) => distancePixels <= thresholdPixels)
    .sort((left, right) =>
      left.distancePixels - right.distancePixels || left.frame - right.frame,
    )
  return nearest[0]?.frame ?? preferredFrame
}

export function snapClipStartFrame(
  track: Track,
  preferredStartFrame: number,
  duration: number,
  playheadFrame: number,
  pixelsPerFrame: number,
  enabled: boolean,
  ignoreClipId?: string,
  thresholdPixels = 8,
  anchorTracks: Track[] = [track],
): number {
  if (!enabled || pixelsPerFrame <= 0) return preferredStartFrame

  const anchors: SnapAnchor[] = [
    { frame: 0, clipEdgeOffset: 0 },
    { frame: playheadFrame, clipEdgeOffset: 0 },
    { frame: playheadFrame, clipEdgeOffset: duration },
  ]
  for (const anchorTrack of anchorTracks) {
    for (const clip of anchorTrack.clips) {
      if (clip.id === ignoreClipId) continue
      anchors.push(
        { frame: clip.startFrame, clipEdgeOffset: 0 },
        { frame: clip.startFrame, clipEdgeOffset: duration },
        { frame: clip.endFrame, clipEdgeOffset: 0 },
        { frame: clip.endFrame, clipEdgeOffset: duration },
      )
    }
  }

  const candidates = anchors
    .map(({ frame, clipEdgeOffset }) => ({
      startFrame: frame - clipEdgeOffset,
      distancePixels: Math.abs(
        preferredStartFrame + clipEdgeOffset - frame,
      ) * pixelsPerFrame,
    }))
    .filter(({ startFrame, distancePixels }) =>
      startFrame >= 0 && distancePixels <= thresholdPixels,
    )
    .sort((left, right) =>
      left.distancePixels - right.distancePixels || left.startFrame - right.startFrame,
    )

  return candidates[0]?.startFrame ?? preferredStartFrame
}

export function resolveClipStartFrame(
  track: Track,
  preferredStartFrame: number,
  duration: number,
  playheadFrame: number,
  pixelsPerFrame: number,
  snappingEnabled: boolean,
  ignoreClipId?: string,
  anchorTracks: Track[] = [track],
): number {
  const clampedStartFrame = Math.max(0, preferredStartFrame)
  const snapped = snapClipStartFrame(
    track,
    clampedStartFrame,
    duration,
    playheadFrame,
    pixelsPerFrame,
    snappingEnabled,
    ignoreClipId,
    8,
    anchorTracks,
  )
  if (canPlace(track, snapped, snapped + duration, ignoreClipId)) return snapped
  return nearestAvailableStartFrame(track, snapped, duration, ignoreClipId)
}

export function snapTimelinePointerFrame(
  preferredFrame: number,
  tracks: Track[],
  pixelsPerFrame: number,
  enabled: boolean,
  thresholdPixels = 8,
): number {
  if (!enabled || pixelsPerFrame <= 0) return preferredFrame
  const candidates = [
    0,
    ...tracks.flatMap((track) =>
      track.clips.flatMap((clip) => [clip.startFrame, clip.endFrame]),
    ),
  ]
    .map((frame) => ({
      frame,
      distancePixels: Math.abs(preferredFrame - frame) * pixelsPerFrame,
    }))
    .filter(({ distancePixels }) => distancePixels <= thresholdPixels)
    .sort((left, right) =>
      left.distancePixels - right.distancePixels || left.frame - right.frame,
    )
  return candidates[0]?.frame ?? preferredFrame
}
