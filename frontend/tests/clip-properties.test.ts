import { describe, expect, it } from 'vitest'

import {
  DEFAULT_CLIP_TRANSFORM,
  createEmptyClipKeyframes,
  evaluateClipProperty,
  evaluateClipTransform,
  isValidClipKeyframes,
  isValidClipTransform,
  insertClipKeyframe,
} from '@/features/preview/clip-properties'
import {
  keepClipLeftOf,
  keepClipRightOf,
  resizeClipAnimation,
  splitClipAt,
} from '@/shared/stores/editor/timeline-operations'
import type { Clip } from '@/shared/types'

function clip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    mediaId: 'asset-1',
    startFrame: 10,
    endFrame: 30,
    sourceOffsetFrame: 0,
    effects: [],
    ...overrides,
  }
}

describe('clip property evaluation', () => {
  it('uses defaults before the first key, interpolates linearly, and holds the last key', () => {
    const source = clip({
      keyframes: {
        ...createEmptyClipKeyframes(),
        positionX: [{ frame: 5, value: 30 }, { frame: 15, value: 70 }],
      },
    })

    expect(evaluateClipProperty(source, 'positionX', 3)).toBe(0)
    expect(evaluateClipProperty(source, 'positionX', 5)).toBe(30)
    expect(evaluateClipProperty(source, 'positionX', 10)).toBe(50)
    expect(evaluateClipProperty(source, 'positionX', 20)).toBe(70)
  })

  it('interpolates rotation along the shortest angular path', () => {
    const source = clip({
      keyframes: {
        ...createEmptyClipKeyframes(),
        rotation: [{ frame: 0, value: 350 }, { frame: 10, value: 10 }],
      },
    })

    expect(evaluateClipProperty(source, 'rotation', 5)).toBe(360)
  })

  it('validates transform and keyframe bounds', () => {
    const keyframes = createEmptyClipKeyframes()
    keyframes.scale = [{ frame: 19, value: 0 }]
    keyframes.opacity = [{ frame: 2, value: 101 }]

    expect(isValidClipTransform(DEFAULT_CLIP_TRANSFORM)).toBe(true)
    expect(isValidClipTransform({ ...DEFAULT_CLIP_TRANSFORM, scale: 0 })).toBe(false)
    expect(isValidClipKeyframes(keyframes, 20)).toBe(false)

    keyframes.scale = [{ frame: 20, value: 100 }]
    keyframes.opacity = [{ frame: 2, value: 75 }]
    expect(isValidClipKeyframes(keyframes, 20)).toBe(false)
  })

  it('inserts or updates a keyframe in frame order', () => {
    const source = clip({
      keyframes: {
        ...createEmptyClipKeyframes(),
        opacity: [{ frame: 8, value: 40 }],
      },
    })

    expect(insertClipKeyframe(source, 'opacity', 8, 70).opacity)
      .toEqual([{ frame: 8, value: 70 }])
    expect(insertClipKeyframe(source, 'opacity', 2, 20).opacity)
      .toEqual([{ frame: 2, value: 20 }, { frame: 8, value: 40 }])
  })

  it('keeps animation continuous across split and trim boundaries', () => {
    const source = clip({
      transform: { ...DEFAULT_CLIP_TRANSFORM, positionX: 0 },
      keyframes: {
        ...createEmptyClipKeyframes(),
        positionX: [{ frame: 0, value: 0 }, { frame: 10, value: 100 }, { frame: 19, value: 190 }],
      },
    })

    const split = splitClipAt(source, 20, 'clip-2')
    expect(evaluateClipTransform(split.left, 19).positionX).toBe(90)
    expect(split.right.transform?.positionX).toBe(100)
    expect(split.right.keyframes?.positionX).toEqual([
      { frame: 0, value: 100 },
      { frame: 9, value: 190 },
    ])
    expect(evaluateClipTransform(split.right, 25).positionX)
      .toBe(evaluateClipTransform(source, 25).positionX)
    const nonKeyframeSplit = splitClipAt(source, 15, 'clip-3')
    expect(nonKeyframeSplit.right.transform?.positionX).toBe(50)
    expect(nonKeyframeSplit.right.keyframes?.positionX).toEqual([
      { frame: 0, value: 50 },
      { frame: 5, value: 100 },
      { frame: 14, value: 190 },
    ])
    expect(evaluateClipTransform(nonKeyframeSplit.right, 17).positionX)
      .toBe(evaluateClipTransform(source, 17).positionX)

    const headTrimmed = keepClipRightOf(source, 15)
    expect(headTrimmed.transform?.positionX).toBe(50)
    expect(headTrimmed.keyframes?.positionX).toEqual([
      { frame: 0, value: 50 },
      { frame: 5, value: 100 },
      { frame: 14, value: 190 },
    ])
    expect(evaluateClipTransform(headTrimmed, 17).positionX)
      .toBe(evaluateClipTransform(source, 17).positionX)
    expect(evaluateClipTransform(headTrimmed, 20).positionX)
      .toBe(evaluateClipTransform(source, 20).positionX)
    const endTrimmed = keepClipLeftOf(source, 20)
    expect(endTrimmed.keyframes?.positionX).toEqual([
      { frame: 0, value: 0 },
      { frame: 9, value: 90 },
    ])
    expect(evaluateClipTransform(endTrimmed, 19).positionX)
      .toBe(evaluateClipTransform(source, 19).positionX)

    const resized = resizeClipAnimation(source, 15, 25)
    expect(resized.transform?.positionX).toBe(50)
    expect(resized.keyframes?.positionX).toEqual([
      { frame: 0, value: 50 },
      { frame: 5, value: 100 },
      { frame: 9, value: 140 },
    ])
    expect(evaluateClipTransform(resized, 20).positionX)
      .toBe(evaluateClipTransform(source, 20).positionX)
    expect(evaluateClipTransform(resized, 24).positionX)
      .toBe(evaluateClipTransform(source, 24).positionX)
  })
})
