import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import MediaLibrary from '@/features/media/components/MediaLibrary.vue'
import MediaPanel from '@/features/media/components/MediaPanel.vue'
import { deleteMedia, listMedia, uploadMedia } from '@/features/media/api/media.api'
import { getMediaMetadata } from '@/features/media/utils/media.utils'
import { useMediaStore } from '@/features/media/stores/media.store'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'
import {
  activeTimelineDrag,
  clearTimelineDrag,
} from '@/features/timeline/timeline-drag'

vi.mock('@/features/media/api/media.api', () => ({
  deleteMedia: vi.fn(),
  listMedia: vi.fn(),
  uploadMedia: vi.fn(),
}))

vi.mock('@/features/media/utils/media.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/media/utils/media.utils')>()
  return {
    ...actual,
    getMediaMetadata: vi.fn(),
  }
})

const image: MediaFile = {
  id: 'image-1',
  name: 'still.png',
  type: 'image',
  src: 'http://localhost:8000/image',
  size: 10,
}
const video: MediaFile = {
  id: 'video-1',
  name: 'clip.mp4',
  type: 'video',
  src: 'http://localhost:8000/video',
  size: 20,
}
const audio: MediaFile = {
  id: 'audio-1',
  name: 'music.mp3',
  type: 'audio',
  src: 'http://localhost:8000/audio',
  size: 30,
}

beforeEach(() => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.mocked(deleteMedia).mockResolvedValue()
  vi.mocked(listMedia).mockResolvedValue([])
  vi.mocked(getMediaMetadata).mockResolvedValue({ duration: 2, width: 320, height: 180 })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})

describe('media library presentation', () => {
  it('shows visual thumbnails for images and videos but not audio', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useMediaStore()
    store.files = [image, video, audio]
    const wrapper = mount(MediaLibrary, { global: { plugins: [pinia] } })
    const cards = wrapper.findAll('.grid > button')

    expect(cards).toHaveLength(3)
    expect(cards[0]?.find('img').attributes('src')).toBe(image.src)
    expect(cards[1]?.find('video').attributes('src')).toBe(video.src)
    expect(cards[2]?.find('img').exists()).toBe(false)
    expect(cards[2]?.find('video').exists()).toBe(false)
    expect(cards[2]?.text()).toContain('music.mp3')
  })

  it('uses an invisible native drag image and publishes the dragged media descriptor', () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useMediaStore()
    store.files = [image]
    const wrapper = mount(MediaLibrary, { global: { plugins: [pinia] } })
    const dataTransfer = {
      effectAllowed: '',
      setData: vi.fn(),
      setDragImage: vi.fn(),
    }
    const dragstart = new Event('dragstart', { bubbles: true })
    Object.defineProperty(dragstart, 'dataTransfer', { value: dataTransfer })

    wrapper.get('.grid > button').element.dispatchEvent(dragstart)

    expect(dataTransfer.setData).toHaveBeenCalledWith(
      'application/x-video-editor-media',
      image.id,
    )
    expect(dataTransfer.setDragImage).toHaveBeenCalled()
    const nativeDragImage = dataTransfer.setDragImage.mock.calls[0]?.[0] as HTMLCanvasElement
    expect(nativeDragImage.width).toBe(1)
    expect(nativeDragImage.height).toBe(1)
    expect(document.body.contains(nativeDragImage)).toBe(true)
    expect(activeTimelineDrag.value).toEqual({ kind: 'media', mediaId: image.id })
    wrapper.get('.grid > button').element.dispatchEvent(new Event('dragend', { bubbles: true }))
    expect(activeTimelineDrag.value).toBeNull()
    expect(document.body.contains(nativeDragImage)).toBe(false)
    wrapper.unmount()
    clearTimelineDrag()
  })
})

describe('media import feedback', () => {
  it('clears the selected clip when the media panel is clicked', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.mocked(listMedia).mockResolvedValue([image])
    useMediaStore().files = [image]
    const editor = useEditorStore()
    editor.createProject()
    editor.addMediaClip(image)
    expect(editor.selectedElement).not.toBeNull()

    const wrapper = mount(MediaPanel, { global: { plugins: [pinia] } })
    await flushPromises()
    await wrapper.get('.grid > button').trigger('click')

    expect(editor.selectedElement).toBeNull()
    wrapper.unmount()
  })

  it('logs backend upload errors without displaying outcome messages', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.mocked(uploadMedia).mockRejectedValue(new Error('Unsupported media file'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(MediaPanel, { global: { plugins: [pinia] } })
    await flushPromises()

    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' })
    const input = wrapper.get('input[type="file"]')
    Object.defineProperty(input.element, 'files', { configurable: true, value: [file] })
    await input.trigger('change')
    await flushPromises()

    expect(useMediaStore().errorMessage).toContain('Unsupported media file')
    expect(consoleError).toHaveBeenCalledWith('clip.mp4: Unsupported media file')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('keeps the loading indicator while the media library request is pending', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.mocked(listMedia).mockReturnValue(new Promise<MediaFile[]>(() => {}))
    const wrapper = mount(MediaPanel, { global: { plugins: [pinia] } })
    await wrapper.vm.$nextTick()

    expect(wrapper.get('[role="status"]').text()).toContain('Loading media library')
  })

  it('removes the selected unused asset with Delete', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useMediaStore()
    store.files = [image]
    const wrapper = mount(MediaLibrary, { global: { plugins: [pinia] } })
    const card = wrapper.get('.grid > button')

    await card.trigger('click')
    await card.trigger('keydown', { key: 'Delete' })
    await flushPromises()

    expect(deleteMedia).toHaveBeenCalledWith(image.id)
    expect(store.files).toHaveLength(0)
  })

  it('keeps a selected asset when Backspace would remove an in-use clip', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useMediaStore()
    store.files = [image]
    useEditorStore().project = {
      id: 'project-1',
      name: 'Project',
      width: 1920,
      height: 1080,
      frameRate: 30,
      media: [{ assetId: image.id }],
      tracks: [{
        id: 'track-1',
        name: 'Video 1',
        type: 'video',
        clips: [{
          id: 'clip-1',
          mediaId: image.id,
          startFrame: 0,
          endFrame: 60,
          sourceOffsetFrame: 0,
          effects: [],
        }],
        muted: false,
        locked: false,
        visible: true,
      }],
      createdAt: 1,
      updatedAt: 1,
    }
    const wrapper = mount(MediaLibrary, { global: { plugins: [pinia] } })
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const card = wrapper.get('.grid > button')

    await card.trigger('click')
    await card.trigger('keydown', { key: 'Backspace' })
    await flushPromises()

    expect(deleteMedia).not.toHaveBeenCalled()
    expect(store.files).toHaveLength(1)
    expect(store.errorMessage).toContain('used by a project clip')
    expect(consoleError).toHaveBeenCalledWith('This media is used by a project clip and cannot be removed.')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
