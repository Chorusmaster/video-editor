import { flushPromises, mount, DOMWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ShortcutsDialog from '@/features/shortcuts/ShortcutsDialog.vue'
import { shortcuts } from '@/features/shortcuts/shortcuts.registry'
import { useShortcutsStore } from '@/features/shortcuts/shortcuts.store'

const page = new DOMWrapper(document.body)

function press(init: KeyboardEventInit, target: EventTarget = window) {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })
  target.dispatchEvent(event)
  return event
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('keyboard shortcuts', () => {
  it('has no two default shortcuts on the same keys', () => {
    const keys = shortcuts.flatMap((shortcut) => shortcut.defaultKeys ?? [])
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('leaves keys alone while the user types, unless the action allows it', () => {
    const store = useShortcutsStore()
    const text = vi.fn()
    const save = vi.fn()
    store.register('add-text', text)
    store.register('save-project', save)
    const input = document.body.appendChild(document.createElement('input'))

    expect(press({ code: 'KeyT' }, input).defaultPrevented).toBe(false)
    press({ code: 'KeyS', ctrlKey: true }, input)
    expect(text).not.toHaveBeenCalled()
    expect(save).toHaveBeenCalledOnce()

    press({ code: 'KeyT' })
    expect(text).toHaveBeenCalledOnce()
    input.remove()
    store.unregister('add-text', text)
    store.unregister('save-project', save)
  })

  it('rebinds through the dialog, asks about conflicts, and remembers the result', async () => {
    const wrapper = mount(ShortcutsDialog)
    const store = useShortcutsStore()
    await page.get('[aria-label="Change shortcut for Split at playhead"]').trigger('click')
    press({ code: 'KeyK', key: 'k' })
    await flushPromises()
    expect(store.keysFor('split')).toBe('Ctrl+KeyB')
    expect(page.get('[data-testid="shortcut-split"]').text()).toContain('Add or remove keyframe')

    await page.findAll('button').find((button) => button.text() === 'Replace')!.trigger('click')
    expect(store.keysFor('split')).toBe('KeyK')
    expect(store.keysFor('toggle-keyframe')).toBeNull()

    setActivePinia(createPinia())
    expect(useShortcutsStore().keysFor('split')).toBe('KeyK')
    useShortcutsStore().resetAll()
    expect(useShortcutsStore().keysFor('toggle-keyframe')).toBe('KeyK')
    wrapper.unmount()
  })

  it('cancels recording with Esc and refuses keys the browser owns', async () => {
    const wrapper = mount(ShortcutsDialog)
    const store = useShortcutsStore()
    await page.get('[aria-label="Change shortcut for Undo"]').trigger('click')
    press({ code: 'KeyW', ctrlKey: true })
    await flushPromises()
    expect(page.get('[data-testid="shortcut-undo"]').text()).toContain('reserved')
    press({ code: 'Escape', key: 'Escape' })
    await flushPromises()
    expect(store.keysFor('undo')).toBe('Ctrl+KeyZ')
    expect(wrapper.emitted('close')).toBeUndefined()
    wrapper.unmount()
  })
})
