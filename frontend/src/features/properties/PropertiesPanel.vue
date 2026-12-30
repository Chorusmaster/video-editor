<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Circle, RotateCcw, Settings2, Volume2 } from '@lucide/vue'
import { useMediaStore } from '@/features/media/stores/media.store'
import {
  evaluateClipTransform,
  DEFAULT_CLIP_TRANSFORM,
} from '@/features/preview/clip-properties'
import { useEditorStore } from '@/shared/stores/editor'
import type { ClipTransformProperty } from '@/shared/types'

const editorStore = useEditorStore()
const mediaStore = useMediaStore()
const activeTab = ref<'transform' | 'audio'>('transform')
const keyframing = ref<Record<ClipTransformProperty, boolean>>({
  positionX: false,
  positionY: false,
  scale: false,
  rotation: false,
  opacity: false,
})
const transformFields: Array<{ property: ClipTransformProperty; label: string }> = [
  { property: 'positionX', label: 'Position X' },
  { property: 'positionY', label: 'Position Y' },
  { property: 'scale', label: 'Scale (%)' },
  { property: 'rotation', label: 'Rotation (°)' },
]

const selectedClip = computed(() =>
  editorStore.selectedElement?.type === 'clip' ? editorStore.selectedElement.element : null,
)
const selectedMedia = computed(() =>
  selectedClip.value
    ? mediaStore.files.find((media) => media.id === selectedClip.value?.mediaId) ?? null
    : null,
)
const selectedMediaType = computed(() => selectedMedia.value?.type ?? null)
const tabs = computed(() => {
  if (!selectedClip.value || !selectedMediaType.value) {
    return [
      { id: 'transform' as const, label: 'Transform', icon: Settings2 },
      { id: 'audio' as const, label: 'Audio', icon: Volume2 },
    ]
  }
  return selectedMediaType.value === 'audio'
    ? [{ id: 'audio' as const, label: 'Audio', icon: Volume2 }]
    : [{ id: 'transform' as const, label: 'Transform', icon: Settings2 }]
})
const evaluatedTransform = computed(() =>
  selectedClip.value
    ? evaluateClipTransform(selectedClip.value, editorStore.currentFrame)
    : { ...DEFAULT_CLIP_TRANSFORM },
)
const baseTransform = computed(() => ({
  ...DEFAULT_CLIP_TRANSFORM,
  ...selectedClip.value?.transform,
}))
const volume = computed(() => Math.round((selectedClip.value?.volume ?? 1) * 100))

watch(
  () => [selectedClip.value?.id, selectedMediaType.value] as const,
  () => {
    keyframing.value = {
      positionX: false,
      positionY: false,
      scale: false,
      rotation: false,
      opacity: false,
    }
    activeTab.value = selectedMediaType.value === 'audio' ? 'audio' : 'transform'
  },
  { immediate: true },
)

function propertyValue(property: ClipTransformProperty): number {
  return keyframing.value[property]
    ? evaluatedTransform.value[property]
    : baseTransform.value[property]
}

function updateTransform(property: ClipTransformProperty, event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !selectedClip.value) return
  const value = Number(input.value)
  if (!Number.isFinite(value)) return
  const updated = editorStore.setClipProperty(
    selectedClip.value.id,
    property,
    value,
    keyframing.value[property],
  )
  if (!updated) input.value = String(propertyValue(property))
}

function toggleKeyframe(property: ClipTransformProperty) {
  if (!selectedClip.value) return
  if (!keyframing.value[property]) {
    const inserted = editorStore.setClipProperty(
      selectedClip.value.id,
      property,
      evaluatedTransform.value[property],
      true,
    )
    if (!inserted) return
  }
  keyframing.value[property] = !keyframing.value[property]
}

function updateVolume(event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !selectedClip.value) return
  editorStore.setClipVolume(selectedClip.value.id, Number(input.value))
}
</script>

