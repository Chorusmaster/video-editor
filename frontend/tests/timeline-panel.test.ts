import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'

import TimelinePanel from '@/features/timeline/TimelinePanel.vue'
import PreviewPanel from '@/features/preview/PreviewPanel.vue'
import { useMediaStore } from '@/features/media/stores/media.store'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile, MediaType } from '@/shared/types'
import {
  activeTimelineDrag,
  beginTimelineDrag,
  clearTimelineDrag,
} from '@/features/timeline/timeline-drag'

function createMedia(id: string, type: MediaType, duration?: number): MediaFile {
  return {
    id,
    name: `${id}.${type}`,
    type,
    src: `/${id}.${type}`,
    size: 10,
    duration,
  }
}

function setup(media: MediaFile) {
  const pinia = createPinia()
  setActivePinia(pinia)
  const editor = useEditorStore()
  editor.createProject()
  useMediaStore().files = [media]
  const wrapper = mount(TimelinePanel, { global: { plugins: [pinia] } })
  return { editor, pinia, wrapper }
}

function setLaneOrigin(element: Element, left: number) {
  Object.defineProperty(element, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      left,
      right: left + 900,
      top: 0,
      bottom: 48,
      width: 900,
      height: 48,
      x: left,
      y: 0,
      toJSON: () => ({}),
    }),
  })
}

function dropEvent(element: Element, clientX: number, data: Record<string, string>) {
  const event = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperties(event, {
    clientX: { value: clientX },
    dataTransfer: {
      value: {
        getData: (type: string) => data[type] ?? '',
      },
    },
  })
  element.dispatchEvent(event)
}

