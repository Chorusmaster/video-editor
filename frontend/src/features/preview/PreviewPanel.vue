<script setup lang="ts">
import { computed, onBeforeUnmount, watch, type ComponentPublicInstance } from "vue";
import {
  Monitor,
  Pause,
  Play,
  SkipBack,
  SkipForward,
} from "@lucide/vue";
import { useMediaStore } from "@/features/media/stores/media.store";
import {
  activeClipsAtFrame,
  advancePlaybackFrame,
  projectEndFrame,
  sourceTimeAtFrame,
  type ActiveClip,
} from "@/features/preview/preview.controller";
import { useEditorStore } from "@/shared/stores/editor";
import type { MediaFile } from "@/shared/types";

interface ScheduledClip extends ActiveClip {
  media: MediaFile;
  layer: number;
}

const editorStore = useEditorStore();
const mediaStore = useMediaStore();
const mediaElements = new Map<string, HTMLMediaElement>();
const endFrame = computed(() => projectEndFrame(editorStore.project));
const visualLayers = computed(() => activeClipsAtFrame(
  editorStore.project,
  editorStore.currentFrame,
  "video",
).flatMap((active, layer): ScheduledClip[] => {
  const media = mediaStore.files.find((item) => item.id === active.clip.mediaId);
  if (!media || media.type === "audio") return [];
  return [{ ...active, media, layer }];
}));
const audioClips = computed(() => activeClipsAtFrame(
  editorStore.project,
  editorStore.currentFrame,
  "audio",
).flatMap((active): ScheduledClip[] => {
  const media = mediaStore.files.find((item) => item.id === active.clip.mediaId);
  return media?.type === "audio" ? [{ ...active, media, layer: 0 }] : [];
}));

function setMediaElement(
  clipId: string,
  element: Element | ComponentPublicInstance | null,
) {
  if (element instanceof HTMLMediaElement) {
    mediaElements.set(clipId, element);
  } else {
    mediaElements.delete(clipId);
  }
}

function syncMediaElements() {
  const active = [...visualLayers.value, ...audioClips.value]
    .filter((item) => item.media.type === "video" || item.media.type === "audio");
  const activeIds = new Set(active.map((item) => item.clip.id));
  const frameRate = editorStore.project?.frameRate ?? 30;

  for (const item of active) {
    const element = mediaElements.get(item.clip.id);
    if (!element) continue;
    const sourceTime = sourceTimeAtFrame(item.clip, editorStore.currentFrame, frameRate);
    if (sourceTime === null) continue;

    element.muted = item.track.muted;
    if (typeof item.clip.volume === "number" && Number.isFinite(item.clip.volume)) {
      element.volume = Math.min(1, Math.max(0, item.clip.volume));
    }

    if (!editorStore.playing || element.paused || Math.abs(element.currentTime - sourceTime) > 0.15) {
      try {
        element.currentTime = sourceTime;
      } catch (error) {
        editorStore.reportError(`Unable to seek ${item.media.name}: ${messageFor(error)}`);
      }
    }

    if (editorStore.playing) {
      if (element.paused) {
        void element.play().catch((error: unknown) => {
          editorStore.reportError(`Unable to play ${item.media.name}: ${messageFor(error)}`);
          editorStore.playing = false;
        });
      }
    } else if (!element.paused) {
      element.pause();
    }
  }

  for (const [clipId, element] of mediaElements) {
    if (!activeIds.has(clipId) && !element.paused) element.pause();
  }
}

watch(
  () => [
    editorStore.currentFrame,
    editorStore.playing,
    visualLayers.value,
    audioClips.value,
  ],
  syncMediaElements,
  { flush: "post" },
);

let animationFrame: number | null = null;
let lastTimestamp: number | null = null;
let frameRemainder = 0;

function stopPlaybackClock() {
  if (animationFrame !== null) cancelAnimationFrame(animationFrame);
  animationFrame = null;
  lastTimestamp = null;
  frameRemainder = 0;
}

function advancePlayback(timestamp: number) {
  animationFrame = null;
  if (!editorStore.playing) return;

  const project = editorStore.project;
  const projectEnd = projectEndFrame(project);
  if (!project || projectEnd === 0) {
    editorStore.playing = false;
    return;
  }

  if (lastTimestamp !== null) {
    const step = advancePlaybackFrame(
      editorStore.currentFrame,
      timestamp - lastTimestamp,
      project.frameRate,
      frameRemainder,
      projectEnd,
    );
    frameRemainder = step.remainder;
    editorStore.seekToFrame(step.frame);
    if (step.ended) {
      editorStore.playing = false;
      return;
    }
  }

  lastTimestamp = timestamp;
  animationFrame = requestAnimationFrame(advancePlayback);
}

function startPlaybackClock() {
  stopPlaybackClock();
  animationFrame = requestAnimationFrame(advancePlayback);
}

watch(
  () => editorStore.playing,
  (playing) => {
    if (playing) startPlaybackClock();
    else stopPlaybackClock();
  },
  { flush: "sync" },
);

