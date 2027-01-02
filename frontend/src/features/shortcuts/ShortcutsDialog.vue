<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RotateCcw, X } from '@lucide/vue'
import BaseDialog from '@/shared/components/BaseDialog.vue'
import { formatKeys, isReserved, keyParts, keysFromEvent } from './shortcut-keys'
import { shortcuts } from './shortcuts.registry'
import { useShortcutsStore } from './shortcuts.store'
import type { ShortcutDefinition, ShortcutId } from './shortcuts.types'

const emit = defineEmits<{ close: [] }>()
const store = useShortcutsStore()

const recordingId = ref<ShortcutId | null>(null)
const conflict = ref<{ keys: string; owner: ShortcutDefinition } | null>(null)
const reservedKeys = ref<string | null>(null)

const notice = ref<HTMLElement[]>([])
watch([conflict, reservedKeys], () => {
  notice.value[0]?.scrollIntoView?.({ block: 'nearest' })
}, { flush: 'post' })

const groups = computed(() => {
  const categories = [...new Set(shortcuts.map((shortcut) => shortcut.category))]
  return categories.map((category) => ({
    category,
    items: shortcuts.filter((shortcut) => shortcut.category === category),
  }))
})
const hasCustom = computed(() => shortcuts.some((shortcut) => store.isCustom(shortcut.id)))

function startRecording(id: ShortcutId) {
  stopRecording()
  recordingId.value = id
  // Capturing keeps the dialog from closing on Esc and buttons from reacting.
  window.addEventListener('keydown', recordKeys, true)
}

function stopRecording() {
  recordingId.value = null
  conflict.value = null
  reservedKeys.value = null
  window.removeEventListener('keydown', recordKeys, true)
}

function recordKeys(event: KeyboardEvent) {
  if (!recordingId.value) return
  // Let the "Replace" question be answered from the keyboard.
  if (conflict.value && (event.key === 'Tab' || event.key === 'Enter')) return
  event.preventDefault()
  event.stopImmediatePropagation()
  if (event.key === 'Escape') {
    stopRecording()
    return
  }
  const keys = keysFromEvent(event)
  if (!keys) return
  conflict.value = null
  reservedKeys.value = null
  if (isReserved(keys)) {
    reservedKeys.value = keys
    return
  }
  const owner = store.findByKeys(keys)
  if (owner && owner.id !== recordingId.value) {
    conflict.value = { keys, owner }
    return
  }
  store.bind(recordingId.value, keys)
  stopRecording()
}

function replaceConflict() {
  if (recordingId.value && conflict.value) store.bind(recordingId.value, conflict.value.keys)
  stopRecording()
}

onBeforeUnmount(stopRecording)
</script>

<template>
  <BaseDialog title="Keyboard shortcuts" width-class="max-w-xl" @close="emit('close')">
    <template #header>
      <div class="flex items-center gap-1">
        <button
          :disabled="!hasCustom"
          class="rounded px-2 py-1 text-xs text-zinc-300 hover:bg-zinc-800 disabled:opacity-40"
          @click="stopRecording(); store.resetAll()"
        >
          Reset all
        </button>
        <button
          aria-label="Close shortcuts"
          title="Close"
          class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          @click="emit('close')"
        >
          <X :size="16" />
        </button>
      </div>
    </template>

    <p class="shrink-0 border-b border-zinc-800 px-4 pb-3 text-xs text-zinc-400">
      Click a shortcut, then press the new keys.
    </p>
    <div class="h-112 min-h-0 overflow-y-auto px-4 pb-4">
      <section v-for="group in groups" :key="group.category" class="mt-4">
        <h3 class="mb-1 text-xs font-semibold text-zinc-400">{{ group.category }}</h3>
        <div
          v-for="shortcut in group.items"
          :key="shortcut.id"
          :data-testid="`shortcut-${shortcut.id}`"
          class="-mx-2 rounded px-2 py-1 hover:bg-zinc-800/50"
        >
          <div class="flex min-h-7 items-center gap-2">
            <span class="flex-1 text-[13px] text-zinc-200">{{ shortcut.label }}</span>
            <button
              v-if="store.isCustom(shortcut.id)"
              :aria-label="`Reset shortcut for ${shortcut.label}`"
              title="Reset to default"
              class="rounded p-1 text-zinc-500 hover:bg-zinc-700 hover:text-zinc-200"
              @click="stopRecording(); store.reset(shortcut.id)"
            >
              <RotateCcw :size="12" />
            </button>
            <button
              :aria-label="`Change shortcut for ${shortcut.label}`"
              class="flex min-w-24 items-center justify-center gap-1 rounded border px-2 py-1 text-xs"
              :class="recordingId === shortcut.id
                ? 'border-emerald-500 bg-emerald-500/10 text-emerald-200'
                : 'border-zinc-700 text-zinc-200 hover:border-zinc-500'"
              @click="startRecording(shortcut.id)"
            >
              <template v-if="recordingId === shortcut.id">Press keys…</template>
              <template v-else-if="store.keysFor(shortcut.id)">
                <kbd
                  v-for="part in keyParts(store.keysFor(shortcut.id)!)"
                  :key="part"
                  class="rounded-sm bg-zinc-800 px-1.5 font-sans text-[11px]"
                >{{ part }}</kbd>
              </template>
              <span v-else class="text-zinc-500">Not set</span>
            </button>
          </div>
          <div
            v-if="recordingId === shortcut.id && conflict"
            ref="notice"
            class="flex items-center justify-end gap-2 pt-1 text-xs text-amber-200"
          >
            {{ formatKeys(conflict.keys) }} is used by “{{ conflict.owner.label }}”.
            <button class="rounded bg-zinc-700 px-2 py-0.5 text-white hover:bg-zinc-600" @click="replaceConflict">
              Replace
            </button>
            <button class="rounded px-2 py-0.5 text-zinc-300 hover:bg-zinc-700" @click="stopRecording">
              Cancel
            </button>
          </div>
          <p
            v-else-if="recordingId === shortcut.id && reservedKeys"
            ref="notice"
            class="pt-1 text-right text-xs text-amber-200"
          >
            {{ formatKeys(reservedKeys) }} is reserved by the browser. Try other keys.
          </p>
        </div>
      </section>
    </div>
  </BaseDialog>
</template>
