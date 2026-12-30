<script setup lang="ts">
import { computed, onBeforeUnmount } from "vue";
import {
  Music2,
  Type,
  Video,
  ZoomIn,
  ZoomOut,
} from "@lucide/vue";
import { useMediaStore } from "@/features/media/stores/media.store";
import { useEditorStore } from "@/shared/stores/editor";
import type { Clip, Track } from "@/shared/types";

const editorStore = useEditorStore();
const mediaStore = useMediaStore();
const pixelsPerSecond = computed(() => 60 * editorStore.zoom);
const pixelsPerFrame = computed(() =>
  pixelsPerSecond.value / (editorStore.project?.frameRate ?? 30),
);
const totalSeconds = computed(() => {
  const frameRate = editorStore.project?.frameRate ?? 30;
  const duration = editorStore.project?.durationFrames ?? 0;
  return Math.max(15, Math.ceil(duration / frameRate) + 5);
});
const timelineWidth = computed(() => totalSeconds.value * pixelsPerSecond.value);
const rulerTicks = computed(() =>
  Array.from({ length: totalSeconds.value + 1 }, (_, index) => index),
);
const tracks = computed(() => editorStore.project?.tracks ?? []);
const playheadLeft = computed(() => editorStore.currentFrame * pixelsPerFrame.value);

interface ResizeSession {
  trackId: string;
  clipId: string;
  startFrame: number;
  endFrame: number;
  originX: number;
  edge: "start" | "end";
}

let resizeSession: ResizeSession | null = null;

function changeZoom(factor: number) {
  editorStore.zoom = Math.min(4, Math.max(0.25, editorStore.zoom * factor));
}

function frameAtPointer(event: MouseEvent, target: HTMLElement): number {
  const localX = Math.max(0, event.clientX - target.getBoundingClientRect().left);
  return Math.round(localX / pixelsPerFrame.value);
}

function seekFromPointer(event: MouseEvent) {
  const target = event.currentTarget;
  if (target instanceof HTMLElement) {
    editorStore.seekToFrame(frameAtPointer(event, target));
  }
}

function startDrag(event: DragEvent, trackId: string, clip: Clip) {
  event.dataTransfer?.setData(
    "application/x-video-editor-clip",
    JSON.stringify({ trackId, clipId: clip.id }),
  );
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
}

function handleDrop(event: DragEvent, destination?: Track) {
  event.preventDefault();
  const target = event.currentTarget;
  if (!(target instanceof HTMLElement) || !event.dataTransfer) return;

  const frame = frameAtPointer(event, target);
  editorStore.seekToFrame(frame);

  const mediaId = event.dataTransfer.getData("application/x-video-editor-media");
  if (mediaId) {
    const media = mediaStore.files.find((item) => item.id === mediaId);
    if (!media) {
      editorStore.reportError("The dragged media is no longer in the media library.");
      return;
    }
    editorStore.addMediaClip(media, destination?.id);
    return;
  }

  const clipPayload = event.dataTransfer.getData("application/x-video-editor-clip");
  if (!clipPayload) {
    editorStore.reportError("The dropped item is not supported.");
    return;
  }

  try {
    const payload: unknown = JSON.parse(clipPayload);
    if (
      typeof payload !== "object"
      || payload === null
      || !("trackId" in payload)
      || typeof payload.trackId !== "string"
      || !("clipId" in payload)
      || typeof payload.clipId !== "string"
    ) {
      throw new Error("Invalid clip data.");
    }
    editorStore.moveClip(
      payload.trackId,
      payload.clipId,
      frame,
      destination?.id ?? payload.trackId,
    );
  } catch {
    editorStore.reportError("Unable to move the dropped clip.");
  }
}

function startResize(
  event: PointerEvent,
  trackId: string,
  clip: Clip,
  edge: "start" | "end",
) {
  event.preventDefault();
  event.stopPropagation();
  resizeSession = {
    trackId,
    clipId: clip.id,
    startFrame: clip.startFrame,
    endFrame: clip.endFrame,
    originX: event.clientX,
    edge,
  };
  window.addEventListener("pointermove", resizeAtPointer);
  window.addEventListener("pointerup", stopResize);
  window.addEventListener("pointercancel", stopResize);
}

function resizeAtPointer(event: PointerEvent) {
  if (!resizeSession) return;
  const delta = Math.round((event.clientX - resizeSession.originX) / pixelsPerFrame.value);
  const startFrame = resizeSession.edge === "start"
    ? resizeSession.startFrame + delta
    : resizeSession.startFrame;
  const endFrame = resizeSession.edge === "end"
    ? resizeSession.endFrame + delta
    : resizeSession.endFrame;
  editorStore.resizeClip(resizeSession.trackId, resizeSession.clipId, startFrame, endFrame);
}

function stopResize() {
  resizeSession = null;
  window.removeEventListener("pointermove", resizeAtPointer);
  window.removeEventListener("pointerup", stopResize);
  window.removeEventListener("pointercancel", stopResize);
}

function clipStyle(clip: Clip) {
  return {
    left: `${clip.startFrame * pixelsPerFrame.value}px`,
    width: `${(clip.endFrame - clip.startFrame) * pixelsPerFrame.value}px`,
  };
}

function mediaName(mediaId: string): string {
  return mediaStore.files.find((item) => item.id === mediaId)?.name ?? "Missing media";
}

onBeforeUnmount(stopResize);
</script>

