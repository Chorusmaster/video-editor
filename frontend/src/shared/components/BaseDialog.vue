<script lang="ts">
// Dialogs can stack (for example, a confirmation over the project list), and
// only the topmost one reacts to the keyboard.
const openDialogs: symbol[] = []

export function isDialogOpen(): boolean {
  return openDialogs.length > 0
}
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId } from 'vue'

withDefaults(defineProps<{ title: string; widthClass?: string }>(), {
  widthClass: 'max-w-sm',
})
const emit = defineEmits<{ close: [] }>()

const panel = ref<HTMLElement | null>(null)
const titleId = useId()
const dialogKey = Symbol('dialog')
const previousFocus = document.activeElement

function focusableElements(): HTMLElement[] {
  return Array.from(panel.value?.querySelectorAll<HTMLElement>(
    'button:not(:disabled), input:not(:disabled), select:not(:disabled), [tabindex="0"]',
  ) ?? [])
}

function handleKeydown(event: KeyboardEvent) {
  if (openDialogs.at(-1) !== dialogKey) return
  if (event.key === 'Escape') {
    event.preventDefault()
    emit('close')
    return
  }
  if (event.key !== 'Tab') return

  const elements = focusableElements()
  const first = elements[0]
  const last = elements.at(-1)
  const active = document.activeElement
  if (!first || !last) {
    event.preventDefault()
  } else if (!panel.value?.contains(active) || (!event.shiftKey && active === last)) {
    event.preventDefault()
    first.focus()
  } else if (event.shiftKey && (active === first || active === panel.value)) {
    event.preventDefault()
    last.focus()
  }
}

onMounted(() => {
  openDialogs.push(dialogKey)
  window.addEventListener('keydown', handleKeydown)
  const target = panel.value?.querySelector<HTMLElement>('[data-autofocus]') ?? panel.value
  target?.focus()
  if (target instanceof HTMLInputElement) target.select()
})

onBeforeUnmount(() => {
  openDialogs.splice(openDialogs.indexOf(dialogKey), 1)
  window.removeEventListener('keydown', handleKeydown)
  if (previousFocus instanceof HTMLElement) previousFocus.focus()
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      @pointerdown.self="emit('close')"
    >
      <div
        ref="panel"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        class="flex max-h-full w-full flex-col overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 text-zinc-300 shadow-2xl outline-none"
        :class="widthClass"
      >
        <header class="flex shrink-0 items-center justify-between gap-3 px-4 pb-2 pt-4">
          <h2 :id="titleId" class="text-sm font-semibold text-zinc-100">{{ title }}</h2>
          <slot name="header" />
        </header>
        <slot />
      </div>
    </div>
  </Teleport>
</template>
