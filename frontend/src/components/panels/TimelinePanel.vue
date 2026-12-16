<script setup lang="ts">
import {
  Plus,
  ZoomIn,
  ZoomOut,
  Video,
  Music2,
  Type,
  Scissors,
  Eye,
  Lock,
} from "@lucide/vue";

const tracks = [
  { id: "video-1", name: "Video 1", type: "video" },
  { id: "video-2", name: "Video 2", type: "video" },
  { id: "audio-1", name: "Audio 1", type: "audio" },
  { id: "text-1", name: "Text 1", type: "text" },
];

const icons = {
  video: Video,
  audio: Music2,
  text: Type,
};
</script>

<template>
  <section
    class="flex h-[280px] min-h-[220px] flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
  >
    <!-- Toolbar -->
    <div
      class="flex h-11 shrink-0 items-center justify-between border-b border-zinc-800 px-3"
    >
      <div class="flex items-center gap-2">
        <button
          class="grid size-7 place-items-center rounded text-zinc-500 hover:bg-zinc-800"
        >
          <Scissors :size="16" />
        </button>

        <div class="h-5 w-px bg-zinc-700" />

        <button
          class="grid size-7 place-items-center rounded text-zinc-500 hover:bg-zinc-800"
        >
          <Plus :size="17" />
        </button>

        <span class="ml-2 text-xs text-zinc-400">Timeline</span>
      </div>

      <div class="flex items-center gap-2">
        <div class="h-5 w-px bg-zinc-700" />

        <button
          class="grid size-7 place-items-center rounded text-zinc-500 hover:bg-zinc-800"
        >
          <ZoomOut :size="15" />
        </button>

        <span class="w-10 text-center text-[11px] text-zinc-400">100 %</span>

        <button
          class="grid size-7 place-items-center rounded text-zinc-500 hover:bg-zinc-800"
        >
          <ZoomIn :size="15" />
        </button>
      </div>
    </div>

    <!-- Timeline -->
    <div class="min-h-0 flex-1 overflow-auto">
      <div class="min-w-[700px]">
        <!-- Ruler -->
        <div class="flex h-8 border-b border-zinc-800 bg-zinc-900">
          <div class="w-36 shrink-0 border-r border-zinc-800" />

          <div class="flex flex-1">
            <div
              v-for="second in 15"
              :key="second"
              class="relative flex-1 border-l border-zinc-800"
            >
              <span class="absolute left-1 top-1 text-[9px] text-zinc-500">
                {{ second - 1 }}s
              </span>
            </div>
          </div>
        </div>

        <!-- Track rows -->
        <div
          v-for="track in tracks"
          :key="track.id"
          class="flex h-[46px] border-b border-zinc-800"
        >
          <div
            class="flex w-36 shrink-0 items-center gap-2 border-r border-zinc-800 bg-zinc-900 px-2"
          >
            <component
              :is="icons[track.type as keyof typeof icons]"
              :size="15"
              class="shrink-0 text-zinc-500"
            />

            <span class="flex-1 truncate text-[11px] text-zinc-300">
              {{ track.name }}
            </span>

            <button class="text-zinc-500 hover:text-white">
              <Eye :size="13" />
            </button>

            <button class="text-zinc-500 hover:text-white">
              <Lock :size="13" />
            </button>
          </div>

          <div class="relative flex-1 bg-zinc-900/50">
            <div
              v-for="second in 15"
              :key="second"
              class="absolute bottom-0 top-0 border-l border-zinc-800"
              :style="{ left: `${((second - 1) / 15) * 100}%` }"
            />

            <div
              v-if="track.id === 'video-1'"
              class="absolute bottom-1 left-[2%] top-1 w-[24%] rounded border border-emerald-400/40 bg-emerald-500/20"
            >
              <div class="truncate px-2 py-1 text-[10px] text-emerald-300">
                Video clip
              </div>
            </div>

            <div
              v-if="track.id === 'audio-1'"
              class="absolute bottom-1 left-[2%] top-1 w-[35%] rounded border border-sky-400/40 bg-sky-500/20"
            >
              <div class="truncate px-2 py-1 text-[10px] text-sky-300">
                Audio clip
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
