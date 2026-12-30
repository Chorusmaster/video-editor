<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import ProjectBar from '@/features/projects/ProjectBar.vue'
import MediaPanel from '@/features/media/components/MediaPanel.vue'
import PreviewPanel from '@/features/preview/PreviewPanel.vue'
import PropertiesPanel from '@/features/properties/PropertiesPanel.vue'
import TimelinePanel from '@/features/timeline/TimelinePanel.vue'

const editorRoot = ref<HTMLElement | null>(null)
const mainPanels = ref<HTMLElement | null>(null)
const mediaWidth = ref(350)
const propertiesWidth = ref(350)
const timelineHeight = ref(280)

type ResizeTarget = 'media' | 'properties' | 'timeline'

interface ResizeSession {
  target: ResizeTarget
  startPosition: number
  startSize: number
}

let resizeSession: ResizeSession | null = null

function maxSidePanelWidth() {
  return Math.max(180, (mainPanels.value?.clientWidth ?? 0) - 16 - 460)
}

function maxTimelineHeight() {
  return Math.max(180, (editorRoot.value?.clientHeight ?? 0) - 260)
}

function resizePanels(event: PointerEvent) {
  if (!resizeSession) return

  const delta = event.clientX - resizeSession.startPosition

  if (resizeSession.target === 'timeline') {
    timelineHeight.value = Math.max(
      180,
      Math.min(
        maxTimelineHeight(),
        resizeSession.startSize - (event.clientY - resizeSession.startPosition),
      ),
    )
    return
  }

  const maxWidth = maxSidePanelWidth()
  const nextWidth =
    resizeSession.target === 'media'
      ? resizeSession.startSize + delta
      : resizeSession.startSize - delta
  const width = Math.max(180, Math.min(maxWidth, nextWidth))

  if (resizeSession.target === 'media') mediaWidth.value = width
  else propertiesWidth.value = width
}

function startResize(target: ResizeTarget, event: PointerEvent) {
  if (event.button !== 0) return
  event.preventDefault()
  resizeSession = {
    target,
    startPosition: target === 'timeline' ? event.clientY : event.clientX,
    startSize:
      target === 'media'
        ? mediaWidth.value
        : target === 'properties'
          ? propertiesWidth.value
          : timelineHeight.value,
  }
  window.addEventListener('pointermove', resizePanels)
  window.addEventListener('pointerup', stopResize)
  window.addEventListener('pointercancel', stopResize)
}

function stopResize() {
  resizeSession = null
  window.removeEventListener('pointermove', resizePanels)
  window.removeEventListener('pointerup', stopResize)
  window.removeEventListener('pointercancel', stopResize)
}

function resizeWithKeyboard(target: ResizeTarget, event: KeyboardEvent) {
  const vertical = target === 'timeline'
  const decrement = vertical ? 'ArrowUp' : 'ArrowLeft'
  const increment = vertical ? 'ArrowDown' : 'ArrowRight'
  if (event.key !== decrement && event.key !== increment) return
  event.preventDefault()

  const amount = event.shiftKey ? 50 : 10
  const delta = event.key === increment ? amount : -amount
  if (target === 'media') {
    mediaWidth.value = Math.max(180, Math.min(maxSidePanelWidth(), mediaWidth.value + delta))
  } else if (target === 'properties') {
    propertiesWidth.value = Math.max(180, Math.min(maxSidePanelWidth(), propertiesWidth.value - delta))
  } else {
    timelineHeight.value = Math.max(180, Math.min(maxTimelineHeight(), timelineHeight.value - delta))
  }
}

onBeforeUnmount(stopResize)
</script>

<template>
  <div
    ref="editorRoot"
    class="h-screen min-h-0 flex flex-col gap-2 p-2 bg-[#101211] overflow-hidden select-none"
  >
    <ProjectBar />

    <!-- Main panels -->
    <main
      ref="mainPanels"
      class="flex-1 min-h-0 grid"
      :style="{
        gridTemplateColumns: `${mediaWidth}px 8px minmax(280px, 1fr) 8px ${propertiesWidth}px`,
      }"
    >
      <MediaPanel />
      <div
        role="separator"
        aria-label="Resize media panel"
        aria-orientation="vertical"
        aria-valuemin="180"
        :aria-valuenow="mediaWidth"
        :aria-valuemax="maxSidePanelWidth()"
        tabindex="0"
        class="group flex cursor-col-resize touch-none items-center justify-center outline-none"
        @pointerdown="startResize('media', $event)"
        @keydown="resizeWithKeyboard('media', $event)"
      >
        <span class="h-8 w-px rounded bg-zinc-700 group-hover:bg-emerald-500 group-focus-visible:bg-emerald-500" />
      </div>
      <PreviewPanel />
      <div
        role="separator"
        aria-label="Resize properties panel"
        aria-orientation="vertical"
        aria-valuemin="180"
        :aria-valuenow="propertiesWidth"
        :aria-valuemax="maxSidePanelWidth()"
        tabindex="0"
        class="group flex cursor-col-resize touch-none items-center justify-center outline-none"
        @pointerdown="startResize('properties', $event)"
        @keydown="resizeWithKeyboard('properties', $event)"
      >
        <span class="h-8 w-px rounded bg-zinc-700 group-hover:bg-emerald-500 group-focus-visible:bg-emerald-500" />
      </div>
      <PropertiesPanel />
    </main>

    <!-- Bottom panel -->
    <div
      class="flex min-h-0 shrink-0 flex-col"
      :style="{ height: `${timelineHeight + 8}px` }"
    >
      <div
        role="separator"
        aria-label="Resize timeline panel"
        aria-orientation="horizontal"
        aria-valuemin="180"
        :aria-valuenow="timelineHeight"
        :aria-valuemax="maxTimelineHeight()"
        tabindex="0"
        class="group flex h-2 shrink-0 cursor-row-resize touch-none items-center justify-center outline-none"
        @pointerdown="startResize('timeline', $event)"
        @keydown="resizeWithKeyboard('timeline', $event)"
      >
        <span class="h-px w-8 rounded bg-zinc-700 group-hover:bg-emerald-500 group-focus-visible:bg-emerald-500" />
      </div>
      <TimelinePanel />
    </div>
  </div>
</template>