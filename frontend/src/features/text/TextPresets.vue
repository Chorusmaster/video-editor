<script setup lang="ts">
import { useEditorStore } from '@/shared/stores/editor'
import {
  beginTimelineDrag,
  clearTimelineDrag,
  hideNativeDragImage,
} from '@/features/timeline/timeline-drag'
import { textPresets, type TextPreset } from './text-presets'

const editorStore = useEditorStore()

function startDrag(event: DragEvent, preset: TextPreset) {
  if (!event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'copy'
  event.dataTransfer.setData('application/x-video-editor-text', preset.id)
  beginTimelineDrag({ kind: 'text', text: preset.text })
  hideNativeDragImage(event.dataTransfer)
}
</script>

<template>
  <div class="grid min-h-0 flex-1 auto-rows-min grid-cols-2 gap-2 overflow-y-auto p-3">
    <!-- The panel clears the selection on click; adding text selects the new clip. -->
    <button
      v-for="preset in textPresets"
      :key="preset.id"
      draggable="true"
      title="Add at the playhead, or drag to the timeline"
      :aria-label="`Add ${preset.label}`"
      class="flex h-20 items-center justify-center overflow-hidden rounded-md border border-zinc-800 bg-zinc-950 px-2 hover:border-zinc-600"
      @click.stop="editorStore.addTextClip(preset.text)"
      @dragstart="startDrag($event, preset)"
      @dragend="clearTimelineDrag"
    >
      <span
        class="truncate"
        :style="{
          fontFamily: preset.text.fontFamily,
          fontWeight: preset.text.bold ? 700 : 400,
          fontSize: `${Math.max(13, preset.text.fontSize / 7)}px`,
          color: preset.text.color,
          background: preset.text.backgroundColor ? '#3f3f46' : undefined,
          padding: preset.text.backgroundColor ? '2px 6px' : undefined,
          WebkitTextStroke: preset.text.strokeWidth ? '1px #71717a' : undefined,
        }"
      >{{ preset.label }}</span>
    </button>
  </div>
</template>
