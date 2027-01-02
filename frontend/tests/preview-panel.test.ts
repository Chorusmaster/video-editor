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

function pointerEvent(type: string, clientX: number, clientY: number) {
  const event = new Event(type, { bubbles: true })
  Object.defineProperties(event, {
    clientX: { value: clientX },
    clientY: { value: clientY },
    button: { value: 0 },
  })
  return event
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
    expect(wrapper.find('[aria-label="Play"]').exists()).toBe(true)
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

  it('changes project frame presets and accepts valid custom dimensions', async () => {
    const { editor, wrapper } = setup([])
    const preset = wrapper.get('select[aria-label="Project frame ratio"]')
    await preset.setValue('9:16')
    expect(editor.project).toMatchObject({ width: 1080, height: 1920 })

    await preset.setValue('custom')
    await wrapper.get('input[aria-label="Custom frame width"]').setValue('1200')
    await wrapper.get('input[aria-label="Custom frame height"]').setValue('1600')
    expect(editor.project).toMatchObject({ width: 1200, height: 1600 })
    expect(wrapper.get('[data-testid="project-frame"]').attributes('style'))
      .toContain('width: 1200px')
    expect(wrapper.get('[data-testid="project-frame"]').attributes('style'))
      .toContain('height: 1600px')
    wrapper.unmount()
  })

  it('keeps the empty preview black and fits the project ratio inside the available panel', async () => {
    const { editor, wrapper } = setup([])
    const frame = wrapper.get('[data-testid="project-frame"]')
    expect(frame.classes()).toContain('bg-black')
    expect(wrapper.text()).not.toContain('No visual clip')
    expect(wrapper.text()).not.toContain('Create or open a project to preview')

    const viewport = wrapper.get('[data-testid="preview-frame-viewport"]').element
    Object.defineProperty(viewport, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        width: 1000,
        height: 600,
        left: 0,
        top: 0,
        right: 1000,
        bottom: 600,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }),
    })
    window.dispatchEvent(new Event('resize'))
    await flushPromises()
    expect(frame.attributes('style')).toContain('width: 1000px')
    expect(frame.attributes('style')).toContain('height: 562.5px')

    editor.setProjectDimensions(1080, 1920)
    await flushPromises()
    expect(frame.attributes('style')).toContain('width: 337.5px')
    expect(frame.attributes('style')).toContain('height: 600px')
    wrapper.unmount()
  })

  it('renders evaluated transform and opacity on visual media layers', async () => {
    const image = { ...media('still-1', 'image'), width: 640, height: 480 }
    const { editor, wrapper } = setup([image])
    const clip = editor.addMediaClip(image)
    expect(clip).not.toBeNull()
    editor.setClipProperty(clip!.id, 'positionX', 10)
    editor.setClipProperty(clip!.id, 'positionY', 5)
    editor.setClipProperty(clip!.id, 'scale', 150)
    editor.setClipProperty(clip!.id, 'rotation', 15)
    editor.setClipProperty(clip!.id, 'opacity', 80)
    await flushPromises()

    const layer = wrapper.get(`[data-testid="visual-layer-${clip!.id}"]`)
    expect(layer.attributes('style')).toContain('translate(10px, 5px) rotate(15deg) scale(1.5)')
    expect(layer.attributes('style')).toContain('opacity: 0.8')
    expect(wrapper.find('[data-testid="selected-clip-outline"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('keeps resize and rotation handles fixed-size as the clip is scaled', async () => {
    const image = { ...media('still-1', 'image'), width: 640, height: 480 }
    const { editor, wrapper } = setup([image])
    const clip = editor.addMediaClip(image)
    expect(clip).not.toBeNull()
    await flushPromises()

    const scaleHandle = wrapper.get('button[aria-label="Scale clip from se corner"]')
    const rotationHandle = wrapper.get('button[aria-label="Rotate selected clip"]')
    const initialPosition = scaleHandle.attributes('style')
    expect(scaleHandle.classes()).toContain('size-3')
    expect(rotationHandle.classes()).toContain('size-3')

    editor.setClipProperty(clip!.id, 'scale', 200)
    await flushPromises()
    expect(scaleHandle.attributes('style')).not.toBe(initialPosition)
    expect(scaleHandle.attributes('style')).toContain('translate(-50%, -50%)')
    expect(scaleHandle.classes()).toContain('size-3')
    expect(rotationHandle.classes()).toContain('size-3')
    wrapper.unmount()
  })

  it('interpolates visible layers in track order and clips them at the project frame', async () => {
    const lower = { ...media('lower', 'image'), width: 640, height: 480 }
    const upper = { ...media('upper', 'image'), width: 640, height: 480 }
    const { editor, wrapper } = setup([lower, upper])
    const lowerClip = editor.addMediaClip(lower)
    const upperClip = editor.addMediaClipToNewTrack(upper, 0)
    expect(lowerClip).not.toBeNull()
    expect(upperClip).not.toBeNull()
    lowerClip!.keyframes = {
      positionX: [{ frame: 0, value: 0 }, { frame: 30, value: 300 }],
      positionY: [],
      scale: [],
      rotation: [],
      opacity: [{ frame: 0, value: 100 }, { frame: 30, value: 0 }],
    }
    upperClip!.transform = {
      positionX: 20,
      positionY: 0,
      scale: 100,
      rotation: 0,
      opacity: 100,
    }
    editor.seekToFrame(15)
    await flushPromises()

    const lowerLayer = wrapper.get(`[data-testid="visual-layer-${lowerClip!.id}"]`)
    const upperLayer = wrapper.get(`[data-testid="visual-layer-${upperClip!.id}"]`)
    expect(lowerLayer.attributes('style')).toContain('translate(150px)')
    expect(lowerLayer.attributes('style')).toContain('opacity: 0.5')
    expect(upperLayer.attributes('style')).toContain('z-index: 2')
    expect(upperLayer.attributes('style')).toContain('translate(20px)')
    expect(wrapper.get('[data-testid="project-frame"]').classes()).toContain('overflow-hidden')
    editor.selectClip(lowerClip!.id)
    upperLayer.element.dispatchEvent(pointerEvent('pointerdown', 960, 540))
    window.dispatchEvent(pointerEvent('pointerup', 960, 540))
    expect(editor.selectedElement).toMatchObject({ type: 'clip', element: { id: upperClip!.id } })

    editor.setClipProperty(upperClip!.id, 'positionX', 2000)
    await flushPromises()
    expect(wrapper.get(`[data-testid="visual-layer-${upperClip!.id}"]`).attributes('style'))
      .toContain('translate(2000px)')
    const upperTrackId = editor.project?.tracks[1]?.id
    expect(upperTrackId).toBeDefined()
    editor.setTrackVisible(upperTrackId!, false)
    await flushPromises()
    expect(wrapper.find(`[data-testid="visual-layer-${upperClip!.id}"]`).exists()).toBe(false)
    wrapper.unmount()
  })

  it('pauses playback and commits one undoable move, scale, and rotation per gesture', async () => {
    const image = { ...media('still-1', 'image'), width: 640, height: 480 }
    const { editor, wrapper } = setup([image])
    let clip = editor.addMediaClip(image)
    expect(clip).not.toBeNull()
    vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1))
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    editor.playing = true

    await flushPromises()
    const layer = wrapper.get(`[data-testid="visual-layer-${clip!.id}"]`)
    layer.element.dispatchEvent(pointerEvent('pointerdown', 960, 540))
    expect(editor.playing).toBe(false)
    window.dispatchEvent(pointerEvent('pointermove', 1060, 590))
    window.dispatchEvent(pointerEvent('pointerup', 1060, 590))
    await flushPromises()
    expect(clip?.transform).toMatchObject({ positionX: 100, positionY: 50 })
    expect(editor.undo()).toBe(true)
    expect(editor.project?.tracks[0]?.clips[0]?.transform)
      .toMatchObject({ positionX: 0, positionY: 0 })
    clip = editor.project?.tracks[0]?.clips[0] ?? null
    await flushPromises()

    const scaleHandle = wrapper.get('button[aria-label="Scale clip from se corner"]')
    scaleHandle.element.dispatchEvent(pointerEvent('pointerdown', 1680, 1080))
    window.dispatchEvent(pointerEvent('pointermove', 1800, 1080))
    window.dispatchEvent(pointerEvent('pointerup', 1800, 1080))
    await flushPromises()
    expect(clip?.transform?.scale).toBeGreaterThan(100)
    expect(editor.undo()).toBe(true)
    expect(editor.project?.tracks[0]?.clips[0]?.transform?.scale).toBe(100)
    clip = editor.project?.tracks[0]?.clips[0] ?? null
    await flushPromises()

    const rotateHandle = wrapper.get('button[aria-label="Rotate selected clip"]')
    rotateHandle.element.dispatchEvent(pointerEvent('pointerdown', 960, 0))
    window.dispatchEvent(pointerEvent('pointermove', 1920, 540))
    window.dispatchEvent(pointerEvent('pointerup', 1920, 540))
    await flushPromises()
    expect(clip?.transform?.rotation).toBeCloseTo(90)

    wrapper.get('[data-testid="project-frame"]').element
      .dispatchEvent(pointerEvent('pointerdown', 10, 10))
    expect(editor.selectedElement).toBeNull()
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

  it('does not re-render endlessly once a video reports its dimensions', async () => {
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(1280)
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(720)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const video = media('video-1', 'video')
    const { editor, wrapper } = setup([video])
    editor.addMediaClip(video)
    await flushPromises()
    editor.seekToFrame(15)
    await flushPromises()

    expect(warn).not.toHaveBeenCalled()
    expect(wrapper.get('footer').text()).toContain('00:00:00:15')
    wrapper.unmount()
  })

  it('snaps a dragged clip to the frame edge and rotation to round angles with Ctrl', async () => {
    const image = { ...media('still-1', 'image'), width: 1920, height: 1080 }
    const { editor, wrapper } = setup([image])
    const clip = editor.addMediaClip(image)!
    editor.setClipProperty(clip.id, 'scale', 50)
    await flushPromises()

    const layer = wrapper.get(`[data-testid="visual-layer-${clip.id}"]`).element
    layer.dispatchEvent(pointerEvent('pointerdown', 960, 540))
    window.dispatchEvent(pointerEvent('pointermove', 960 - 475, 600))
    await flushPromises()
    expect(wrapper.find('[data-testid="snap-guide-x"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="snap-guide-y"]').exists()).toBe(false)
    window.dispatchEvent(pointerEvent('pointerup', 960 - 475, 600))
    await flushPromises()
    expect(clip.transform).toMatchObject({ positionX: -480, positionY: 60 })
    expect(wrapper.find('[data-testid="snap-guide-x"]').exists()).toBe(false)

    editor.setClipProperty(clip.id, 'positionX', 0)
    editor.setClipProperty(clip.id, 'positionY', 0)
    await flushPromises()
    wrapper.get('[aria-label="Rotate selected clip"]').element
      .dispatchEvent(pointerEvent('pointerdown', 960, 200))
    const move = pointerEvent('pointermove', 1300, 560)
    Object.defineProperty(move, 'ctrlKey', { value: true })
    window.dispatchEvent(move)
    window.dispatchEvent(pointerEvent('pointerup', 1300, 560))
    expect(clip.transform?.rotation).toBe(90)
    wrapper.unmount()
  })

  it('renders text and applies a crop to the picture', async () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    const image = { ...media('still-1', 'image'), width: 1000, height: 1000 }
    const { editor, wrapper } = setup([image])
    const clip = editor.addMediaClip(image)!
    editor.setClipCrop(clip.id, { left: 50, top: 0, right: 0, bottom: 0 })
    editor.addTextClip({
      content: 'Hello', fontFamily: 'Arial', fontSize: 50, bold: false, italic: false,
      align: 'center', color: '#ffffff', strokeColor: '#000000', strokeWidth: 0,
    })
    await flushPromises()

    expect(wrapper.get(`[data-testid="visual-layer-${clip.id}"]`).attributes('style'))
      .toContain('width: 540px; height: 1080px')
    expect(wrapper.get('img').attributes('style')).toContain('left: -100%; top: 0%; width: 200%')
    expect(wrapper.find('canvas[aria-label="Hello"]').exists()).toBe(true)
    wrapper.unmount()
  })
})
