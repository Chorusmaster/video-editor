<script setup lang="ts">
import {
  Play,
  SkipBack,
  SkipForward,
  Maximize,
  Volume2,
  Monitor
} from "@lucide/vue";
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400"
  >
    <!-- Header -->
    <header class="flex h-10.5 shrink-0 items-center justify-between px-3.5">
      <div class="flex items-center gap-2">
        <Monitor :size="16" class="text-emerald-400" />
        <h2 class="text-sm font-semibold text-zinc-200">Preview</h2>
      </div>
    </header>

    <!-- Preview workspace -->
    <div
      class="flex min-h-0 flex-1 items-center justify-center bg-zinc-900 px-4"
    >
      <div
        class="flex h-full w-full items-center justify-center overflow-hidden"
      >
        <div
          class="flex max-h-full w-full max-w-full items-center justify-center overflow-hidden rounded-sm border border-zinc-700 bg-black"
          style="aspect-ratio: 16 / 9; max-height: 100%"
        >
          <div class="flex flex-col items-center gap-2.5 text-zinc-700">
            <Monitor :size="42" stroke-width="1.2" />
            <p class="text-sm">Preview</p>
            <span class="text-xs text-zinc-600">
              Your video will appear here
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Controls -->
    <footer
      class="flex min-h-13.5 shrink-0 items-center justify-between gap-2 bg-zinc-900 px-3.5"
    >
      <div class="whitespace-nowrap font-mono text-[11px] sm:text-xs">
        <span class="text-emerald-400">00:00:00:00</span>
        <span class="text-zinc-600"> / </span>
        <span>00:00:00:00</span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          class="flex size-7.5 items-center justify-center rounded-md transition hover:bg-zinc-800 hover:text-zinc-100"
          title="Go to start"
        >
          <SkipBack :size="17" />
        </button>

        <button
          class="flex size-8.5 items-center justify-center rounded-full bg-emerald-400 text-zinc-950 transition hover:scale-105 hover:bg-emerald-300"
          title="Play / Pause"
        >
          <Play :size="18" fill="currentColor" />
        </button>

        <button
          class="flex size-7.5 items-center justify-center rounded-md transition hover:bg-zinc-800 hover:text-zinc-100"
          title="Next frame"
        >
          <SkipForward :size="17" />
        </button>
      </div>

      <div class="ml-24 flex items-center gap-1.5">
        <button
          class="flex size-7 items-center justify-center rounded-md transition hover:bg-zinc-800 hover:text-zinc-100"
          title="Fullscreen"
        >
          <Maximize :size="15" />
        </button>
      </div>
    </footer>
  </section>
</template>
