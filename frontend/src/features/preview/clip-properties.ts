import type {
  Clip,
  ClipCrop,
  ClipKeyframe,
  ClipTransform,
  ClipTransformKeyframes,
  ClipTransformProperty,
} from '@/shared/types'

export const DEFAULT_CLIP_TRANSFORM: Readonly<ClipTransform> = {
  positionX: 0,
  positionY: 0,
  scale: 100,
  rotation: 0,
  opacity: 100,
}

export function createEmptyClipKeyframes(): ClipTransformKeyframes {
  return {
    positionX: [],
    positionY: [],
    scale: [],
    rotation: [],
    opacity: [],
  }
}

export function evaluateClipProperty(
  clip: Clip,
  property: ClipTransformProperty,
  frameOffset: number,
): number {
  const baseValue = clip.transform?.[property] ?? DEFAULT_CLIP_TRANSFORM[property]
  const keyframes = clip.keyframes?.[property] ?? []
  if (!Number.isFinite(frameOffset) || keyframes.length === 0) return baseValue
  if (frameOffset < keyframes[0]!.frame) return keyframes[0]!.value

  let previous = keyframes[0]!
  if (frameOffset === previous.frame) return previous.value
  for (const keyframe of keyframes.slice(1)) {
    if (frameOffset < keyframe.frame) {
      const duration = keyframe.frame - previous.frame
      const progress = (frameOffset - previous.frame) / duration
      const delta = property === 'rotation'
        ? shortestAngleDelta(previous.value, keyframe.value)
        : keyframe.value - previous.value
      return previous.value + delta * progress
    }
    if (frameOffset === keyframe.frame) return keyframe.value
    previous = keyframe
  }
  return previous.value
}

export function evaluateClipTransform(clip: Clip, timelineFrame: number): ClipTransform {
  const frameOffset = timelineFrame - clip.startFrame
  return {
    positionX: evaluateClipProperty(clip, 'positionX', frameOffset),
    positionY: evaluateClipProperty(clip, 'positionY', frameOffset),
    scale: evaluateClipProperty(clip, 'scale', frameOffset),
    rotation: evaluateClipProperty(clip, 'rotation', frameOffset),
    opacity: evaluateClipProperty(clip, 'opacity', frameOffset),
  }
}

export function isValidClipTransform(transform: ClipTransform): boolean {
  return Number.isFinite(transform.positionX)
    && Number.isFinite(transform.positionY)
    && Number.isFinite(transform.scale)
    && transform.scale > 0
    && Number.isFinite(transform.rotation)
    && Number.isFinite(transform.opacity)
    && transform.opacity >= 0
    && transform.opacity <= 100
}

export function isValidClipKeyframes(
  keyframes: ClipTransformKeyframes,
  duration: number,
): boolean {
  return (Object.keys(keyframes) as ClipTransformProperty[]).every((property) => {
    const items = keyframes[property]
    let previousFrame = -1
    return items.every((keyframe: ClipKeyframe) => {
      const validValue = Number.isFinite(keyframe.value)
        && (property !== 'scale' || keyframe.value > 0)
        && (property !== 'opacity' || (keyframe.value >= 0 && keyframe.value <= 100))
      const validFrame = Number.isInteger(keyframe.frame)
        && keyframe.frame > previousFrame
        && keyframe.frame >= 0
        && keyframe.frame < duration
      previousFrame = keyframe.frame
      return validFrame && validValue
    })
  })
}

export function insertClipKeyframe(
  clip: Clip,
  property: ClipTransformProperty,
  frame: number,
  value: number,
): ClipTransformKeyframes {
  const keyframes = cloneClipKeyframes(clip.keyframes)
  const next = keyframes[property].filter((keyframe) => keyframe.frame !== frame)
  next.push({ frame, value })
  next.sort((left, right) => left.frame - right.frame)
  keyframes[property] = next
  return keyframes
}

/** Clip-relative frames that hold at least one keyframe, in order. */
export function keyframeFrames(clip: Clip): number[] {
  const frames = new Set<number>()
  for (const keyframes of Object.values(clip.keyframes ?? {})) {
    for (const keyframe of keyframes) frames.add(keyframe.frame)
  }
  return [...frames].sort((left, right) => left - right)
}

/** Removes a keyframe; the last one leaves its value behind as the base value. */
export function removeClipKeyframe(
  clip: Clip,
  property: ClipTransformProperty,
  frame: number,
): Pick<Clip, 'transform' | 'keyframes'> {
  const keyframes = cloneClipKeyframes(clip.keyframes)
  const removed = keyframes[property].find((keyframe) => keyframe.frame === frame)
  keyframes[property] = keyframes[property].filter((keyframe) => keyframe.frame !== frame)
  const transform = { ...DEFAULT_CLIP_TRANSFORM, ...clip.transform }
  if (removed && keyframes[property].length === 0) transform[property] = removed.value
  return { transform, keyframes }
}

/** Moves every keyframe at one frame to another, replacing what was there. */
export function moveClipKeyframes(clip: Clip, from: number, to: number): ClipTransformKeyframes {
  const keyframes = cloneClipKeyframes(clip.keyframes)
  for (const property of Object.keys(keyframes) as ClipTransformProperty[]) {
    const moved = keyframes[property].find((keyframe) => keyframe.frame === from)
    if (!moved) continue
    keyframes[property] = [
      ...keyframes[property].filter((keyframe) =>
        keyframe.frame !== from && keyframe.frame !== to),
      { frame: to, value: moved.value },
    ].sort((left, right) => left.frame - right.frame)
  }
  return keyframes
}

export const MIN_CROP_SIZE = 1

export function isValidClipCrop(crop: ClipCrop): boolean {
  return [crop.left, crop.top, crop.right, crop.bottom]
    .every((side) => Number.isFinite(side) && side >= 0)
    && crop.left + crop.right <= 100 - MIN_CROP_SIZE
    && crop.top + crop.bottom <= 100 - MIN_CROP_SIZE
}

export function cloneClipKeyframes(
  keyframes: ClipTransformKeyframes | undefined,
): ClipTransformKeyframes {
  const clone = createEmptyClipKeyframes()
  if (!keyframes) return clone
  for (const property of Object.keys(clone) as ClipTransformProperty[]) {
    clone[property] = keyframes[property].map((keyframe) => ({ ...keyframe }))
  }
  return clone
}

function shortestAngleDelta(from: number, to: number): number {
  return ((to - from + 540) % 360) - 180
}
