<script setup lang="ts">
import { computed, ref } from "vue";
import { Film, Music2, Trash2, Upload } from "@lucide/vue";
import { useMediaStore } from "@/features/media/stores/media.store.ts";
import {
  beginTimelineDrag,
  clearTimelineDrag,
  hideNativeDragImage,
} from "@/features/timeline/timeline-drag";
import DeleteMediaDialog from "./DeleteMediaDialog.vue";

const mediaStore = useMediaStore();
const deletingId = ref<string | null>(null);
const deletingMedia = computed(() =>
  mediaStore.files.find((file) => file.id === deletingId.value) ?? null,
);

function startMediaDrag(event: DragEvent, mediaId: string) {
  event.dataTransfer?.setData("application/x-video-editor-media", mediaId);
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = "copy";
    beginTimelineDrag({ kind: "media", mediaId });
    hideNativeDragImage(event.dataTransfer);
  }
}

function endMediaDrag() {
  clearTimelineDrag();
}

function removeSelected() {
  deletingId.value = mediaStore.selectedFileId;
}
</script>

<template>
  <div
    class="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-3"
    @keydown.delete.prevent="removeSelected"
    @keydown.backspace.prevent="removeSelected"
  >
    <p
      v-if="mediaStore.isLoading"
      role="status"
      class="mb-3 text-xs text-zinc-400"
    >
      Loading media library...
    </p>

    <!-- Empty state -->
    <div
      v-if="mediaStore.files.length === 0"
      class="flex h-full min-h-56 flex-col items-center justify-center px-4 text-center"
    >
      <div
        class="mb-4 flex size-14 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900"
      >
        <Film :size="26" class="text-zinc-500" />
      </div>

      <p class="text-sm font-medium text-zinc-300">
        Your media library is empty
      </p>

      <p class="mt-1 max-w-48 text-xs leading-relaxed text-zinc-500">
        Import videos, audio files or images to start working on your project.
      </p>

      <div class="mt-5 flex items-center gap-2 text-[11px] text-zinc-600">
        <Upload :size="13" />
        <span>Drag & drop files here</span>
      </div>
    </div>

    <!-- Media grid -->
    <div v-else class="grid grid-cols-2 gap-2">
      <div v-for="item in mediaStore.files" :key="item.id" class="group relative min-w-0">
        <button
          draggable="true"
          :aria-pressed="mediaStore.selectedFileId === item.id"
          class="block w-full overflow-hidden rounded-md border bg-zinc-800/50 text-left transition hover:border-zinc-600"
          :class="mediaStore.selectedFileId === item.id ? 'border-emerald-400' : 'border-zinc-800'"
          @click="mediaStore.selectFile(item.id)"
          @dragstart="startMediaDrag($event, item.id)"
          @dragend="endMediaDrag"
        >
          <div
            class="flex aspect-video items-center justify-center overflow-hidden bg-zinc-950"
          >
            <img
              v-if="item.type === 'image'"
              :src="item.src"
              alt=""
              draggable="false"
              class="size-full object-cover"
            />

            <video
              v-else-if="item.type === 'video'"
              :src="item.src"
              muted
              playsinline
              preload="auto"
              :autoplay="item.loops"
              :loop="item.loops"
              aria-hidden="true"
              class="size-full object-cover"
            />

            <Music2 v-else :size="24" class="text-zinc-500" />
          </div>

          <div class="p-2">
            <p class="truncate text-[11px] text-zinc-300">
              {{ item.name }}
            </p>
            <p class="mt-1 text-[10px] capitalize text-zinc-500">
              {{ item.loops ? "animation" : item.type }}
            </p>
          </div>
        </button>
        <button
          :aria-label="`Delete ${item.name}`"
          title="Delete from library"
          class="absolute right-1.5 top-1.5 rounded bg-zinc-950/80 p-1.5 text-zinc-300 opacity-0 hover:bg-rose-600 hover:text-white focus-visible:opacity-100 group-hover:opacity-100"
          @click.stop="deletingId = item.id"
        >
          <Trash2 :size="13" />
        </button>
      </div>
    </div>

    <DeleteMediaDialog
      v-if="deletingMedia"
      :media="deletingMedia"
      @close="deletingId = null"
    />
  </div>
</template>
