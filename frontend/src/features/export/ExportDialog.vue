<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Download, X } from '@lucide/vue'
import BaseDialog from '@/shared/components/BaseDialog.vue'
import { projectEndFrame } from '@/features/preview/preview.controller'
import { useEditorStore } from '@/shared/stores/editor'
import {
  cancelRender,
  getRender,
  renderFileUrl,
  startRender,
  type RenderQuality,
  type RenderStatus,
} from './renders.api'
import { createTextImages } from './text-images'

const POLL_INTERVAL = 500

const emit = defineEmits<{ close: [] }>()
const editorStore = useEditorStore()

const job = ref<RenderStatus | null>(null)
const failure = ref<string | null>(null)
const isStarting = ref(false)
const quality = ref<RenderQuality>('high')
const shortSide = ref<number | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
let closed = false

const project = computed(() => editorStore.project)
const endFrame = computed(() => projectEndFrame(project.value))
const isRunning = computed(() =>
  isStarting.value || job.value?.status === 'queued' || job.value?.status === 'rendering')
const percent = computed(() => Math.floor((job.value?.progress ?? 0) * 100))
const sizes = computed(() => {
  const width = project.value?.width ?? 1920
  const height = project.value?.height ?? 1080
  const own = Math.min(width, height)
  return [
    { value: null, label: `${width} × ${height} (project size)` },
    ...[1440, 1080, 720, 480].filter((side) => side < own).map((side) => ({
      value: side,
      label: `${even(width * side / own)} × ${even(height * side / own)}`,
    })),
  ]
})
const duration = computed(() => {
  const seconds = endFrame.value / (project.value?.frameRate ?? 30)
  return seconds >= 60
    ? `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`
    : `${Math.round(seconds * 10) / 10} s`
})

function even(value: number): number {
  return Math.round(value / 2) * 2
}

async function start() {
  const current = project.value
  if (!current || isRunning.value) return
  isStarting.value = true
  failure.value = null
  job.value = null
  try {
    const own = Math.min(current.width, current.height)
    const started = await startRender({
      project: current,
      textImages: await createTextImages(current),
      quality: quality.value,
      ...(shortSide.value ? { height: even(current.height * shortSide.value / own) } : {}),
    })
    if (closed) void cancelRender(started.id).catch(logError)
    else update(started)
  } catch (error) {
    fail(error)
  } finally {
    isStarting.value = false
  }
}

function update(status: RenderStatus) {
  if (closed) return
  job.value = status
  if (status.status === 'queued' || status.status === 'rendering') {
    timer = setTimeout(poll, POLL_INTERVAL, status.id)
  } else if (status.status === 'done') {
    console.info('Video exported.')
  } else if (status.status === 'failed') {
    fail(new Error(status.error ?? 'The export stopped unexpectedly.'))
  }
}

async function poll(id: string) {
  try {
    const status = await getRender(id)
    if (job.value?.id === id) update(status)
  } catch (error) {
    if (job.value?.id === id) fail(error)
  }
}

function fail(error: unknown) {
  job.value = null
  failure.value = error instanceof Error ? error.message : 'An unexpected error occurred.'
  logError(error)
}

function logError(error: unknown) {
  console.error(`Unable to export the video: ${error instanceof Error ? error.message : error}`)
}

function cancel() {
  clearTimeout(timer)
  if (job.value && isRunning.value) void cancelRender(job.value.id).catch(logError)
  job.value = null
}

onBeforeUnmount(() => {
  closed = true
  cancel()
})
</script>

<template>
  <BaseDialog title="Export video" @close="!isRunning && emit('close')">
    <template #header>
      <button
        v-if="!isRunning"
        aria-label="Close export"
        title="Close"
        class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        @click="emit('close')"
      >
        <X :size="16" />
      </button>
    </template>

    <div class="px-4 pb-4 text-xs">
      <template v-if="isRunning">
        <div class="mb-2 flex justify-between text-zinc-300">
          <span>{{ job?.status === 'rendering' ? 'Exporting…' : 'Preparing…' }}</span>
          <span class="tabular-nums">{{ percent }}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Export progress"
          :aria-valuenow="percent"
          aria-valuemin="0"
          aria-valuemax="100"
          class="h-1.5 overflow-hidden rounded-full bg-zinc-800"
        >
          <div class="h-full bg-emerald-400 transition-[width]" :style="{ width: `${percent}%` }" />
        </div>
        <div class="mt-4 flex justify-end">
          <button
            data-autofocus
            :disabled="isStarting"
            class="rounded px-3 py-1.5 text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
            @click="cancel"
          >
            Cancel export
          </button>
        </div>
      </template>

      <template v-else-if="job?.status === 'done'">
        <video
          :src="renderFileUrl(job.id)"
          controls
          playsinline
          class="max-h-80 w-full rounded bg-black"
        />
        <div class="mt-4 flex justify-end gap-2">
          <button class="rounded px-3 py-1.5 text-zinc-300 hover:bg-zinc-800" @click="job = null">
            Export again
          </button>
          <a
            :href="renderFileUrl(job.id)"
            download
            class="flex items-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-emerald-400"
          >
            <Download :size="14" />
            Download MP4
          </a>
        </div>
      </template>

      <form v-else class="space-y-3" @submit.prevent="start">
        <label class="block space-y-1">
          <span class="text-zinc-400">Resolution</span>
          <select
            v-model="shortSide"
            aria-label="Export resolution"
            class="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-200"
          >
            <option v-for="size in sizes" :key="size.label" :value="size.value">{{ size.label }}</option>
          </select>
        </label>
        <label class="block space-y-1">
          <span class="text-zinc-400">Quality</span>
          <select
            v-model="quality"
            aria-label="Export quality"
            class="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-zinc-200"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low (smallest file)</option>
          </select>
        </label>
        <p class="text-zinc-400">
          {{ endFrame > 0
            ? `MP4, H.264, ${project?.frameRate} fps, ${duration}`
            : 'Add a clip to the timeline to export a video.' }}
        </p>
        <p
          v-if="failure"
          data-testid="export-failure"
          class="max-h-32 overflow-y-auto rounded bg-rose-500/10 p-2 leading-relaxed wrap-anywhere text-rose-200 select-text"
        >
          {{ failure }}
        </p>
        <div class="flex justify-end gap-2 pt-1">
          <button
            type="button"
            class="rounded px-3 py-1.5 text-zinc-300 hover:bg-zinc-800"
            @click="emit('close')"
          >
            Cancel
          </button>
          <button
            type="submit"
            data-autofocus
            :disabled="endFrame === 0"
            class="rounded bg-emerald-500 px-3 py-1.5 font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
          >
            Export
          </button>
        </div>
      </form>
    </div>
  </BaseDialog>
</template>
