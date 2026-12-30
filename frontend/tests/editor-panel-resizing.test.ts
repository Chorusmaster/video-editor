import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { describe, expect, it } from 'vitest'

import Editor from '@/shared/components/Editor.vue'

function mountEditor() {
  const wrapper = mount(Editor, {
    global: {
      stubs: {
        ProjectBar: true,
        MediaPanel: true,
        PreviewPanel: true,
        PropertiesPanel: true,
        TimelinePanel: true,
      },
    },
  })
  Object.defineProperty(wrapper.find('main').element, 'clientWidth', { value: 1200 })
  Object.defineProperty(wrapper.element, 'clientHeight', { value: 900 })
  return wrapper
}

describe('editor panel resizing', () => {
  it('resizes a side panel from pointer movement', async () => {
    const wrapper = mountEditor()
    const separator = wrapper.get('[aria-label="Resize media panel"]')

    await separator.trigger('pointerdown', { button: 0, clientX: 100, clientY: 100 })
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 150 }))
    await nextTick()

    expect(separator.attributes('aria-valuenow')).toBe('400')

    window.dispatchEvent(new MouseEvent('pointerup'))
    wrapper.unmount()
  })

  it('resizes the timeline with keyboard arrows', async () => {
    const wrapper = mountEditor()
    const separator = wrapper.get('[aria-label="Resize timeline panel"]')

    await separator.trigger('keydown', { key: 'ArrowUp' })
    await nextTick()

    expect(separator.attributes('aria-valuenow')).toBe('290')
    wrapper.unmount()
  })

  it('resizes the timeline from pointer movement', async () => {
    const wrapper = mountEditor()
    const separator = wrapper.get('[aria-label="Resize timeline panel"]')

    await separator.trigger('pointerdown', { button: 0, clientX: 100, clientY: 200 })
    window.dispatchEvent(new MouseEvent('pointermove', { clientY: 150 }))
    await nextTick()

    expect(separator.attributes('aria-valuenow')).toBe('330')

    window.dispatchEvent(new MouseEvent('pointerup'))
    wrapper.unmount()
  })
})
