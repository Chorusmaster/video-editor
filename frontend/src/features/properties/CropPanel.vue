<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { RotateCcw } from '@lucide/vue'
import { useEditorStore } from '@/shared/stores/editor'
import type { Clip, ClipCrop, MediaFile } from '@/shared/types'
import { repeatedTime } from '@/features/preview/preview.controller'
import { cropToRatio, dragCrop, NO_CROP, type CropHandle } from './crop-geometry'

const props = defineProps<{ clip: Clip; media: MediaFile }>()
const editorStore = useEditorStore()

const presets = [
  { id: 'free', label: 'Free', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '4:5', label: '4:5', ratio: 4 / 5 },
] as const
const sides = [
  { side: 'left', label: 'Left' },
  { side: 'right', label: 'Right' },
  { side: 'top', label: 'Top' },
  { side: 'bottom', label: 'Bottom' },
] as const

const stage = ref<HTMLElement | null>(null)
const video = ref<HTMLVideoElement | null>(null)
const loadedSize = ref<{ width: number; height: number } | null>(null)
const presetId = ref<string>('free')
// Shown while dragging; the clip changes once, when the drag ends.
const draft = ref<ClipCrop | null>(null)

const size = computed(() => loadedSize.value
  ?? { width: props.media.width ?? 16, height: props.media.height ?? 9 })
const crop = computed<ClipCrop>(() => draft.value ?? props.clip.crop ?? { ...NO_CROP })
/** The chosen ratio expressed in percent of the picture's own sides. */
const ratio = computed(() => {
  const chosen = presets.find((preset) => preset.id === presetId.value)?.ratio ?? null
  return chosen === null ? null : chosen * size.value.height / size.value.width
})
const handles = computed<CropHandle[]>(() => ratio.value === null
  ? ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
  : ['nw', 'ne', 'se', 'sw'])
const sourceTime = computed(() => {
  const { startFrame, endFrame, sourceOffsetFrame } = props.clip
  const frame = Math.max(0, Math.min(endFrame - startFrame - 1, editorStore.currentFrame - startFrame))
  const time = (sourceOffsetFrame + frame) / (editorStore.project?.frameRate ?? 30)
  return repeatedTime(time, props.media)
})
const outputSize = computed(() => {
  const width = size.value.width * (100 - crop.value.left - crop.value.right) / 100
  const height = size.value.height * (100 - crop.value.top - crop.value.bottom) / 100
  return `${Math.round(width)} × ${Math.round(height)} px`
})

watch(() => props.clip.id, () => {
  stopDrag()
  presetId.value = 'free'
  loadedSize.value = null
})
watch(sourceTime, syncVideo)

function syncVideo() {
  if (video.value) video.value.currentTime = sourceTime.value
}

function rememberVideoSize() {
  if (video.value?.videoWidth) {
    loadedSize.value = { width: video.value.videoWidth, height: video.value.videoHeight }
  }
  syncVideo()
}

function rememberImageSize(event: Event) {
  const image = event.target as HTMLImageElement
  if (image.naturalWidth) {
    loadedSize.value = { width: image.naturalWidth, height: image.naturalHeight }
  }
}

function choosePreset(id: string) {
  presetId.value = id
  if (ratio.value !== null) editorStore.setClipCrop(props.clip.id, cropToRatio(ratio.value))
}

function updateSide(side: keyof ClipCrop, event: Event) {
  const input = event.target as HTMLInputElement
  const value = Number(input.value)
  if (input.value !== '' && Number.isFinite(value)) {
    presetId.value = 'free'
    editorStore.setClipCrop(props.clip.id, { ...crop.value, [side]: value })
  }
  input.value = formatSide(props.clip.crop?.[side] ?? 0)
}

function formatSide(value: number): string {
  return String(Math.round(value * 10) / 10)
}

function reset() {
  presetId.value = 'free'
  editorStore.setClipCrop(props.clip.id, null)
}

let drag: { handle: CropHandle; x: number; y: number; start: ClipCrop } | null = null

function startDrag(event: PointerEvent, handle: CropHandle) {
  if (event.button !== 0) return
  event.preventDefault()
  drag = { handle, x: event.clientX, y: event.clientY, start: { ...crop.value } }
  window.addEventListener('pointermove', moveDrag)
  window.addEventListener('pointerup', finishDrag)
  window.addEventListener('pointercancel', stopDrag)
}

