<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import BaseDialog from '@/shared/components/BaseDialog.vue'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'
import { getMediaUsage, type MediaUsage } from '../api/media.api'
import { useMediaStore } from '../stores/media.store'

const props = defineProps<{ media: MediaFile }>()
const emit = defineEmits<{ close: [] }>()
const editorStore = useEditorStore()
const mediaStore = useMediaStore()
const savedUsage = ref<MediaUsage[] | null>(null)
const isDeleting = ref(false)

// The open project may differ from its saved version, so count its live clips.
const openProjectClips = computed(() => editorStore.project?.tracks
  .flatMap((track) => track.clips)
  .filter((clip) => clip.mediaId === props.media.id).length ?? 0)
const usage = computed(() => [
  ...(openProjectClips.value > 0
    ? [{ id: 'open', name: 'This project', clips: openProjectClips.value }]
    : []),
  ...(savedUsage.value ?? [])
    .filter((item) => item.projectId !== editorStore.project?.id)
    .map((item) => ({ id: item.projectId, name: item.projectName, clips: item.clipCount })),
])

onMounted(async () => {
  try {
    savedUsage.value = await getMediaUsage(props.media.id)
  } catch (error) {
    console.error(`Unable to check where ${props.media.name} is used.`, error)
    emit('close')
  }
})

async function remove() {
  isDeleting.value = true
  await mediaStore.removeFile(props.media.id, true)
  isDeleting.value = false
  emit('close')
}
</script>

<template>
  <BaseDialog title="Delete media?" @close="emit('close')">
    <div class="px-4 pb-4 text-xs text-zinc-400">
      <p class="leading-relaxed wrap-anywhere">
        “{{ media.name }}” will be deleted from the library. This cannot be undone.
      </p>
      <div v-if="usage.length > 0" data-testid="media-usage" class="mt-3 rounded bg-amber-500/10 p-2.5 text-amber-100">
        <p>Its clips will be removed from:</p>
        <ul class="mt-1 max-h-32 space-y-0.5 overflow-y-auto">
          <li v-for="item in usage" :key="item.id" class="flex justify-between gap-3">
            <span class="truncate">{{ item.name }}</span>
            <span class="shrink-0 tabular-nums">{{ item.clips }} {{ item.clips === 1 ? 'clip' : 'clips' }}</span>
          </li>
        </ul>
      </div>
      <div class="mt-4 flex justify-end gap-2">
        <button class="rounded px-3 py-1.5 text-zinc-300 hover:bg-zinc-800" @click="emit('close')">
          Cancel
        </button>
        <button
          data-autofocus
          :disabled="savedUsage === null || isDeleting"
          class="rounded bg-rose-600 px-3 py-1.5 font-medium text-white hover:bg-rose-500 disabled:opacity-50"
          @click="remove"
        >
          {{ isDeleting ? 'Deleting…' : usage.length > 0 ? 'Delete with clips' : 'Delete' }}
        </button>
      </div>
    </div>
  </BaseDialog>
</template>