<template>
  <section
    class="flex h-70 min-h-55 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
  >
    <div
      class="flex h-11 shrink-0 items-center justify-between border-b border-zinc-800 px-3"
    >
      <div class="text-xs text-zinc-400">
        {{ editorStore.project?.name ?? "No project open" }}
      </div>

      <div class="flex items-center gap-2">
        <button
          aria-label="Zoom out"
          :disabled="editorStore.zoom <= 0.25"
          class="grid size-7 place-items-center rounded text-zinc-500 hover:bg-zinc-800"
          @click="changeZoom(0.8)"
        >
          <ZoomOut :size="15" />
        </button>

        <span class="w-10 text-center text-[11px] text-zinc-400">
          {{ Math.round(editorStore.zoom * 100) }} %
        </span>

        <button
          aria-label="Zoom in"
          :disabled="editorStore.zoom >= 4"
          class="grid size-7 place-items-center rounded text-zinc-500 hover:bg-zinc-800"
          @click="changeZoom(1.25)"
        >
          <ZoomIn :size="15" />
        </button>
      </div>
    </div>

    <div class="min-h-0 flex-1 overflow-auto">
      <div class="min-w-max">
        <div class="flex h-8 border-b border-zinc-800 bg-zinc-900">
          <div class="w-36 shrink-0 border-r border-zinc-800" />
          <div
            data-testid="timeline-ruler"
            class="relative shrink-0 cursor-crosshair"
            :style="{ width: `${timelineWidth}px` }"
            @click="seekFromPointer"
          >
            <div
              v-for="tick in rulerTicks"
              :key="tick"
              class="absolute inset-y-0 border-l border-zinc-800"
              :style="{ left: `${tick * pixelsPerSecond}px` }"
            >
              <span class="absolute left-1 top-1 text-[9px] text-zinc-500">{{ tick }}s</span>
            </div>
          </div>
        </div>

        <div v-if="tracks.length === 0" class="flex h-12 border-b border-zinc-800">
          <div
            class="flex w-36 shrink-0 items-center border-r border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-500"
          >
            Tracks
          </div>
          <div
            data-testid="timeline-empty-lane"
            aria-label="Timeline drop area"
            class="relative flex h-full shrink-0 items-center border-r border-zinc-800 bg-zinc-900/50 px-3 text-[11px] text-zinc-600"
            :style="{ width: `${timelineWidth}px` }"
            @click="seekFromPointer"
            @dragover.prevent
            @drop="handleDrop($event)"
          >
            Drop media here to create a track
            <div
              v-if="editorStore.project"
              class="pointer-events-none absolute inset-y-0 z-20 w-px bg-rose-400"
              :style="{ left: `${playheadLeft}px` }"
              data-testid="timeline-playhead"
            />
          </div>
        </div>

        <div
          v-for="track in tracks"
          :key="track.id"
          class="flex h-12 border-b border-zinc-800"
        >
          <div
            class="flex w-36 shrink-0 items-center gap-2 border-r border-zinc-800 bg-zinc-900 px-2"
          >
            <component
              :is="track.type === 'audio' ? Music2 : track.type === 'text' ? Type : Video"
              :size="15"
              class="shrink-0 text-zinc-500"
            />
            <span class="truncate text-[11px] text-zinc-300">
              {{ track.name }}
            </span>
          </div>

          <div
            class="relative h-full shrink-0 bg-zinc-900/50"
            :style="{ width: `${timelineWidth}px` }"
            :aria-label="`${track.name} timeline`"
            :data-testid="`timeline-lane-${track.id}`"
            @click="seekFromPointer"
            @dragover.prevent
            @drop="handleDrop($event, track)"
          >
            <div
              v-for="tick in rulerTicks"
              :key="tick"
              class="pointer-events-none absolute inset-y-0 border-l border-zinc-800/70"
              :style="{ left: `${tick * pixelsPerSecond}px` }"
            >
            </div>
            <div
              v-for="clip in track.clips"
              :key="clip.id"
              :aria-label="`${mediaName(clip.mediaId)} clip`"
              :aria-pressed="editorStore.selectedElement?.type === 'clip' && editorStore.selectedElement.element.id === clip.id"
              draggable="true"
              class="absolute bottom-1 top-1 z-10 overflow-hidden rounded border border-emerald-400/50 bg-emerald-500/25 text-left text-[10px] text-emerald-200"
              :class="editorStore.selectedElement?.type === 'clip' && editorStore.selectedElement.element.id === clip.id ? 'ring-1 ring-emerald-300' : ''"
              :style="clipStyle(clip)"
              @click.stop="editorStore.selectedElement = { type: 'clip', element: clip }"
              @dragstart="startDrag($event, track.id, clip)"
            >
              <span
                class="absolute inset-y-0 left-0 z-20 w-1.5 cursor-ew-resize"
                aria-label="Resize clip start"
                @pointerdown="startResize($event, track.id, clip, 'start')"
                @click.stop
              />
              <span class="block truncate px-2 py-1">{{ mediaName(clip.mediaId) }}</span>
              <span
                class="absolute inset-y-0 right-0 z-20 w-1.5 cursor-ew-resize"
                aria-label="Resize clip end"
                @pointerdown="startResize($event, track.id, clip, 'end')"
                @click.stop
              />
            </div>
            <div
              v-if="editorStore.project"
              class="pointer-events-none absolute inset-y-0 z-20 w-px bg-rose-400"
              :style="{ left: `${playheadLeft}px` }"
              data-testid="timeline-playhead"
            />
          </div>
        </div>
      </div>
    </div>

  </section>
</template>
