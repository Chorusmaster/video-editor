<script setup lang="ts">
import { Film, Music2 } from "@lucide/vue";
</script>

<template>
  <aside
    class="flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
  >
    <!-- Tabs -->
    <div
      class="mb-3 flex h-11 shrink-0 items-center gap-4 border-b border-zinc-800 px-3"
    >
      <button
        class="h-full border-b-2 border-emerald-500 text-xs text-emerald-400"
      >
        All
      </button>

      <button
        v-for="tab in ['Audio', 'Images', 'Videos']"
        :key="tab"
        class="h-full border-b-2 border-transparent text-xs text-zinc-500 transition hover:text-zinc-300"
      >
        {{ tab }}
      </button>
    </div>

    <!-- Media list -->
    <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
      <div class="grid grid-cols-2 gap-2">
        <button
          v-for="item in [
            { name: 'Sample video.mp4', type: 'Video' },
            { name: 'Background music.mp3', type: 'Audio' },
            { name: 'Landscape.jpg', type: 'Image' },
          ]"
          :key="item.name"
          class="min-w-0 overflow-hidden rounded-md border border-zinc-800 bg-zinc-800/50 text-left transition hover:border-zinc-600"
        >
          <div
            class="flex aspect-video items-center justify-center bg-zinc-950"
          >
            <Film
              v-if="item.type === 'Video'"
              :size="24"
              class="text-zinc-500"
            />
            <Music2
              v-else-if="item.type === 'Audio'"
              :size="24"
              class="text-zinc-500"
            />
            <img
              v-else
              src=""
              alt="Sample image"
              class="h-full w-full object-cover"
            />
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
  </aside>
</template>
