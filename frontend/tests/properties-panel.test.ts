import { applyTextCase } from '@/features/text/text-case'
import { DEFAULT_TEXT } from '@/features/text/text-presets'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { useMediaStore } from '@/features/media/stores/media.store'
import PropertiesPanel from '@/features/properties/PropertiesPanel.vue'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  setActivePinia(createPinia())
})

function setup(type: MediaFile['type']) {
  const editor = useEditorStore()
  editor.createProject()
  const media: MediaFile = {
    id: `asset-${type}`,
    name: `sample.${type}`,
    type,
    src: `/sample.${type}`,
    size: 10,
    duration: type === 'image' ? undefined : 3,
  }
  useMediaStore().files = [media]
  const clip = editor.addMediaClip(media)
  if (!clip) throw new Error('Expected the selected clip to be created.')
  return { editor, clip, wrapper: mount(PropertiesPanel) }
}

describe('properties panel', () => {
  it('prompts for a selection without showing clip controls', () => {
    const wrapper = mount(PropertiesPanel)

    expect(wrapper.get('[data-testid="empty-properties"]').text()).toContain('Select a clip')
    expect(wrapper.find('input').exists()).toBe(false)
  })

  it('edits base transform values and creates an explicit keyframe at the playhead', async () => {
    const { editor, clip, wrapper } = setup('video')
    await wrapper.get('input[aria-label="Position X"]').setValue('42')
    expect(clip.transform?.positionX).toBe(42)

    editor.seekToFrame(10)
    await wrapper.get('button[aria-label="Keyframe Position X"]').trigger('click')
    expect(clip.keyframes?.positionX).toEqual([{ frame: 10, value: 42 }])

    await wrapper.get('input[aria-label="Position X"]').setValue('75')
    expect(clip.keyframes?.positionX).toEqual([{ frame: 10, value: 75 }])
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('shows transform controls for visual clips and volume only for audio clips', async () => {
    const visual = setup('image')
    expect(visual.wrapper.find('input[aria-label="Position X"]').exists()).toBe(true)
    expect(visual.wrapper.find('input[aria-label="Volume"]').exists()).toBe(false)
    visual.wrapper.unmount()

    const audio = setup('audio')
    await flushPromises()
    expect(audio.wrapper.find('input[aria-label="Position X"]').exists()).toBe(false)
    expect(audio.wrapper.find('input[aria-label="Volume"]').exists()).toBe(true)
    await audio.wrapper.get('input[aria-label="Volume"]').setValue('40')
    expect(audio.clip.volume).toBe(0.4)
    audio.wrapper.unmount()
  })

  it('adds a keyframe with the new value when an animated property changes elsewhere', async () => {
    const { editor, clip, wrapper } = setup('image')
    await wrapper.get('button[aria-label="Keyframe Scale (%)"]').trigger('click')
    editor.seekToFrame(30)
    await flushPromises()
    await wrapper.get('input[aria-label="Scale (%)"]').setValue('150')
    expect(clip.keyframes?.scale).toEqual([{ frame: 0, value: 100 }, { frame: 30, value: 150 }])

    await wrapper.get('button[aria-label="Previous Scale (%) keyframe"]').trigger('click')
    expect(editor.currentFrame).toBe(0)
    await wrapper.get('button[aria-label="Keyframe Scale (%)"]').trigger('click')
    expect(clip.keyframes?.scale).toEqual([{ frame: 30, value: 150 }])
    wrapper.unmount()
  })

  it('edits text as a single undo step and offers it only for text clips', async () => {
    const { editor, wrapper } = setup('image')
    expect(wrapper.find('button[aria-label="Text"]').exists()).toBe(false)
    editor.addTextClip({ ...DEFAULT_TEXT, content: 'Title' })
    await flushPromises()
    expect(editor.project?.tracks.map((track) => track.type)).toEqual(['video', 'text'])

    const field = wrapper.get('textarea[aria-label="Text content"]')
    for (const value of ['H', 'He', 'Hey']) await field.setValue(value)
    expect(editor.project?.tracks[1]?.clips[0]?.text?.content).toBe('Hey')
    editor.undo()
    expect(editor.project?.tracks[1]?.clips[0]?.text?.content).toBe('Title')

    await wrapper.get('button[aria-label="Uppercase"]').trigger('click')
    const text = editor.project!.tracks[1]!.clips[0]!.text!
    expect(text.content).toBe('Title')
    expect(applyTextCase(text)).toBe('TITLE')
    wrapper.unmount()
  })

  it('crops from the crop tab', async () => {
    const { clip, wrapper } = setup('image')
    await wrapper.get('button[aria-label="Crop"]').trigger('click')
    await wrapper.get('input[aria-label="Crop left"]').setValue('25')
    expect(clip.crop).toEqual({ left: 25, top: 0, right: 0, bottom: 0 })
    await wrapper.get('input[aria-label="Crop right"]').setValue('90')
    expect(clip.crop?.right).toBe(0)
    await wrapper.get('button[aria-label="Reset crop"]').trigger('click')
    expect(clip.crop).toBeUndefined()
    wrapper.unmount()
  })
})
