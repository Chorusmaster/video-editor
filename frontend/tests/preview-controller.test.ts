import { describe, expect, it } from 'vitest'

import {
  activeClipsAtFrame,
  advancePlaybackFrame,
  projectEndFrame,
  sourceTimeAtFrame,
} from '@/features/preview/preview.controller'
import type { Clip, Project, Track } from '@/shared/types'

const clip: Clip = {
  id: 'clip-1',
  mediaId: 'asset-1',
  startFrame: 30,
  endFrame: 90,
  sourceOffsetFrame: 15,
  effects: [],
}

function track(overrides: Partial<Track> = {}): Track {
  return {
    id: 'track-1',
    name: 'Video 1',
    type: 'video',
    clips: [clip],
    muted: false,
    locked: false,
    visible: true,
    ...overrides,
  }
}

function project(tracks: Track[]): Project {
  return {
    id: 'project-1',
    name: 'Project',
    width: 1920,
    height: 1080,
    frameRate: 30,
    media: [{ assetId: 'asset-1' }],
    tracks,
    createdAt: 1,
    updatedAt: 1,
  }
}

describe('preview controller', () => {
  it('maps project frames to source time, including source offsets and clip boundaries', () => {
    expect(sourceTimeAtFrame(clip, 45, 30)).toBe(1)
    expect(sourceTimeAtFrame(clip, 29, 30)).toBeNull()
    expect(sourceTimeAtFrame(clip, 90, 30)).toBeNull()
    expect(() => sourceTimeAtFrame(clip, 45, 0)).toThrow(RangeError)
  })

  it('returns active visible clips in track order', () => {
    const lowerTrack = track({ id: 'lower' })
    const hiddenTrack = track({ id: 'hidden', visible: false })
    const upperTrack = track({ id: 'upper' })

    expect(activeClipsAtFrame(
      project([lowerTrack, hiddenTrack, upperTrack]),
      45,
      'video',
    ).map(({ track: activeTrack }) => activeTrack.id)).toEqual(['lower', 'upper'])
    expect(activeClipsAtFrame(project([lowerTrack]), 90, 'video')).toEqual([])
  })

  it('advances fractional frame time and stops exactly at the project end', () => {
    const first = advancePlaybackFrame(0, 50, 30, 0, 90)
    expect(first).toEqual({ frame: 1, remainder: 0.5, ended: false })

    const second = advancePlaybackFrame(first.frame, 17, 30, first.remainder, 90)
    expect(second.frame).toBe(2)
    expect(second.ended).toBe(false)

    const last = advancePlaybackFrame(60, 1000, 30, 0, 90)
    expect(last).toEqual({ frame: 90, remainder: 0, ended: true })
    expect(projectEndFrame(project([track()]))).toBe(90)
  })
})
