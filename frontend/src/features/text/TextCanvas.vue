<script setup lang="ts">
import { ref, watchPostEffect } from 'vue'
import type { TextContent } from '@/shared/types'
import { drawText } from './text-drawing'

const props = defineProps<{ text: TextContent; pixelRatio: number }>()
const canvas = ref<HTMLCanvasElement | null>(null)

// Also runs again when a font that the text uses finishes loading.
watchPostEffect(() => {
  if (canvas.value) drawText(canvas.value, props.text, props.pixelRatio)
})
</script>

<template>
  <canvas ref="canvas" role="img" :aria-label="text.content" />
</template>
