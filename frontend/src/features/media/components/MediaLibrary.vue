<script setup lang="ts">
import { Music2, Upload } from "@lucide/vue";
import { useMediaStore } from "@/features/media/stores/media.store.ts";

const mediaStore = useMediaStore();
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3 pt-3">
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
      <button
        v-for="item in mediaStore.files"
        :key="item.id"
        class="min-w-0 overflow-hidden rounded-md border border-zinc-800 bg-zinc-800/50 text-left transition hover:border-zinc-600"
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
            preload="metadata"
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
            {{ item.type }}
          </p>
        </div>
      </button>
    </div>
  </div>
</template>
