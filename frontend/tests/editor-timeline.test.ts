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

  it('rejects overlapping moves without changing the clip, and allows frame-aligned resizing', () => {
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
    expect(store.moveClip(track!.id, second!.id, 60)).toBe(false)
    expect(second?.startFrame).toBe(100)
    expect(store.errorMessage).toContain('overlap')
    expect(console.error).toHaveBeenCalledWith('The clip would overlap another clip on this track.')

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
})
