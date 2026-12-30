import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.restoreAllMocks()
})

function media(overrides: Partial<MediaFile> = {}): MediaFile {
  return {
    id: 'asset-1',
    name: 'sample.mp4',
    type: 'video',
    src: '/sample.mp4',
    size: 100,
    duration: 3,
    ...overrides,
  }
}

describe('editor timeline state', () => {
  it('creates a compatible first track and gives still images five seconds', () => {
    const store = useEditorStore()
    store.createProject()

    const clip = store.addMediaClip(media({
      id: 'image-1',
      name: 'still.png',
      type: 'image',
      duration: undefined,
    }))

    expect(clip).toMatchObject({
      mediaId: 'image-1',
      startFrame: 0,
      endFrame: 150,
      sourceOffsetFrame: 0,
    })
    expect(store.project?.tracks).toHaveLength(1)
    expect(store.project?.tracks[0]).toMatchObject({ name: 'Video 1', type: 'video' })
    expect(store.project?.media).toEqual([{ assetId: 'image-1' }])
    expect(store.project?.durationFrames).toBe(150)
  })

  it('places audio on an audio track using browser-reported duration', () => {
    const store = useEditorStore()
    store.createProject()
    store.seekToFrame(15)

    const clip = store.addMediaClip(media({
      id: 'audio-1',
      name: 'sound.wav',
      type: 'audio',
      duration: 2,
    }))

    expect(clip).toMatchObject({ startFrame: 15, endFrame: 75 })
    expect(store.project?.tracks[0]).toMatchObject({ name: 'Audio 1', type: 'audio' })
  })

  it('moves overlaps to the nearest available position and allows frame-aligned resizing', () => {
    const store = useEditorStore()
    store.createProject()
    const first = store.addMediaClip(media())
    store.seekToFrame(100)
    const second = store.addMediaClip(media({
      id: 'asset-2',
      duration: 1,
      name: 'second.mp4',
    }))
    const track = store.project?.tracks[0]

    expect(first).not.toBeNull()
    expect(second).not.toBeNull()
    expect(track).toBeDefined()
    expect(store.moveClip(track!.id, second!.id, 60)).toBe(true)
    expect(second?.startFrame).toBe(90)

    expect(store.moveClip(track!.id, second!.id, 90)).toBe(true)
    expect(store.resizeClip(track!.id, second!.id, 92, 119)).toBe(true)
    expect(second).toMatchObject({
      startFrame: 92,
      endFrame: 119,
      sourceOffsetFrame: 2,
    })
    expect(store.resizeClip(track!.id, second!.id, 92.5, 119)).toBe(false)
  })

  it('creates another compatible track when the playhead placement would overlap', () => {
    const store = useEditorStore()
    store.createProject()
    store.addMediaClip(media())
    store.seekToFrame(60)

    const clip = store.addMediaClip(media({ id: 'overlap.mp4' }))

    expect(store.project?.tracks).toHaveLength(2)
    expect(store.project?.tracks[1]).toMatchObject({ name: 'Video 2', type: 'video' })
    expect(clip?.startFrame).toBe(60)
  })

  it('undoes and redoes timeline edits without recording playhead changes', () => {
    const store = useEditorStore()
    store.createProject()
    const clip = store.addMediaClip(media())

    expect(store.canUndo).toBe(true)
    store.seekToFrame(45)
    expect(store.undo()).toBe(true)
    expect(store.project?.tracks).toHaveLength(0)
    expect(store.currentFrame).toBe(45)
    expect(store.canRedo).toBe(true)

    expect(store.redo()).toBe(true)
    expect(store.project?.tracks[0]?.clips[0]?.id).toBe(clip?.id)
    expect(store.project?.media).toEqual([{ assetId: 'asset-1' }])
    expect(store.canRedo).toBe(false)
  })

  it('rebinds a selected clip to the restored project after undo', () => {
    const store = useEditorStore()
    store.createProject()
    const clip = store.addMediaClip(media())
    const track = store.project?.tracks[0]
    expect(clip).not.toBeNull()
    expect(track).toBeDefined()
    store.selectedElement = { type: 'clip', element: clip! }
    store.resizeClip(track!.id, clip!.id, 3, 60)

    expect(store.undo()).toBe(true)
    const restoredClip = store.project?.tracks[0]?.clips[0]
    expect(store.selectedElement).toEqual({ type: 'clip', element: restoredClip })
    expect(store.selectedElement?.type === 'clip' && store.selectedElement.element)
      .toBe(restoredClip)
  })

  it('clears redo after a new edit and retains only the latest 100 edits', () => {
    const store = useEditorStore()
    store.createProject()
    store.addMediaClip(media())
    store.undo()
    store.addMediaClip(media({ id: 'replacement' }))
    expect(store.canRedo).toBe(false)

    store.createProject()
    for (let index = 0; index < 101; index += 1) {
      store.seekToFrame(index * 60)
      store.addMediaClip(media({ id: `asset-${index}`, duration: 1 }))
    }

    for (let index = 0; index < 100; index += 1) {
      expect(store.undo()).toBe(true)
    }
    expect(store.undo()).toBe(false)
    expect(store.project?.tracks[0]?.clips).toHaveLength(1)
  })

  it('splits and trims only the selected clip at an interior playhead frame', () => {
    const store = useEditorStore()
    store.createProject()
    const original = store.addMediaClip(media())
    const track = store.project?.tracks[0]
    expect(original).not.toBeNull()
    expect(track).toBeDefined()

    expect(store.splitSelectedClip()).toBe(false)
    store.seekToFrame(45)
    expect(store.splitSelectedClip()).toBe(true)
    expect(track?.clips).toHaveLength(2)
    expect(track?.clips[0]).toMatchObject({ startFrame: 0, endFrame: 45, sourceOffsetFrame: 0 })
    expect(track?.clips[1]).toMatchObject({ startFrame: 45, endFrame: 90, sourceOffsetFrame: 45 })

    store.selectedElement = { type: 'clip', element: track!.clips[1]! }
    store.seekToFrame(60)
    expect(store.splitDeleteLeft()).toBe(true)
    expect(track?.clips[1]).toMatchObject({ startFrame: 60, endFrame: 90, sourceOffsetFrame: 60 })
    store.seekToFrame(75)
    expect(store.splitDeleteRight()).toBe(true)
    expect(track?.clips[1]).toMatchObject({ startFrame: 60, endFrame: 75, sourceOffsetFrame: 60 })
  })

  it('duplicates clips into the first available gap and removes empty tracks on delete', () => {
    const store = useEditorStore()
    store.createProject()
    const source = store.addMediaClip(media())
    const track = store.project?.tracks[0]
    expect(source).not.toBeNull()
    expect(track).toBeDefined()

    const duplicate = store.duplicateSelectedClip()
    expect(duplicate).toMatchObject({ startFrame: 90, endFrame: 180, mediaId: 'asset-1' })
    expect(store.project?.media).toEqual([{ assetId: 'asset-1' }])

    store.selectedElement = { type: 'clip', element: source! }
    expect(store.deleteSelectedClip()).toBe(true)
    expect(track?.clips).toHaveLength(1)
    store.selectedElement = { type: 'clip', element: duplicate! }
    expect(store.deleteSelectedClip()).toBe(true)
    expect(store.project?.tracks).toHaveLength(0)
    expect(store.project?.media).toHaveLength(0)
  })

  it('places a duplicate after the next occupied clip when the immediate gap is unavailable', () => {
    const store = useEditorStore()
    store.createProject()
    const source = store.addMediaClip(media())
    const track = store.project?.tracks[0]
    expect(source).not.toBeNull()
    expect(track).toBeDefined()
    store.addMediaClip(media({ id: 'asset-2', duration: 1 }), track!.id, 90)
    store.selectedElement = { type: 'clip', element: source! }

    expect(store.duplicateSelectedClip()).toMatchObject({
      startFrame: 120,
      endFrame: 210,
    })
  })

  it('allows track-level changes on locked tracks but prevents clip edits', () => {
    const store = useEditorStore()
    store.createProject()
    const clip = store.addMediaClip(media())
    const track = store.project?.tracks[0]
    expect(clip).not.toBeNull()
    expect(track).toBeDefined()

    expect(store.setTrackLocked(track!.id, true)).toBe(true)
    expect(store.renameTrack(track!.id, 'Locked video')).toBe(true)
    expect(store.setTrackVisible(track!.id, false)).toBe(true)
    expect(store.reorderTrack(track!.id, 0)).toBe(true)
    expect(store.moveClip(track!.id, clip!.id, 30)).toBe(false)
    expect(store.resizeClip(track!.id, clip!.id, 1, 60)).toBe(false)
    store.selectedElement = { type: 'clip', element: clip! }
    expect(store.duplicateSelectedClip()).toBeNull()
    expect(store.deleteSelectedClip()).toBe(false)
    expect(track?.clips).toHaveLength(1)
    expect(track).toMatchObject({ name: 'Locked video', locked: true, visible: false })
  })

  it('moves a clip onto a newly created compatible track and removes its emptied source', () => {
    const store = useEditorStore()
    store.createProject()
    const clip = store.addMediaClip(media())
    const sourceTrack = store.project?.tracks[0]
    expect(clip).not.toBeNull()
    expect(sourceTrack).toBeDefined()

    expect(store.moveClipToNewTrack(sourceTrack!.id, clip!.id, 60)).toBe(true)
    expect(store.project?.tracks).toHaveLength(1)
    expect(store.project?.tracks[0]).toMatchObject({
      name: 'Video 1',
      type: 'video',
      clips: [{ id: clip!.id, startFrame: 60 }],
    })
  })

  it('reorders tracks and exposes snapping as a default-on timeline preference', () => {
    const store = useEditorStore()
    store.createProject()
    store.addMediaClip(media())
    store.addMediaClip(media({ id: 'audio-1', type: 'audio' }))
    const first = store.project?.tracks[0]
    const second = store.project?.tracks[1]
    expect(store.snappingEnabled).toBe(true)
    expect(first).toBeDefined()
    expect(second).toBeDefined()

    expect(store.reorderTrack(first!.id, 1)).toBe(true)
    expect(store.project?.tracks.map((track) => track.id)).toEqual([second!.id, first!.id])
    store.setSnappingEnabled(false)
    expect(store.snappingEnabled).toBe(false)
  })
})