function moveDrag(event: PointerEvent) {
  const bounds = stage.value?.getBoundingClientRect()
  if (!drag || !bounds?.width || !bounds.height) return
  draft.value = dragCrop(
    drag.start,
    drag.handle,
    (event.clientX - drag.x) / bounds.width * 100,
    (event.clientY - drag.y) / bounds.height * 100,
    ratio.value,
  )
}

function finishDrag() {
  if (draft.value) editorStore.setClipCrop(props.clip.id, draft.value)
  stopDrag()
}

function stopDrag() {
  drag = null
  draft.value = null
  window.removeEventListener('pointermove', moveDrag)
  window.removeEventListener('pointerup', finishDrag)
  window.removeEventListener('pointercancel', stopDrag)
}

function handleStyle(handle: CropHandle) {
  return {
    left: handle.includes('w') ? '0%' : handle.includes('e') ? '100%' : '50%',
    top: handle.includes('n') ? '0%' : handle.includes('s') ? '100%' : '50%',
    cursor: `${handle}-resize`,
  }
}

onBeforeUnmount(stopDrag)
</script>

<template>
  <div class="p-3">
    <div class="mb-3 flex items-center justify-between">
      <span class="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Crop</span>
      <button
        aria-label="Reset crop"
        title="Reset crop"
        :disabled="!clip.crop"
        class="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
        @click="reset"
      >
        <RotateCcw :size="13" />
      </button>
    </div>

    <div class="mb-3 flex flex-wrap gap-1">
      <button
        v-for="preset in presets"
        :key="preset.id"
        :aria-pressed="presetId === preset.id"
        class="rounded px-2 py-1 text-[11px]"
        :class="presetId === preset.id ? 'bg-zinc-700 text-white' : 'text-zinc-400 hover:bg-zinc-800'"
        @click="choosePreset(preset.id)"
      >
        {{ preset.label }}
      </button>
    </div>

    <div class="flex justify-center rounded bg-zinc-950 p-3">
      <div
        ref="stage"
        data-testid="crop-stage"
        class="relative touch-none"
        :style="{
          aspectRatio: `${size.width} / ${size.height}`,
          width: `min(100%, ${260 * size.width / size.height}px)`,
        }"
      >
        <img
          v-if="media.type === 'image'"
          :src="media.src"
          alt=""
          draggable="false"
          class="absolute inset-0 size-full"
          @load="rememberImageSize"
        />
        <video
          v-else
          ref="video"
          :src="media.src"
          muted
          playsinline
          preload="auto"
          aria-hidden="true"
          class="absolute inset-0 size-full"
          @loadedmetadata="rememberVideoSize"
        />
        <div class="pointer-events-none absolute inset-0 overflow-hidden">
          <div
            class="absolute shadow-[0_0_0_9999px_rgb(0_0_0/0.65)]"
            :style="{
              left: `${crop.left}%`, right: `${crop.right}%`,
              top: `${crop.top}%`, bottom: `${crop.bottom}%`,
            }"
          />
        </div>
        <div
          data-testid="crop-frame"
          class="absolute cursor-move border border-white"
          :style="{
            left: `${crop.left}%`, right: `${crop.right}%`,
            top: `${crop.top}%`, bottom: `${crop.bottom}%`,
          }"
          @pointerdown="startDrag($event, 'move')"
        >
          <span
            v-for="handle in handles"
            :key="handle"
            :data-testid="`crop-handle-${handle}`"
            class="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-sm border border-zinc-950 bg-white before:absolute before:-inset-1.5"
            :style="handleStyle(handle)"
            @pointerdown.stop="startDrag($event, handle)"
          />
        </div>
      </div>
    </div>
    <p class="mt-2 text-center text-[11px] tabular-nums text-zinc-400">{{ outputSize }}</p>

    <div class="mt-4 grid grid-cols-2 gap-3">
      <label v-for="{ side, label } in sides" :key="side" class="space-y-1">
        <span class="text-[11px] text-zinc-400">{{ label }} (%)</span>
        <input
          :aria-label="`Crop ${side}`"
          type="number"
          min="0"
          max="99"
          step="1"
          :value="formatSide(crop[side])"
          class="scheme-dark w-full min-w-0 rounded border border-zinc-800 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 outline-none focus:border-emerald-500"
          @change="updateSide(side, $event)"
        />
      </label>
    </div>
  </div>
</template>
