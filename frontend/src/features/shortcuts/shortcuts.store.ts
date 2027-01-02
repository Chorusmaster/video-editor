import { defineStore } from 'pinia'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { isDialogOpen } from '@/shared/components/BaseDialog.vue'
import { shortcuts } from './shortcuts.registry'
import { formatKeys, keysFromEvent } from './shortcut-keys'
import type { ShortcutId } from './shortcuts.types'

type Bindings = Partial<Record<ShortcutId, string | null>>

const STORAGE_KEY = 'video-editor.shortcuts'

export const useShortcutsStore = defineStore('shortcuts', () => {
  // Only the differences from the defaults are kept, so new defaults reach
  // people who customised something else.
  const customBindings = ref<Bindings>(readBindings())
  const actions = new Map<ShortcutId, () => void>()

  function keysFor(id: ShortcutId): string | null {
    const custom = customBindings.value[id]
    return custom !== undefined
      ? custom
      : shortcuts.find((shortcut) => shortcut.id === id)?.defaultKeys ?? null
  }

  function isCustom(id: ShortcutId): boolean {
    return customBindings.value[id] !== undefined
  }

  function findByKeys(keys: string) {
    return shortcuts.find((shortcut) => keysFor(shortcut.id) === keys)
  }

  /** Assigns keys, taking them away from whichever action used them before. */
  function bind(id: ShortcutId, keys: string | null) {
    const next = { ...customBindings.value }
    const previous = keys === null ? undefined : findByKeys(keys)
    if (previous && previous.id !== id) setBinding(next, previous.id, null)
    setBinding(next, id, keys)
    store(next)
  }

  function reset(id: ShortcutId) {
    bind(id, shortcuts.find((shortcut) => shortcut.id === id)?.defaultKeys ?? null)
  }

  function resetAll() {
    store({})
  }

  function store(next: Bindings) {
    customBindings.value = next
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch (error) {
      console.error('Unable to remember the keyboard shortcuts.', error)
    }
  }

  /** Text for a tooltip: the label followed by the current keys, if any. */
  function hint(label: string, id: ShortcutId): string {
    const keys = keysFor(id)
    return keys ? `${label} (${formatKeys(keys)})` : label
  }

  function register(id: ShortcutId, action: () => void) {
    if (actions.size === 0) window.addEventListener('keydown', handleKeydown)
    actions.set(id, action)
  }

  function unregister(id: ShortcutId, action: () => void) {
    if (actions.get(id) !== action) return
    actions.delete(id)
    if (actions.size === 0) window.removeEventListener('keydown', handleKeydown)
  }

  function handleKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented) return
    const keys = keysFromEvent(event)
    const shortcut = keys ? findByKeys(keys) : undefined
    const action = shortcut && actions.get(shortcut.id)
    if (!action) return
    if (!shortcut.allowInInput && usesKeyItself(event.target, event.code)) return

    event.preventDefault()
    if (isDialogOpen()) return
    // Space would otherwise also press whichever button was clicked last.
    if (event.code === 'Space' && event.target instanceof HTMLButtonElement) event.target.blur()
    if (event.repeat && !REPEATABLE.has(shortcut.id)) return
    action()
  }

  return { keysFor, isCustom, findByKeys, bind, reset, resetAll, hint, register, unregister }
})

const REPEATABLE = new Set<ShortcutId>([
  'previous-frame', 'next-frame', 'back-second', 'forward-second',
  'undo', 'redo', 'zoom-in', 'zoom-out',
])

/** Connects actions to their shortcuts for as long as the component is mounted. */
export function useShortcutActions(actions: Partial<Record<ShortcutId, () => unknown>>) {
  const store = useShortcutsStore()
  const registered = Object.entries(actions).map(([id, action]) =>
    [id as ShortcutId, () => { void action() }] as const)
  onMounted(() => registered.forEach(([id, action]) => store.register(id, action)))
  onBeforeUnmount(() => registered.forEach(([id, action]) => store.unregister(id, action)))
}

function setBinding(bindings: Bindings, id: ShortcutId, keys: string | null) {
  const fallback = shortcuts.find((shortcut) => shortcut.id === id)?.defaultKeys ?? null
  if (keys === fallback) delete bindings[id]
  else bindings[id] = keys
}

function usesKeyItself(target: EventTarget | null, code: string): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target.matches('textarea, select')) return true
  const movesWithArrows = target.matches('input[type="range"], [role="separator"]')
  if (movesWithArrows) return code.startsWith('Arrow') || code === 'Home' || code === 'End'
  return target instanceof HTMLInputElement && !['checkbox', 'color', 'button'].includes(target.type)
}

function readBindings(): Bindings {
  const known = new Set<string>(shortcuts.map((shortcut) => shortcut.id))
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(Object.entries(stored).filter(([id, keys]) =>
      known.has(id) && (keys === null || typeof keys === 'string')))
  } catch {
    return {}
  }
}