<template>
  <aside
    class="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
  >
    <div class="flex h-12 shrink-0 items-center border-b border-zinc-800 px-2">
      <div class="flex items-center gap-1">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          :title="tab.label"
          :aria-label="tab.label"
          :aria-pressed="activeTab === tab.id"
          class="flex h-9 w-9 items-center justify-center rounded-md transition"
          :class="activeTab === tab.id
            ? 'bg-zinc-800 text-white'
            : 'text-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-300'"
          @click="activeTab = tab.id"
        >
          <component :is="tab.icon" :size="17" />
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-y-auto">
      <div
        v-if="!selectedClip || !selectedMedia"
        data-testid="empty-properties"
        class="p-4 text-xs leading-relaxed text-zinc-500"
      >
        Select a clip in the timeline or preview to edit its properties.
      </div>

      <div v-else-if="activeTab === 'transform' && selectedMedia.type !== 'audio'" class="p-3">
        <div class="mb-3 flex items-center justify-between">
          <span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Transform
          </span>
          <button
            aria-label="Reset transform"
            title="Reset transform"
            class="rounded p-1 text-zinc-500 transition hover:bg-zinc-800 hover:text-zinc-200"
            @click="editorStore.resetClipTransform(selectedClip.id)"
          >
            <RotateCcw :size="13" />
          </button>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <label v-for="field in transformFields" :key="field.property" class="space-y-1">
            <span class="text-[11px] text-zinc-500">{{ field.label }}</span>
            <div class="flex items-center gap-1">
              <input
                :aria-label="field.label"
                type="number"
                :min="field.property === 'scale' ? '0.01' : undefined"
                :step="field.property === 'scale' ? '0.1' : '1'"
                :value="propertyValue(field.property)"
                class="scheme-dark w-full min-w-0 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500"
                @change="updateTransform(field.property, $event)"
              />
              <button
                :aria-label="`Keyframe ${field.label}`"
                :aria-pressed="keyframing[field.property]"
                :title="keyframing[field.property] ? 'Stop keyframing' : 'Keyframe at playhead'"
                class="flex size-7 shrink-0 items-center justify-center rounded text-zinc-600 hover:bg-zinc-800 hover:text-emerald-300"
                @click="toggleKeyframe(field.property)"
              >
                <Circle :size="13" :fill="keyframing[field.property] ? 'currentColor' : 'none'" />
              </button>
            </div>
          </label>
        </div>

        <div class="my-6 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Appearance
        </div>

        <label class="block space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] text-zinc-500">Opacity</span>
            <div class="flex items-center gap-1">
              <span class="text-[11px] text-zinc-500">{{ Math.round(propertyValue('opacity')) }}%</span>
              <button
                aria-label="Keyframe Opacity"
                :aria-pressed="keyframing.opacity"
                :title="keyframing.opacity ? 'Stop keyframing' : 'Keyframe at playhead'"
                class="flex size-7 items-center justify-center rounded text-zinc-600 hover:bg-zinc-800 hover:text-emerald-300"
                @click="toggleKeyframe('opacity')"
              >
                <Circle :size="13" :fill="keyframing.opacity ? 'currentColor' : 'none'" />
              </button>
            </div>
          </div>
          <input
            aria-label="Opacity"
            type="range"
            min="0"
            max="100"
            :value="propertyValue('opacity')"
            class="w-full accent-emerald-500"
            @change="updateTransform('opacity', $event)"
          />
        </label>
      </div>

      <div v-else-if="activeTab === 'audio' && selectedMedia.type === 'audio'" class="space-y-4 p-3">
        <label class="block space-y-2">
          <div class="flex justify-between">
            <span class="text-[11px] text-zinc-500">Volume</span>
            <span class="text-[11px] text-zinc-500">{{ volume }}%</span>
          </div>
          <input
            aria-label="Volume"
            type="range"
            min="0"
            max="100"
            :value="volume"
            class="w-full accent-emerald-500"
            @change="updateVolume"
          />
        </label>
      </div>
    </div>
  </aside>
</template>
