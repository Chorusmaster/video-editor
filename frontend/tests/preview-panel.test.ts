import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import PreviewPanel from '@/features/preview/PreviewPanel.vue'
import { useMediaStore } from '@/features/media/stores/media.store'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'

const savedDescriptors = new Map<string, PropertyDescriptor | undefined>()
const mediaTimes = new WeakMap<HTMLMediaElement, number>()
const mediaPaused = new WeakMap<HTMLMediaElement, boolean>()

function media(id: string, type: 'video' | 'audio' | 'image'): MediaFile {
  return {
    id,
    name: `${id}.${type}`,
    type,
    src: `/${id}.${type}`,
    size: 10,
    duration: type === 'image' ? undefined : 2,
  }
}

beforeEach(() => {
  setActivePinia(createPinia())
  savedDescriptors.clear()

  const descriptors: Record<string, PropertyDescriptor> = {
    currentTime: {
      configurable: true,
      get(this: HTMLMediaElement) {
        return mediaTimes.get(this) ?? 0
      },
      set(this: HTMLMediaElement, value: number) {
        mediaTimes.set(this, value)
      },
    },
    paused: {
      configurable: true,
      get(this: HTMLMediaElement) {
        return mediaPaused.get(this) ?? true
      },
    },
    play: {
      configurable: true,
      value: vi.fn(function (this: HTMLMediaElement) {
        mediaPaused.set(this, false)
        return Promise.resolve()
      }),
    },
    pause: {
      configurable: true,
      value: vi.fn(function (this: HTMLMediaElement) {
        mediaPaused.set(this, true)
      }),
    },
  }
  for (const [key, descriptor] of Object.entries(descriptors)) {
    savedDescriptors.set(key, Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, key))
    Object.defineProperty(HTMLMediaElement.prototype, key, descriptor)
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  for (const [key, descriptor] of savedDescriptors) {
    if (descriptor) Object.defineProperty(HTMLMediaElement.prototype, key, descriptor)
    else Reflect.deleteProperty(HTMLMediaElement.prototype, key)
  }
  vi.unstubAllGlobals()
})

function setup(files: MediaFile[]) {
  const editor = useEditorStore()
  editor.createProject()
  useMediaStore().files = files
  return { editor, wrapper: mount(PreviewPanel) }
}

describe('preview panel', () => {
  it('renders active visual media and synchronizes paused video and audio seeks', async () => {
    const video = media('video-1', 'video')
    const audio = media('audio-1', 'audio')
    const { editor, wrapper } = setup([video, audio])
    editor.addMediaClip(video)
    editor.addMediaClip(audio)
    await flushPromises()

    expect(wrapper.find('video').exists()).toBe(true)
    expect(wrapper.find('audio').exists()).toBe(true)

    editor.seekToFrame(15)
    await flushPromises()

    expect((wrapper.get('video').element as HTMLVideoElement).currentTime).toBe(0.5)
    expect((wrapper.get('audio').element as HTMLAudioElement).currentTime).toBe(0.5)
    expect(wrapper.get('footer').text()).toContain('00:00:00:15')
    wrapper.unmount()
  })

  it('advances the playhead and stops at the project end', async () => {
    const video = { ...media('video-1', 'video'), duration: 1 }
    const { editor, wrapper } = setup([video])
    editor.addMediaClip(video)
    const frames: FrameRequestCallback[] = []
    let nextId = 0
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback)
      nextId += 1
      return nextId
    })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())

    await wrapper.get('[aria-label="Play"]').trigger('click')
    frames.shift()?.(1000)
    frames.shift()?.(2000)
    await flushPromises()
    expect(editor.currentFrame).toBe(30)
    expect(editor.playing).toBe(false)
    expect(wrapper.get('[aria-label="Play"]').exists()).toBe(true)
    expect(wrapper.get('footer').text()).toContain('00:00:01:00')
    wrapper.unmount()
  })

  it('renders a still image when the playhead lies inside its clip', async () => {
    const still = media('still-1', 'image')
    const { editor, wrapper } = setup([still])
    editor.addMediaClip(still)
    await flushPromises()

    expect(wrapper.get('img').attributes('src')).toBe(still.src)
    wrapper.unmount()
  })

  it('logs media playback errors without rendering an error message', async () => {
    const video = media('video-1', 'video')
    const { editor, wrapper } = setup([video])
    editor.addMediaClip(video)
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'play')
      .mockRejectedValue(new Error('Decoder refused playback'))
    await flushPromises()

    await wrapper.get('[aria-label="Play"]').trigger('click')
    await flushPromises()

    expect(editor.errorMessage).toContain('Decoder refused playback')
    expect(consoleError).toHaveBeenCalledWith(
      'Unable to play video-1.video: Decoder refused playback',
    )
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(editor.playing).toBe(false)
    wrapper.unmount()
  })
})