function togglePlayback() {
  if (editorStore.playing) {
    editorStore.playing = false;
    return;
  }
  if (endFrame.value === 0) return;

  editorStore.errorMessage = "";
  if (editorStore.currentFrame >= endFrame.value) editorStore.seekToFrame(0);
  editorStore.playing = true;
}

function goToStart() {
  editorStore.playing = false;
  editorStore.seekToFrame(0);
}

function stepFrame(amount: number) {
  editorStore.playing = false;
  const nextFrame = Math.min(
    endFrame.value,
    Math.max(0, editorStore.currentFrame + amount),
  );
  editorStore.seekToFrame(nextFrame);
}

function formatTimecode(frame: number, frameRate: number): string {
  const wholeSeconds = Math.floor(frame / frameRate);
  const frameNumber = Math.floor(frame - wholeSeconds * frameRate);
  const hours = Math.floor(wholeSeconds / 3600);
  const minutes = Math.floor((wholeSeconds % 3600) / 60);
  const seconds = wholeSeconds % 60;
  return [hours, minutes, seconds, frameNumber]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

const currentTimecode = computed(() => formatTimecode(
  editorStore.currentFrame,
  editorStore.project?.frameRate ?? 30,
));
const endTimecode = computed(() => formatTimecode(
  endFrame.value,
  editorStore.project?.frameRate ?? 30,
));

onBeforeUnmount(() => {
  stopPlaybackClock();
  editorStore.playing = false;
});

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected media error occurred.";
}
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400"
  >
    <header class="flex h-10.5 shrink-0 items-center justify-between px-3.5">
      <div class="flex items-center gap-2">
        <Monitor :size="16" class="text-emerald-400" />
        <h2 class="text-sm font-semibold text-zinc-200">Preview</h2>
      </div>
    </header>

    <div class="flex min-h-0 flex-1 items-center justify-center bg-zinc-900 px-4">
      <div class="flex h-full w-full items-center justify-center overflow-hidden">
        <div
          class="relative flex max-h-full w-full max-w-full items-center justify-center overflow-hidden rounded-sm border border-zinc-700 bg-black"
          :style="{
            aspectRatio: `${editorStore.project?.width ?? 16} / ${editorStore.project?.height ?? 9}`,
            maxHeight: '100%',
          }"
        >
          <template v-for="layer in visualLayers" :key="layer.clip.id">
            <img
              v-if="layer.media.type === 'image'"
              :src="layer.media.src"
              :alt="layer.media.name"
              class="absolute inset-0 size-full object-contain"
              :style="{ zIndex: layer.layer + 1 }"
            />
            <video
              v-else
              :ref="(element) => setMediaElement(layer.clip.id, element)"
              :src="layer.media.src"
              :muted="layer.track.muted"
              playsinline
              preload="auto"
              class="absolute inset-0 size-full object-contain"
              :style="{ zIndex: layer.layer + 1 }"
              @loadedmetadata="syncMediaElements"
            />
          </template>
          <div
            v-if="visualLayers.length === 0"
            class="flex flex-col items-center gap-2.5 text-zinc-700"
          >
            <Monitor :size="42" stroke-width="1.2" />
            <p class="text-sm">Preview</p>
            <span class="text-xs text-zinc-600">
              {{ editorStore.project ? "No visual clip at this position" : "Create or open a project to preview" }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <div class="hidden" aria-hidden="true">
      <audio
        v-for="item in audioClips"
        :key="item.clip.id"
        :ref="(element) => setMediaElement(item.clip.id, element)"
        :src="item.media.src"
        :muted="item.track.muted"
        preload="auto"
        @loadedmetadata="syncMediaElements"
      />
    </div>

    <footer class="flex min-h-13.5 shrink-0 items-center justify-between gap-2 bg-zinc-900 px-3.5">
      <div class="whitespace-nowrap font-mono text-[11px] sm:text-xs">
        <span class="text-emerald-400">{{ currentTimecode }}</span>
        <span class="text-zinc-600"> / </span>
        <span>{{ endTimecode }}</span>
      </div>

      <div class="flex items-center gap-1.5">
        <button
          aria-label="Go to start"
          class="flex size-7.5 items-center justify-center rounded-md transition hover:bg-zinc-800 hover:text-zinc-100"
          title="Go to start"
          @click="goToStart"
        >
          <SkipBack :size="17" />
        </button>
        <button
          :aria-label="editorStore.playing ? 'Pause' : 'Play'"
          class="flex size-8.5 items-center justify-center rounded-full bg-emerald-400 text-zinc-950 transition hover:scale-105 hover:bg-emerald-300"
          title="Play / Pause"
          @click="togglePlayback"
        >
          <Pause v-if="editorStore.playing" :size="18" fill="currentColor" />
          <Play v-else :size="18" fill="currentColor" />
        </button>
        <button
          aria-label="Next frame"
          class="flex size-7.5 items-center justify-center rounded-md transition hover:bg-zinc-800 hover:text-zinc-100"
          title="Next frame"
          @click="stepFrame(1)"
        >
          <SkipForward :size="17" />
        </button>
      </div>

      <div class="w-16 text-right font-mono text-[11px] text-zinc-500">
        {{ editorStore.project ? `${editorStore.project.frameRate} fps` : "" }}
      </div>
    </footer>
  </section>
</template>
