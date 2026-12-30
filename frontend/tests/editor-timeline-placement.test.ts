import { describe, expect, it } from 'vitest'

import {
  resolveClipStartFrame,
  snapBoundaryFrame,
  snapClipStartFrame,
  snapTimelinePointerFrame,
} from '@/shared/stores/editor/timeline-placement'
import type { Clip, Track } from '@/shared/types'

function track(clips: Clip[] = []): Track {
  return {
    id: 'track-1',
    name: 'Video 1',
    type: 'video',
    clips,
    muted: false,
    locked: false,
    visible: true,
  }
}

function clip(id: string, startFrame: number, endFrame: number): Clip {
  return {
    id,
    mediaId: `asset-${id}`,
    startFrame,
    endFrame,
    sourceOffsetFrame: 0,
    effects: [],
  }
}

describe('timeline placement', () => {
  it('snaps either clip edge to existing clip edges within eight screen pixels', () => {
    const lane = track([clip('existing', 20, 30)])

    expect(snapClipStartFrame(lane, 31, 5, 0, 2, true)).toBe(30)
    expect(snapClipStartFrame(lane, 17, 5, 0, 2, true)).toBe(15)
    expect(snapClipStartFrame(lane, 35, 5, 0, 2, true)).toBe(35)
  })

  it('snaps to timeline start and playhead, but not when disabled', () => {
    const lane = track()

    expect(snapClipStartFrame(lane, 2, 5, 40, 2, true)).toBe(0)
    expect(snapClipStartFrame(lane, 38, 5, 40, 2, true)).toBe(40)
    expect(snapClipStartFrame(lane, 38, 5, 40, 2, false)).toBe(38)
  })

  it('moves an overlapping drop to the nearest valid position after snapping', () => {
    const lane = track([clip('existing', 10, 20)])

    expect(resolveClipStartFrame(lane, 15, 5, 100, 1, false)).toBe(20)
    expect(resolveClipStartFrame(lane, 18, 5, 100, 1, false)).toBe(20)
  })

  it('snaps a resized clip edge to other clip edges without snapping to itself', () => {
    const lane = track([
      clip('resizing', 0, 20),
      clip('neighbor', 40, 60),
    ])

    expect(snapBoundaryFrame(lane, 39, 0, 2, true, 'resizing')).toBe(40)
    expect(snapBoundaryFrame(lane, 39, 0, 2, false, 'resizing')).toBe(39)
  })

  it('uses clips on every track as placement and resize snap anchors', () => {
    const destination = track()
    const anchorTrack = { ...track([clip('anchor', 20, 30)]), id: 'track-2' }

    expect(resolveClipStartFrame(
      destination,
      31,
      5,
      0,
      2,
      true,
      undefined,
      [destination, anchorTrack],
    )).toBe(30)
    expect(snapBoundaryFrame(
      destination,
      31,
      0,
      2,
      true,
      undefined,
      8,
      [anchorTrack],
    )).toBe(30)
  })

  it('snaps the timeline pointer to the nearest clip boundary across tracks', () => {
    const anchorTrack = track([clip('anchor', 20, 30)])

    expect(snapTimelinePointerFrame(31, [anchorTrack], 2, true)).toBe(30)
    expect(snapTimelinePointerFrame(31, [anchorTrack], 2, false)).toBe(31)
    expect(snapTimelinePointerFrame(35, [anchorTrack], 2, true)).toBe(35)
  })
})
