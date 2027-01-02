import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'

import { repeatedTime } from '@/features/preview/preview.controller'
import { useEditorStore } from '@/shared/stores/editor'
import {
  createTrack,
  constrainResizeBoundary,
  duplicateClipAt,
  durationFramesForMedia,
  firstAvailableStartAfter,
  keepClipLeftOf,
  keepClipRightOf,
  nearestAvailableStartFrame,
  reconcileProjectMedia,
  removeEmptyTracks,
  splitClipAt,
} from '@/shared/stores/editor/timeline-operations'
import type { Clip, MediaFile, Project, Track } from '@/shared/types'

function clip(overrides: Partial<Clip> = {}): Clip {
  return {
    id: 'clip-1',
    mediaId: 'asset-1',
    startFrame: 10,
    endFrame: 30,
    sourceOffsetFrame: 4,
    effects: [],
    ...overrides,
  }
}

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

function project(tracks: Track[], assetIds: string[] = []): Project {
  return {
    id: 'project-1',
    name: 'Project',
    width: 1920,
    height: 1080,
    frameRate: 30,
    media: assetIds.map((assetId) => ({ assetId })),
    tracks,
    createdAt: 0,
    updatedAt: 0,
  }
}

describe('timeline operations', () => {
  it('splits a clip while preserving source offsets and independent effects', () => {
    const source = clip({
      effects: [{ id: 'effect-1', type: 'blur', value: 2, enabled: true }],
    })

    const result = splitClipAt(source, 18, 'clip-2')

    expect(result.left).toMatchObject({ startFrame: 10, endFrame: 18, sourceOffsetFrame: 4 })
    expect(result.right).toMatchObject({ startFrame: 18, endFrame: 30, sourceOffsetFrame: 12 })
    expect(result.right.id).toBe('clip-2')
    expect(result.right.effects).not.toBe(source.effects)
    expect(keepClipRightOf(source, 18)).toMatchObject({ startFrame: 18, sourceOffsetFrame: 12 })
    expect(keepClipLeftOf(source, 18)).toMatchObject({ endFrame: 18, sourceOffsetFrame: 4 })
  })

  it('places duplicates directly after the source or in the next available gap', () => {
    const source = clip()
    const emptyTrack = track([source])
    const occupiedTrack = track([
      source,
      clip({ id: 'clip-2', startFrame: 30, endFrame: 55 }),
    ])

    expect(firstAvailableStartAfter(emptyTrack, source)).toBe(30)
    expect(firstAvailableStartAfter(occupiedTrack, source)).toBe(55)
    expect(duplicateClipAt(source, 'clip-3', 55)).toMatchObject({
      id: 'clip-3',
      startFrame: 55,
      endFrame: 75,
    })
  })

  it('chooses the nearest valid non-overlapping start with earlier tie-break', () => {
    const occupiedTrack = track([clip({ startFrame: 10, endFrame: 19 })])

    expect(nearestAvailableStartFrame(occupiedTrack, 12, 5)).toBe(5)
    expect(nearestAvailableStartFrame(occupiedTrack, 15, 3)).toBe(19)
  })

  it('constrains resize boundaries to the timeline, source start, and neighboring clips', () => {
    const imageTrack = track([
      clip({ id: 'previous', startFrame: 0, endFrame: 20 }),
      clip({ id: 'image', startFrame: 30, endFrame: 60, sourceOffsetFrame: 0 }),
      clip({ id: 'next', startFrame: 70, endFrame: 90 }),
    ])
    const videoTrack = track([
      clip({ id: 'video', startFrame: 30, endFrame: 60, sourceOffsetFrame: 10 }),
    ])

    expect(constrainResizeBoundary(imageTrack, 'image', 'start', -10, 'image')).toBe(20)
    expect(constrainResizeBoundary(imageTrack, 'image', 'end', 100, 'image')).toBe(70)
    expect(constrainResizeBoundary(imageTrack, 'image', 'end', 10, 'image')).toBe(31)
    expect(constrainResizeBoundary(videoTrack, 'video', 'start', 0, 'video')).toBe(20)
    expect(constrainResizeBoundary(videoTrack, 'video', 'end', 150, 'video', 90)).toBe(110)
  })

  it('creates compatible track defaults and reconciles empty tracks and project media', () => {
    const current = project([
      track([clip()]),
      track([],),
    ], ['asset-1', 'unused'])
    current.tracks[0]!.type = 'audio'

    removeEmptyTracks(current)
    reconcileProjectMedia(current)

    expect(current.tracks).toHaveLength(1)
    expect(current.media).toEqual([{ assetId: 'asset-1' }])
    expect(createTrack(current, 'text', 'track-text')).toMatchObject({
      id: 'track-text',
      name: 'Text 1',
      type: 'text',
      locked: false,
      visible: true,
    })
  })

  it('repeats short animations and lets them extend past both ends of the source', () => {
    const media: MediaFile = {
      id: 'gif', name: 'a.gif', type: 'video', src: '/a', size: 1, duration: 1, loops: true,
    }
    expect(durationFramesForMedia(media, 30)).toBe(90)
    expect(repeatedTime(2.25, media)).toBeCloseTo(0.25)

    setActivePinia(createPinia())
    const editor = useEditorStore()
    editor.createProject()
    const clip = editor.addMediaClip(media, undefined, 60)!
    const trackId = editor.project!.tracks[0]!.id
    expect(editor.resizeClip(trackId, clip.id, 20, 300, 'image', 30)).toBe(true)
    expect(clip).toMatchObject({ startFrame: 20, endFrame: 300, sourceOffsetFrame: 20 })
  })

  it('forgets deleted media in the undo history and the saved state', () => {
    setActivePinia(createPinia())
    const editor = useEditorStore()
    editor.createProject()
    const media: MediaFile = { id: 'a', name: 'a.png', type: 'image', src: '/a', size: 1 }
    editor.addMediaClip(media)
    editor.addMediaClip({ ...media, id: 'b' }, undefined, 200)
    editor.deleteSelectedClip()

    editor.removeMediaClips('b')
    editor.undo()
    expect(editor.project?.tracks.flatMap((track) => track.clips).map((clip) => clip.mediaId))
      .toEqual(['a'])
    expect(editor.project?.media).toEqual([{ assetId: 'a' }])
  })
})