describe('timeline panel', () => {
  it.each([
    ['video', createMedia('video-1', 'video', 2), 'video', 60],
    ['image', createMedia('image-1', 'image'), 'video', 150],
    ['audio', createMedia('audio-1', 'audio', 2), 'audio', 60],
  ] as const)('places the first %s clip on a compatible track', async (_label, media, type, endFrame) => {
    const { editor, wrapper } = setup(media)
    const lane = wrapper.get('[data-testid="timeline-empty-lane"]')

    dropEvent(lane.element, 0, { 'application/x-video-editor-media': media.id })
    await flushPromises()

    expect(editor.project?.tracks).toHaveLength(1)
    expect(editor.project?.tracks[0]).toMatchObject({ type })
    expect(editor.project?.tracks[0]?.clips[0]).toMatchObject({
      mediaId: media.id,
      startFrame: 0,
      endFrame,
    })
    wrapper.unmount()
  })

  it('clears a canceled drag ghost without changing the project', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    const lane = wrapper.get('[data-testid="timeline-empty-lane"]')
    beginTimelineDrag({ kind: 'media', mediaId: media.id })
    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(dragover, 'clientX', { value: 30 })
    lane.element.dispatchEvent(dragover)
    await flushPromises()
    expect(wrapper.find('[data-testid="timeline-drag-ghost"]').exists()).toBe(true)

    lane.element.dispatchEvent(new Event('dragleave', { bubbles: true }))
    await flushPromises()
    expect(wrapper.find('[data-testid="timeline-drag-ghost"]').exists()).toBe(false)
    expect(editor.project?.tracks).toHaveLength(0)
    clearTimelineDrag()
    wrapper.unmount()
  })

  it('positions the playhead at the nearest frame when the timeline is clicked', async () => {
    const { editor, wrapper } = setup(createMedia('video-1', 'video', 2))
    const clip = editor.addMediaClip(createMedia('video-1', 'video', 2))
    expect(clip).not.toBeNull()
    const ruler = wrapper.get('[data-testid="timeline-ruler"]')
    setLaneOrigin(ruler.element, 100)
    const click = new MouseEvent('click', { bubbles: true, clientX: 161 })

    ruler.element.dispatchEvent(click)
    await flushPromises()

    expect(editor.currentFrame).toBe(31)
    expect(editor.selectedElement).toBeNull()
    expect(wrapper.get('[data-testid="timeline-playhead"]').attributes('style')).toContain('62px')
    wrapper.unmount()
  })

  it('seeks within a clip when clicking it and keeps the ruler playhead in sync', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    editor.addMediaClip(media)
    await flushPromises()
    const track = editor.project?.tracks[0]
    expect(track).toBeDefined()
    const lane = wrapper.get(`[data-testid="timeline-lane-${track!.id}"]`)
    setLaneOrigin(lane.element, 100)

    const clip = wrapper.get('[aria-label="video-1.video clip"]')
    clip.element.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX: 151,
    }))
    await flushPromises()

    expect(editor.currentFrame).toBe(26)
    expect(editor.selectedElement?.type).toBe('clip')
    expect(wrapper.get('[data-testid="timeline-ruler"] [data-testid="timeline-playhead"]')
      .attributes('style')).toContain('52px')
    wrapper.unmount()
  })

  it('updates the visible ruler playhead as playback advances', async () => {
    const image = createMedia('still-1', 'image')
    const { editor, pinia, wrapper } = setup(image)
    editor.addMediaClip(image)
    const preview = mount(PreviewPanel, { global: { plugins: [pinia] } })
    const callbacks: FrameRequestCallback[] = []
    let nextId = 0
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callbacks.push(callback)
      nextId += 1
      return nextId
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    await preview.get('[aria-label="Play"]').trigger('click')
    callbacks.shift()?.(1000)
    callbacks.shift()?.(1034)
    await flushPromises()

    expect(editor.currentFrame).toBe(1)
    expect(wrapper.get('[data-testid="timeline-ruler"] [data-testid="timeline-playhead"]')
      .attributes('style')).toContain('2px')
    preview.unmount()
    wrapper.unmount()
  })

  it('snaps pointer seeking to clip boundaries on other tracks', async () => {
    const video = createMedia('video-1', 'video', 2)
    const audio = createMedia('audio-1', 'audio', 1)
    const { editor, wrapper } = setup(video)
    useMediaStore().files.push(audio)
    editor.addMediaClip(audio, undefined, 60)
    await flushPromises()

    const ruler = wrapper.get('[data-testid="timeline-ruler"]')
    setLaneOrigin(ruler.element, 100)
    ruler.element.dispatchEvent(new MouseEvent('click', {
      bubbles: true,
      clientX: 214,
    }))

    expect(editor.currentFrame).toBe(60)
    wrapper.unmount()
  })

  it('seeks to the horizontally visible timeline start from the ruler gutter', async () => {
    const { editor, wrapper } = setup(createMedia('video-1', 'video', 2))
    editor.addMediaClip(createMedia('video-1', 'video', 2))
    expect(editor.selectedElement).not.toBeNull()
    const viewport = wrapper.get('[data-testid="timeline-viewport"]').element as HTMLElement
    viewport.scrollLeft = 300

    await wrapper.get('[data-testid="timeline-ruler-gutter"]').trigger('click')

    expect(editor.currentFrame).toBe(150)
    expect(editor.selectedElement).toBeNull()
    expect(wrapper.get('[data-testid="timeline-ruler-gutter"]').classes()).toContain('sticky')
    expect(wrapper.get('[data-testid="timeline-ruler"]').element.parentElement?.classList)
      .toContain('sticky')
    wrapper.unmount()
  })

  it('wires the split command to the selected clip', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    editor.addMediaClip(media)
    editor.seekToFrame(30)
    await flushPromises()

    await wrapper.get('[aria-label="Split selected clip"]').trigger('click')

    expect(editor.project?.tracks[0]?.clips).toHaveLength(2)
    expect(editor.project?.tracks[0]?.clips.map((clip) => [clip.startFrame, clip.endFrame]))
      .toEqual([[0, 30], [30, 60]])
    wrapper.unmount()
  })

  it('moves clips by frame and resizes them with frame-aligned pointer deltas', async () => {
    const media = createMedia('video-1', 'video', 3)
    const { editor, wrapper } = setup(media)
    const clip = editor.addMediaClip(media)
    const track = editor.project?.tracks[0]
    expect(clip).not.toBeNull()
    expect(track).toBeDefined()
    await flushPromises()

    const lane = wrapper.get(`[data-testid="timeline-lane-${track!.id}"]`)
    setLaneOrigin(lane.element, 100)
    dropEvent(lane.element, 162, {
      'application/x-video-editor-clip': JSON.stringify({
        trackId: track!.id,
        clipId: clip!.id,
      }),
    })
    await flushPromises()

    expect(clip?.startFrame).toBe(31)
    const resizeHandle = wrapper.get('[aria-label="Resize clip end"]')
    const pointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperty(pointerDown, 'clientX', { value: 200 })
    resizeHandle.element.dispatchEvent(pointerDown)
    const pointerMove = new Event('pointermove')
    Object.defineProperty(pointerMove, 'clientX', { value: 204 })
    window.dispatchEvent(pointerMove)
    window.dispatchEvent(new Event('pointerup'))

    expect(clip?.endFrame).toBe(121)
    wrapper.unmount()
  })

  it('records a multi-pointer resize gesture as one undoable edit', async () => {
    const media = createMedia('video-1', 'video', 6)
    const { editor, wrapper } = setup(media)
    const clip = editor.addMediaClip(media)
    const track = editor.project?.tracks[0]
    expect(clip).not.toBeNull()
    expect(track).toBeDefined()
    editor.resizeClip(track!.id, clip!.id, 0, 90, 'video', 180)
    await flushPromises()

    const resizeHandle = wrapper.get('[aria-label="Resize clip end"]')
    const pointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperty(pointerDown, 'clientX', { value: 200 })
    resizeHandle.element.dispatchEvent(pointerDown)
    for (const clientX of [204, 208]) {
      const pointerMove = new Event('pointermove')
      Object.defineProperty(pointerMove, 'clientX', { value: clientX })
      window.dispatchEvent(pointerMove)
    }

    expect(clip?.endFrame).toBe(90)
    window.dispatchEvent(new Event('pointerup'))
    expect(clip?.endFrame).toBe(94)
    expect(editor.undo()).toBe(true)
    expect(editor.project?.tracks[0]?.clips[0]?.endFrame).toBe(90)
    wrapper.unmount()
  })

  it('extends image clips in both directions without source-duration limits', async () => {
    const image = createMedia('image-1', 'image')
    const { editor, wrapper } = setup(image)
    const clip = editor.addMediaClip(image, undefined, 60)
    expect(clip).not.toBeNull()
    await flushPromises()

    const clipElement = wrapper.get('[aria-label="image-1.image clip"]')
    const startHandle = clipElement.get('[aria-label="Resize clip start"]')
    const startDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperty(startDown, 'clientX', { value: 200 })
    startHandle.element.dispatchEvent(startDown)
    const startMove = new Event('pointermove')
    Object.defineProperty(startMove, 'clientX', { value: 140 })
    window.dispatchEvent(startMove)
    await flushPromises()
    expect(clipElement.attributes('style')).toContain('left: 60px')
    window.dispatchEvent(new Event('pointerup'))

    const endHandle = wrapper.get('[aria-label="Resize clip end"]')
    const endDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperty(endDown, 'clientX', { value: 200 })
    endHandle.element.dispatchEvent(endDown)
    const endMove = new Event('pointermove')
    Object.defineProperty(endMove, 'clientX', { value: 260 })
    window.dispatchEvent(endMove)
    window.dispatchEvent(new Event('pointerup'))

    expect(clip).toMatchObject({
      startFrame: 30,
      endFrame: 240,
      sourceOffsetFrame: 0,
    })
    wrapper.unmount()
  })

  it('stops resize previews at the nearest same-track clip instead of showing an invalid tail', async () => {
    const media = createMedia('video-1', 'video', 3)
    const { editor, wrapper } = setup(media)
    const first = editor.addMediaClip(media)
    const track = editor.project?.tracks[0]
    expect(first).not.toBeNull()
    expect(track).toBeDefined()
    const next = editor.addMediaClip(
      createMedia('video-2', 'video', 1),
      track!.id,
      90,
    )
    expect(next?.startFrame).toBe(90)
    await flushPromises()

    const endHandle = wrapper.get('[aria-label="Resize clip end"]')
    const pointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperty(pointerDown, 'clientX', { value: 200 })
    endHandle.element.dispatchEvent(pointerDown)
    const pointerMove = new Event('pointermove')
    Object.defineProperty(pointerMove, 'clientX', { value: 320 })
    window.dispatchEvent(pointerMove)
    await flushPromises()

    expect(wrapper.get('[aria-label="video-1.video clip"]').attributes('style'))
      .toContain('width: 180px')
    window.dispatchEvent(new Event('pointerup'))
    expect(first?.endFrame).toBe(90)
    wrapper.unmount()
  })

  it('stops a video resize preview at the available source duration', async () => {
    const media = createMedia('video-1', 'video', 3)
    const { editor, wrapper } = setup(media)
    const clip = editor.addMediaClip(media)
    expect(clip).not.toBeNull()
    await flushPromises()

    const endHandle = wrapper.get('[aria-label="Resize clip end"]')
    const pointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperty(pointerDown, 'clientX', { value: 200 })
    endHandle.element.dispatchEvent(pointerDown)
    const pointerMove = new Event('pointermove')
    Object.defineProperty(pointerMove, 'clientX', { value: 320 })
    window.dispatchEvent(pointerMove)
    await flushPromises()

    expect(wrapper.get('[aria-label="video-1.video clip"]').attributes('style'))
      .toContain('width: 180px')
    window.dispatchEvent(new Event('pointerup'))
    expect(clip?.endFrame).toBe(90)
    wrapper.unmount()
  })

  it('uses a transparent drag image when moving a clip', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    editor.addMediaClip(media)
    await flushPromises()
    const dataTransfer = {
      effectAllowed: '',
      setData: vi.fn(),
      setDragImage: vi.fn(),
    }
    const clip = wrapper.get('[aria-label="video-1.video clip"]')
    const dragstart = new Event('dragstart', { bubbles: true })
    Object.defineProperty(dragstart, 'dataTransfer', { value: dataTransfer })
    clip.element.dispatchEvent(dragstart)

    const nativeDragImage = dataTransfer.setDragImage.mock.calls[0]?.[0] as HTMLCanvasElement
    expect(dataTransfer.setDragImage).toHaveBeenCalled()
    expect(nativeDragImage.width).toBe(1)
    expect(nativeDragImage.height).toBe(1)
    expect(document.body.contains(nativeDragImage)).toBe(true)

    clip.element.dispatchEvent(new Event('dragend', { bubbles: true }))
    expect(document.body.contains(nativeDragImage)).toBe(false)
    wrapper.unmount()
  })

  it('keeps the cursor at the same relative frame while dragging a clip', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    const clip = editor.addMediaClip(media)
    const track = editor.project?.tracks[0]
    expect(clip).not.toBeNull()
    expect(track).toBeDefined()
    await flushPromises()

    const clipElement = wrapper.get(`[aria-label="video-1.video clip"]`).element
    setLaneOrigin(clipElement, 100)
    const dataTransfer = {
      effectAllowed: '',
      setData: vi.fn(),
      setDragImage: vi.fn(),
    }
    const dragstart = new Event('dragstart', { bubbles: true })
    Object.defineProperties(dragstart, {
      clientX: { value: 140 },
      dataTransfer: { value: dataTransfer },
    })
    clipElement.dispatchEvent(dragstart)
    const lane = wrapper.get(`[data-testid="timeline-lane-${track!.id}"]`)
    setLaneOrigin(lane.element, 100)

    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(dragover, 'clientX', { value: 240 })
    lane.element.dispatchEvent(dragover)
    await flushPromises()
    expect(wrapper.get('[data-testid="timeline-drag-ghost"]').attributes('style'))
      .toContain('left: 100px')

    dropEvent(lane.element, 240, {})
    await flushPromises()
    expect(clip?.startFrame).toBe(50)
    wrapper.unmount()
  })

  it('clamps a clip dragged before the timeline to exactly 00:00', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    const clip = editor.addMediaClip(media)
    const sourceTrack = editor.project?.tracks[0]
    expect(clip).not.toBeNull()
    expect(sourceTrack).toBeDefined()
    await flushPromises()

    const newTrackLane = wrapper.get('[data-testid="timeline-new-track-lane"]')
    setLaneOrigin(newTrackLane.element, 100)
    beginTimelineDrag({
      kind: 'clip',
      trackId: sourceTrack!.id,
      clipId: clip!.id,
      grabOffsetFrames: 20,
    })
    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(dragover, 'clientX', { value: 120 })
    newTrackLane.element.dispatchEvent(dragover)
    await flushPromises()
    expect(wrapper.get('[data-testid="timeline-drag-ghost"]').attributes('style'))
      .toContain('left: 0px')

    dropEvent(newTrackLane.element, 120, {
      'application/x-video-editor-clip': JSON.stringify({
        trackId: sourceTrack!.id,
        clipId: clip!.id,
        grabOffsetFrames: 20,
      }),
    })
    await flushPromises()
    expect(editor.project?.tracks[0]?.clips[0]?.startFrame).toBe(0)
    wrapper.unmount()
  })

  it('logs a failed drop without rendering an error message', async () => {
    const { editor, wrapper } = setup(createMedia('video-1', 'video', 2))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const lane = wrapper.get('[data-testid="timeline-empty-lane"]')

    dropEvent(lane.element, 0, { 'application/x-video-editor-media': 'missing-media' })
    await flushPromises()

    expect(editor.errorMessage).toContain('no longer in the media library')
    expect(consoleError).toHaveBeenCalledWith(
      'The dragged media is no longer in the media library.',
    )
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('exposes track rename, order, lock, and visibility controls', async () => {
    const { editor, wrapper } = setup(createMedia('video-1', 'video', 2))
    editor.addMediaClip(createMedia('video-1', 'video', 2))
    const videoTrack = editor.project?.tracks[0]
    editor.addMediaClip(createMedia('audio-1', 'audio', 2))
    const audioTrack = editor.project?.tracks.find((track) => track.type === 'audio')
    await flushPromises()
    expect(videoTrack).toBeDefined()
    expect(audioTrack).toBeDefined()

    await wrapper.get('[aria-label="Track name: Video 1"]').trigger('dblclick')
    const nameInput = wrapper.get('[aria-label="Track name"]')
    await nameInput.setValue('Picture')
    await nameInput.trigger('keydown.enter')
    expect(videoTrack?.name).toBe('Picture')

    const dataTransfer = {
      effectAllowed: '',
      setData: vi.fn(),
      setDragImage: vi.fn(),
      getData: (type: string) =>
        type === 'application/x-video-editor-track' ? videoTrack!.id : '',
    }
    const dragstart = new Event('dragstart', { bubbles: true })
    Object.defineProperty(dragstart, 'dataTransfer', { value: dataTransfer })
    wrapper.get('[aria-label="Reorder Picture"]').element.dispatchEvent(dragstart)
    const targetRow = wrapper.get(`[data-testid="timeline-track-row-${audioTrack!.id}"]`)
    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperties(drop, {
      clientY: { value: 40 },
      dataTransfer: { value: dataTransfer },
    })
    targetRow.element.dispatchEvent(drop)
    expect(dataTransfer.setData).toHaveBeenCalledWith(
      'application/x-video-editor-track',
      videoTrack!.id,
    )
    expect(dataTransfer.setDragImage).toHaveBeenCalled()
    const nativeDragImage = dataTransfer.setDragImage.mock.calls[0]?.[0] as HTMLCanvasElement
    expect(document.body.contains(nativeDragImage)).toBe(false)
    expect(editor.project?.tracks.map((track) => track.id)).toEqual([
      videoTrack?.id,
      audioTrack?.id,
    ])
    await wrapper.get('[aria-label="Hide Picture"]').trigger('click')
    expect(wrapper.get(`[data-testid="track-state-overlay-${videoTrack!.id}"]`)
      .attributes('data-state')).toBe('hidden')
    await wrapper.get('[aria-label="Show Picture"]').trigger('click')
    await wrapper.get('[aria-label="Lock Picture"]').trigger('click')
    expect(videoTrack?.locked).toBe(true)
    expect(wrapper.get(`[data-testid="track-state-overlay-${videoTrack!.id}"]`)
      .attributes('data-state')).toBe('locked')
    await wrapper.get('[aria-label="Hide Picture"]').trigger('click')
    expect(videoTrack?.visible).toBe(false)
    expect(wrapper.get(`[data-testid="track-state-overlay-${videoTrack!.id}"]`)
      .attributes('data-state')).toBe('locked-hidden')
    expect(wrapper.get(`[data-testid="track-state-overlay-${videoTrack!.id}"]`)
      .classes()).toContain('bg-zinc-950/60')
    expect(wrapper.find('[aria-label="Unlock Picture"] svg').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Show Picture"] svg').exists()).toBe(true)
    expect(wrapper.find('[aria-label="Rename Picture"]').exists()).toBe(false)
    expect(wrapper.find('[aria-label="Undo"] svg').exists()).toBe(true)

    editor.selectedElement = { type: 'clip', element: videoTrack!.clips[0]! }
    await flushPromises()
    expect(wrapper.get('[aria-label="Split selected clip"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })

  it('adjusts zoom with the slider and dynamically changes ruler intervals', async () => {
    const { editor, wrapper } = setup(createMedia('video-1', 'video', 2))
    const slider = wrapper.get('[aria-label="Timeline zoom"]')
    const zoomOut = wrapper.get('[aria-label="Zoom out"]')
    const zoomIn = wrapper.get('[aria-label="Zoom in"]')

    await zoomIn.trigger('click')
    expect(editor.zoom).toBe(1.25)
    expect((slider.element as HTMLInputElement).value).toBe('125')
    await zoomOut.trigger('click')
    expect(editor.zoom).toBe(1)

    await slider.setValue('25')
    expect(editor.zoom).toBe(0.25)
    expect(zoomOut.attributes('disabled')).toBeDefined()
    await zoomIn.trigger('click')
    expect(editor.zoom).toBe(0.5)
    await slider.setValue('25')
    const lowZoomTicks = wrapper.findAll('[data-testid="timeline-ruler-tick"]')
    expect(lowZoomTicks[1]?.attributes('data-second')).toBe('5')

    await slider.setValue('400')
    expect(editor.zoom).toBe(4)
    expect(zoomIn.attributes('disabled')).toBeDefined()
    await zoomOut.trigger('click')
    expect(editor.zoom).toBe(3.75)
    await slider.setValue('400')
    const highZoomTicks = wrapper.findAll('[data-testid="timeline-ruler-tick"]')
    expect(highZoomTicks[1]?.attributes('data-second')).toBe('0.25')
    wrapper.unmount()
  })

  it('renders a media ghost at the committed blank-track position and clears it on drop', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    const lane = wrapper.get('[data-testid="timeline-empty-lane"]')
    setLaneOrigin(lane.element, 100)
    beginTimelineDrag({ kind: 'media', mediaId: media.id })

    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(dragover, 'clientX', { value: 161 })
    lane.element.dispatchEvent(dragover)
    await flushPromises()
    expect(wrapper.get('[data-testid="timeline-drag-ghost"]').attributes('style'))
      .toContain('left: 62px')
    expect(wrapper.get('[data-testid="timeline-drag-ghost"]').attributes('style'))
      .toContain('width: 120px')

    dropEvent(lane.element, 161, { 'application/x-video-editor-media': media.id })
    await flushPromises()
    expect(editor.project?.tracks[0]?.clips[0]?.startFrame).toBe(31)
    expect(wrapper.find('[data-testid="timeline-drag-ghost"]').exists()).toBe(false)
    expect(activeTimelineDrag.value).toBeNull()
    wrapper.unmount()
  })

  it('previews the nearest open position and uses a new track for a clip dropped in blank space', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    const existing = editor.addMediaClip(media)
    const sourceTrack = editor.project?.tracks[0]
    expect(existing).not.toBeNull()
    expect(sourceTrack).toBeDefined()
    await flushPromises()

    const occupiedLane = wrapper.get(`[data-testid="timeline-lane-${sourceTrack!.id}"]`)
    setLaneOrigin(occupiedLane.element, 100)
    beginTimelineDrag({ kind: 'media', mediaId: media.id })
    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(dragover, 'clientX', { value: 160 })
    occupiedLane.element.dispatchEvent(dragover)
    await flushPromises()
    expect(wrapper.get('[data-testid="timeline-drag-ghost"]').attributes('style'))
      .toContain('left: 120px')
    dropEvent(occupiedLane.element, 160, { 'application/x-video-editor-media': media.id })
    await flushPromises()
    expect(sourceTrack?.clips[1]?.startFrame).toBe(60)

    const newTrackLane = wrapper.get('[data-testid="timeline-new-track-lane"]')
    setLaneOrigin(newTrackLane.element, 100)
    beginTimelineDrag({
      kind: 'clip',
      trackId: sourceTrack!.id,
      clipId: existing!.id,
      grabOffsetFrames: 0,
    })
    const clipDragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(clipDragover, 'clientX', { value: 220 })
    newTrackLane.element.dispatchEvent(clipDragover)
    await flushPromises()
    expect(wrapper.get('[data-testid="timeline-drag-ghost"]').attributes('style'))
      .toContain('left: 120px')
    dropEvent(newTrackLane.element, 220, {
      'application/x-video-editor-clip': JSON.stringify({
        trackId: sourceTrack!.id,
        clipId: existing!.id,
        grabOffsetFrames: 0,
      }),
    })
    await flushPromises()
    expect(editor.project?.tracks).toHaveLength(2)
    expect(editor.project?.tracks[1]?.clips[0]?.startFrame).toBe(60)
    expect(activeTimelineDrag.value).toBeNull()
    wrapper.unmount()
    clearTimelineDrag()
  })

  it('does not start a clip move while a resize handle is being dragged', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    editor.addMediaClip(media)
    await flushPromises()
    const pointerDown = new Event('pointerdown', { bubbles: true, cancelable: true })
    Object.defineProperty(pointerDown, 'clientX', { value: 200 })
    wrapper.get('[aria-label="Resize clip end"]').element.dispatchEvent(pointerDown)

    const dragstart = new Event('dragstart', { bubbles: true, cancelable: true })
    wrapper.get('[aria-label="video-1.video clip"]').element.dispatchEvent(dragstart)

    expect(dragstart.defaultPrevented).toBe(true)
    expect(activeTimelineDrag.value).toBeNull()
    wrapper.unmount()
  })

  it('previews a new-track move exactly where the clip lands, ignoring its own edges', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { editor, wrapper } = setup(media)
    const clip = editor.addMediaClip(media, undefined, 60)
    const track = editor.project!.tracks[0]!
    await flushPromises()
    const lane = wrapper.get('[data-testid="timeline-new-track-lane"]')
    setLaneOrigin(lane.element, 100)
    beginTimelineDrag({ kind: 'clip', trackId: track.id, clipId: clip!.id, grabOffsetFrames: 0 })
    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(dragover, 'clientX', { value: 226 })
    lane.element.dispatchEvent(dragover)
    await flushPromises()
    expect(wrapper.get('[data-testid="timeline-drag-ghost"]').attributes('style'))
      .toContain('left: 126px')

    dropEvent(lane.element, 226, {})
    expect(editor.project?.tracks[0]?.clips[0]?.startFrame).toBe(63)
    wrapper.unmount()
  })

  it('removes the ghost when a media drag is cancelled from the library', async () => {
    const media = createMedia('video-1', 'video', 2)
    const { wrapper } = setup(media)
    beginTimelineDrag({ kind: 'media', mediaId: media.id })
    const dragover = new Event('dragover', { bubbles: true, cancelable: true })
    Object.defineProperty(dragover, 'clientX', { value: 30 })
    wrapper.get('[data-testid="timeline-empty-lane"]').element.dispatchEvent(dragover)
    await flushPromises()
    expect(wrapper.find('[data-testid="timeline-drag-ghost"]').exists()).toBe(true)

    clearTimelineDrag()
    await flushPromises()
    expect(wrapper.find('[data-testid="timeline-drag-ghost"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('lists the front track first and drops a dragged track above or below', async () => {
    const image = createMedia('image-1', 'image')
    const { editor, wrapper } = setup(image)
    editor.addMediaClip(image)
    editor.addMediaClipToNewTrack(image, 0)
    await flushPromises()
    const [back, front] = editor.project!.tracks.map((track) => track.id)
    const rows = () => wrapper.findAll('[data-testid^="timeline-track-row-"]')
      .map((row) => row.attributes('data-testid')!.replace('timeline-track-row-', ''))
    expect(rows()).toEqual([front, back])

    const drop = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperties(drop, {
      clientY: { value: 40 },
      dataTransfer: { value: { getData: () => front } },
    })
    wrapper.get(`[data-testid="timeline-track-row-${back}"]`).element.dispatchEvent(drop)
    await flushPromises()
    expect(rows()).toEqual([back, front])
    wrapper.unmount()
  })

  it('shows keyframes on the clip, seeks to a picked one, and moves it by dragging', async () => {
    const image = createMedia('image-1', 'image')
    const { editor, wrapper } = setup(image)
    const clip = editor.addMediaClip(image, undefined, 30)!
    editor.seekToFrame(60)
    editor.setClipProperty(clip.id, 'scale', 50, true)
    editor.setClipProperty(clip.id, 'opacity', 50, true)
    editor.seekToFrame(0)
    await flushPromises()

    const markers = wrapper.findAll('[data-testid="timeline-keyframe"]')
    expect(markers.map((marker) => marker.attributes('data-frame'))).toEqual(['30'])
    const pointer = (type: string, clientX: number) => {
      const event = new Event(type, { bubbles: true, cancelable: true })
      Object.defineProperties(event, { clientX: { value: clientX }, button: { value: 0 } })
      return event
    }
    markers[0]!.element.dispatchEvent(pointer('pointerdown', 100))
    expect(editor.currentFrame).toBe(60)
    window.dispatchEvent(pointer('pointermove', 120))
    window.dispatchEvent(pointer('pointerup', 120))

    expect(clip.keyframes?.scale).toEqual([{ frame: 40, value: 50 }])
    expect(clip.keyframes?.opacity).toEqual([{ frame: 40, value: 50 }])
    expect(clip.startFrame).toBe(30)
    expect(editor.deleteSelection()).toBe(true)
    expect(clip.keyframes?.scale).toEqual([])
    expect(editor.project?.tracks).toHaveLength(1)
    wrapper.unmount()
  })

  it('cuts the clip under the preview axis instead of the one at the playhead', async () => {
    const image = createMedia('image-1', 'image')
    const { editor, wrapper } = setup(image)
    const first = editor.addMediaClip(image)!
    const second = editor.addMediaClipToNewTrack(image, 0)!
    editor.selectClip(first.id)
    editor.seekToFrame(30)
    editor.setPreviewAxisEnabled(true)
    await flushPromises()

    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      callback(0)
      return 0
    })
    const move = new Event('pointermove', { bubbles: true })
    Object.defineProperty(move, 'clientX', { value: 256 + 120 })
    wrapper.get(`[data-clip-id="${second.id}"]`).element.dispatchEvent(move)
    await flushPromises()

    expect(editor.previewFrame).toBe(60)
    expect(wrapper.find('[data-testid="timeline-preview-axis"]').exists()).toBe(true)
    expect(editor.splitSelectedClip()).toBe(true)
    expect(editor.project?.tracks.map((track) => track.clips.map((clip) => clip.endFrame)))
      .toEqual([[150], [60, 150]])

    await wrapper.get('[data-testid="timeline-viewport"]').trigger('pointerleave')
    expect(editor.previewFrame).toBe(30)
    expect(wrapper.find('[data-testid="timeline-preview-axis"]').exists()).toBe(false)
    editor.setPreviewAxisEnabled(false)
    vi.unstubAllGlobals()
    wrapper.unmount()
  })
})
