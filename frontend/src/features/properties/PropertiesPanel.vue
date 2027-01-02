<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Crop, RotateCcw, Settings2, Type, Volume2 } from '@lucide/vue'
import { useMediaStore } from '@/features/media/stores/media.store'
import {
  evaluateClipTransform,
  DEFAULT_CLIP_TRANSFORM,
} from '@/features/preview/clip-properties'
import { useEditorStore } from '@/shared/stores/editor'
import type { ClipTransformProperty } from '@/shared/types'
import CropPanel from './CropPanel.vue'
import KeyframeControl from './KeyframeControl.vue'
import TextPanel from './TextPanel.vue'

const editorStore = useEditorStore()
const mediaStore = useMediaStore()
type TabId = 'transform' | 'crop' | 'audio' | 'text'
const activeTab = ref<TabId>('transform')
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
// An animated image has no sound, so it is edited like a still one.
const selectedMediaType = computed(() =>
  selectedMedia.value?.loops ? 'image' : selectedMedia.value?.type ?? null,
)
const allTabs = {
  transform: { id: 'transform', label: 'Transform', icon: Settings2 },
  crop: { id: 'crop', label: 'Crop', icon: Crop },
  audio: { id: 'audio', label: 'Audio', icon: Volume2 },
  text: { id: 'text', label: 'Text', icon: Type },
} as const
const tabs = computed(() => {
  const ids: TabId[] = selectedClip.value?.text
    ? ['text', 'transform']
    : selectedMediaType.value === 'audio'
      ? ['audio']
      : selectedMediaType.value === 'video'
        ? ['transform', 'crop', 'audio']
        : selectedMediaType.value === 'image'
          ? ['transform', 'crop']
          : ['transform', 'audio']
  return ids.map((id) => allTabs[id])
})
const evaluatedTransform = computed(() =>
  selectedClip.value
    ? evaluateClipTransform(selectedClip.value, editorStore.currentFrame)
    : { ...DEFAULT_CLIP_TRANSFORM },
)
const volume = computed(() => Math.round((selectedClip.value?.volume ?? 1) * 100))

watch(
  () => [selectedClip.value?.id, selectedMediaType.value] as const,
  () => {
    const clip = selectedClip.value
    const type = selectedMediaType.value
    if (clip?.text) activeTab.value = 'text'
    else if (type === 'audio') activeTab.value = 'audio'
    // Stay put while cropping several clips in a row.
    else if (clip && type && activeTab.value === 'crop') return
    else activeTab.value = 'transform'
  },
  { immediate: true },
)

function propertyValue(property: ClipTransformProperty): number {
  return Math.round(evaluatedTransform.value[property] * 100) / 100
}

function updateTransform(property: ClipTransformProperty, event: Event) {
  const input = event.target
  if (!(input instanceof HTMLInputElement) || !selectedClip.value) return
  const value = Number(input.value)
  if (!Number.isFinite(value)) return
  // On an animated property this adds or updates the keyframe at the playhead.
  const updated = editorStore.setClipProperty(selectedClip.value.id, property, value)
  if (!updated) input.value = String(propertyValue(property))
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
      <TextPanel
        v-if="activeTab === 'text' && selectedClip?.text"
        :clip-id="selectedClip.id"
        :text="selectedClip.text"
      />
      <div
        v-else-if="!selectedClip || (!selectedMedia && !selectedClip.text)"
        data-testid="empty-properties"
        class="p-4 text-xs leading-relaxed text-zinc-500"
      >
        Select a clip in the timeline or preview to edit its properties.
      </div>

      <div v-else-if="activeTab === 'transform' && selectedMediaType !== 'audio'" class="p-3">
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
          <div v-for="field in transformFields" :key="field.property" class="space-y-1">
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
              <KeyframeControl :clip="selectedClip" :property="field.property" :label="field.label" />
            </div>
          </div>
        </div>

        <div class="my-6 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          Appearance
        </div>

        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <span class="text-[11px] text-zinc-500">Opacity</span>
            <div class="flex items-center gap-1">
              <span class="text-[11px] text-zinc-500">{{ Math.round(propertyValue('opacity')) }}%</span>
              <KeyframeControl :clip="selectedClip" property="opacity" label="Opacity" />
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
        </div>
      </div>

      <CropPanel
        v-else-if="activeTab === 'crop' && selectedMedia && selectedMedia.type !== 'audio'"
        :clip="selectedClip"
        :media="selectedMedia"
      />

      <div v-else-if="activeTab === 'audio' && (selectedMediaType === 'audio' || selectedMediaType === 'video')" class="space-y-4 p-3">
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
