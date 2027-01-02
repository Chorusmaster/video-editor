<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { peakBetween, waveformFor } from './waveforms'

const BAR_STEP = 3
const BAR_WIDTH = 2

const props = defineProps<{
  mediaId: string
  /** Moment of the source at the clip's left edge, in seconds. */
  sourceStart: number
  pixelsPerSecond: number
  /** Width of the whole clip in pixels. */
  width: number
  /** Part of the clip worth drawing, in pixels from its left edge. */
  from: number
  to: number
  height: number
  volume: number
  color: string
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const levels = computed(() => waveformFor(props.mediaId))
const left = computed(() => Math.max(0, props.from))
const visibleWidth = computed(() => Math.ceil(Math.min(props.width, props.to) - left.value))

function draw() {
  const context = canvas.value?.getContext('2d')
  if (!canvas.value || !context) return
  const ratio = window.devicePixelRatio || 1
  canvas.value.width = Math.round(visibleWidth.value * ratio)
  canvas.value.height = Math.round(props.height * ratio)
  context.scale(ratio, ratio)
  context.fillStyle = props.color
  // Bars belong to moments of the source, so they stay put while trimming.
  const offset = props.sourceStart * props.pixelsPerSecond + left.value
  const last = Math.floor((offset + visibleWidth.value) / BAR_STEP)
  for (let bar = Math.floor(offset / BAR_STEP); bar <= last; bar += 1) {
    const time = bar * BAR_STEP / props.pixelsPerSecond
    const peak = peakBetween(levels.value, time, time + BAR_STEP / props.pixelsPerSecond)
    // Loudness is heard roughly logarithmically; this keeps quiet parts visible.
    const height = Math.max(1, (peak * props.volume) ** 0.6 * props.height)
    context.fillRect(bar * BAR_STEP - offset, props.height - height, BAR_WIDTH, height)
  }
}

onMounted(draw)
watch([levels, () => ({ ...props })], draw, { flush: 'post' })
</script>

<template>
  <canvas
    v-if="levels.length > 0 && visibleWidth > 0"
    ref="canvas"
    data-testid="clip-waveform"
    aria-hidden="true"
    class="pointer-events-none absolute bottom-0"
    :style="{ left: `${left}px`, width: `${visibleWidth}px`, height: `${height}px` }"
  />
</template>
