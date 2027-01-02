<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight, Diamond } from '@lucide/vue'
import { evaluateClipProperty } from '@/features/preview/clip-properties'
import { useEditorStore } from '@/shared/stores/editor'
import type { Clip, ClipTransformProperty } from '@/shared/types'

const props = defineProps<{ clip: Clip; property: ClipTransformProperty; label: string }>()
const editorStore = useEditorStore()

const keyframes = computed(() => props.clip.keyframes?.[props.property] ?? [])
const frame = computed(() => editorStore.currentFrame - props.clip.startFrame)
const isInsideClip = computed(() =>
  frame.value >= 0 && editorStore.currentFrame < props.clip.endFrame,
)
const isOnKeyframe = computed(() => keyframes.value.some((item) => item.frame === frame.value))
const previous = computed(() => keyframes.value.filter((item) => item.frame < frame.value).at(-1))
const next = computed(() => keyframes.value.find((item) => item.frame > frame.value))

function toggle() {
  if (isOnKeyframe.value) {
    editorStore.removeKeyframe(props.clip.id, props.property, frame.value)
    return
  }
  const value = evaluateClipProperty(props.clip, props.property, frame.value)
  editorStore.setClipProperty(props.clip.id, props.property, value, true)
}

function seek(target: number | undefined) {
  if (target !== undefined) editorStore.seekToFrame(props.clip.startFrame + target)
}
</script>

<template>
  <span class="flex shrink-0 items-center">
    <button
      v-if="keyframes.length > 0"
      type="button"
      :aria-label="`Previous ${label} keyframe`"
      title="Previous keyframe"
      :disabled="!previous"
      class="rounded py-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
      @click="seek(previous?.frame)"
    >
      <ChevronLeft :size="13" />
    </button>
    <button
      type="button"
      :aria-label="`Keyframe ${label}`"
      :aria-pressed="isOnKeyframe"
      :disabled="!isInsideClip"
      :title="!isInsideClip
        ? 'Move the playhead onto the clip to add a keyframe'
        : isOnKeyframe ? 'Remove keyframe' : 'Add keyframe'"
      class="flex size-6 items-center justify-center rounded hover:bg-zinc-800 disabled:opacity-30"
      :class="isOnKeyframe
        ? 'text-sky-400'
        : keyframes.length > 0 ? 'text-sky-400/70 hover:text-sky-300' : 'text-zinc-500 hover:text-zinc-200'"
      @click="toggle"
    >
      <Diamond :size="12" :fill="isOnKeyframe ? 'currentColor' : 'none'" />
    </button>
    <button
      v-if="keyframes.length > 0"
      type="button"
      :aria-label="`Next ${label} keyframe`"
      title="Next keyframe"
      :disabled="!next"
      class="rounded py-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-30"
      @click="seek(next?.frame)"
    >
      <ChevronRight :size="13" />
    </button>
  </span>
</template>
