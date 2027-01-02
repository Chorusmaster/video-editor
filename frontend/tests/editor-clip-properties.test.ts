import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { DEFAULT_CLIP_TRANSFORM, evaluateClipTransform } from '@/features/preview/clip-properties'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  setActivePinia(createPinia())
})

function addClip() {
  const store = useEditorStore()
  store.createProject()
  const media: MediaFile = {
    id: 'asset-1',
    name: 'sample.mp4',
    type: 'video',
    src: '/sample.mp4',
    size: 100,
    duration: 3,
  }
  const clip = store.addMediaClip(media)
  if (!clip) throw new Error('Expected the test clip to be created.')
  return { store, clip }
}

describe('editor clip properties', () => {
  it('commits base edits as one undoable dirty project change', () => {
    const { store, clip } = addClip()
    expect(store.setClipProperty(clip.id, 'positionX', 120)).toBe(true)

    expect(clip.transform?.positionX).toBe(120)
    expect(store.isDirty).toBe(true)
    expect(store.undo()).toBe(true)
    expect(store.project?.tracks[0]?.clips[0]?.transform?.positionX).toBe(0)
    expect(store.redo()).toBe(true)
    expect(store.project?.tracks[0]?.clips[0]?.transform?.positionX).toBe(120)
  })

  it('writes an explicit key at the clamped clip-relative playhead frame', () => {
    const { store, clip } = addClip()
    store.seekToFrame(15)

    expect(store.setClipProperty(clip.id, 'positionX', 60, true)).toBe(true)
    expect(clip.keyframes?.positionX).toEqual([{ frame: 15, value: 60 }])
    expect(evaluateClipTransform(clip, 14).positionX).toBe(60)
    expect(evaluateClipTransform(clip, 15).positionX).toBe(60)
  })

  it('commits a canvas transform once and updates already animated properties at the playhead', () => {
    const { store, clip } = addClip()
    clip.keyframes = {
      positionX: [{ frame: 0, value: 0 }, { frame: 20, value: 200 }],
      positionY: [],
      scale: [],
      rotation: [],
      opacity: [],
    }
    store.seekToFrame(10)
    const transform = { ...DEFAULT_CLIP_TRANSFORM, positionX: 75, rotation: 12 }

    expect(store.commitCanvasTransform(clip.id, transform)).toBe(true)
    expect(clip.keyframes?.positionX).toEqual([
      { frame: 0, value: 0 },
      { frame: 10, value: 75 },
      { frame: 20, value: 200 },
    ])
    expect(clip.transform?.rotation).toBe(12)
    expect(store.undo()).toBe(true)
    expect(store.project?.tracks[0]?.clips[0]?.keyframes?.positionX).toHaveLength(2)
  })

  it('changes project dimensions only for positive integer values and supports undo', () => {
    const store = useEditorStore()
    store.createProject()

    expect(store.setProjectDimensions(1080, 1920)).toBe(true)
    expect(store.project).toMatchObject({ width: 1080, height: 1920 })
    expect(store.setProjectDimensions(0, 1920)).toBe(false)
    expect(store.project).toMatchObject({ width: 1080, height: 1920 })
    expect(store.undo()).toBe(true)
    expect(store.project).toMatchObject({ width: 1920, height: 1080 })
  })

  it('rebases animation when a timeline resize trims the beginning of a clip', () => {
    const { store, clip } = addClip()
    const trackId = store.project?.tracks[0]?.id
    expect(trackId).toBeDefined()
    clip.keyframes = {
      positionX: [{ frame: 0, value: 0 }, { frame: 20, value: 200 }, { frame: 40, value: 0 }],
      positionY: [],
      scale: [],
      rotation: [],
      opacity: [],
    }

    expect(store.resizeClip(trackId!, clip.id, 10, 30, 'video', 90)).toBe(true)
    const resized = store.project?.tracks[0]?.clips[0]
    expect(resized?.transform?.positionX).toBe(100)
    expect(resized?.keyframes?.positionX).toEqual([
      { frame: 0, value: 100 },
      { frame: 10, value: 200 },
      { frame: 19, value: 110 },
    ])
    expect(evaluateClipTransform(resized!, 29).positionX).toBe(110)
  })
})
