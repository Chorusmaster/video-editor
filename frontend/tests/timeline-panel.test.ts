import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'

import TimelinePanel from '@/features/timeline/TimelinePanel.vue'
import { useMediaStore } from '@/features/media/stores/media.store'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile, MediaType } from '@/shared/types'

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
  return { editor, wrapper }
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

  it('positions the playhead at the nearest frame when the timeline is clicked', async () => {
    const { editor, wrapper } = setup(createMedia('video-1', 'video', 2))
    const ruler = wrapper.get('[data-testid="timeline-ruler"]')
    setLaneOrigin(ruler.element, 100)
    const click = new MouseEvent('click', { bubbles: true, clientX: 161 })

    ruler.element.dispatchEvent(click)
    await flushPromises()

    expect(editor.currentFrame).toBe(31)
    expect(wrapper.get('[data-testid="timeline-playhead"]').attributes('style')).toContain('62px')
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

    expect(clip?.endFrame).toBe(123)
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
})
