<script setup lang="ts">
import { useEditorStore } from '@/shared/stores/editor'

// Separate from the timeline, so following the cursor re-renders only this line.
defineProps<{ pixelsPerFrame: number; offset?: number }>()
const editorStore = useEditorStore()
</script>

<template>
  <div
    v-if="editorStore.skimFrame !== null"
    data-testid="timeline-preview-axis"
    class="pointer-events-none absolute inset-y-0 z-10 w-px bg-amber-300"
    :style="{ left: `${(offset ?? 0) + editorStore.skimFrame * pixelsPerFrame}px` }"
  />
</template>
