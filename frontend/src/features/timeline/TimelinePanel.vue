<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  ArrowLeftToLine,
  ArrowRightToLine,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Lock,
  Magnet,
  Minus,
  Music2,
  Plus,
  Redo2,
  Scissors,
  Trash2,
  Type,
  Undo2,
  Unlock,
  Video,
} from "@lucide/vue";
import { useMediaStore } from "@/features/media/stores/media.store";
import { useEditorStore } from "@/shared/stores/editor";
import {
  activeTimelineDrag,
  beginTimelineDrag,
  clearNativeDragImage,
  clearTimelineDrag,
  hideNativeDragImage,
} from "./timeline-drag";
import {
  constrainResizeBoundary,
  durationFramesForMedia,
} from "@/shared/stores/editor/timeline-operations";
import type { Clip, MediaType, Track, TrackType } from "@/shared/types";

// Matches the `w-64` track header column.
const TRACK_HEADER_WIDTH = 256;

const editorStore = useEditorStore();
const mediaStore = useMediaStore();
const pixelsPerSecond = computed(() => 60 * editorStore.zoom);
const pixelsPerFrame = computed(() =>
  pixelsPerSecond.value / (editorStore.project?.frameRate ?? 30),
);
const selectedClip = computed(() =>
  editorStore.selectedElement?.type === "clip"
    ? editorStore.selectedElement.element
    : null,
);
const selectedClipTrack = computed(() =>
  selectedClip.value
    ? tracks.value.find((track) => track.clips.some((clip) => clip.id === selectedClip.value?.id))
    : undefined,
);
const canEditSelectedClip = computed(() =>
  selectedClip.value !== null && selectedClipTrack.value?.locked === false,
);
const editingTrackId = ref("");
const trackNameDraft = ref("");
const timelineViewport = ref<HTMLElement | null>(null);
const draggedTrackId = ref<string | null>(null);
const dragOverTrackId = ref<string | null>(null);
const dragGhost = ref<DragGhost | null>(null);
const draggedClipId = computed(() =>
  activeTimelineDrag.value?.kind === "clip" ? activeTimelineDrag.value.clipId : null,
);
const totalSeconds = computed(() => {
  const frameRate = editorStore.project?.frameRate ?? 30;
  const ghostEnd = dragGhost.value
    ? dragGhost.value.startFrame + dragGhost.value.duration
    : 0;
  const duration = Math.max(editorStore.project?.durationFrames ?? 0, ghostEnd);
  return Math.max(15, Math.ceil(duration / frameRate) + 5);
});
const timelineWidth = computed(() => totalSeconds.value * pixelsPerSecond.value);
const rulerIntervalSeconds = computed(() =>
  [0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]
    .find((interval) => interval * pixelsPerSecond.value >= 50) ?? 300,
);
const rulerTicks = computed(() =>
  Array.from(
    { length: Math.floor(totalSeconds.value / rulerIntervalSeconds.value) + 1 },
    (_, index) => index * rulerIntervalSeconds.value,
  ),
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
  mediaType: MediaType;
  sourceDurationFrames?: number;
}

interface DragGhost {
  trackId: string | null;
  startFrame: number;
  duration: number;
  label: string;
}

interface ResizePreview {
  clipId: string;
  startFrame: number;
  endFrame: number;
}

let resizeSession: ResizeSession | null = null;
const resizePreview = ref<ResizePreview | null>(null);

// A cancelled drag reports `dragend` to its source, which may be another panel.
watch(activeTimelineDrag, (descriptor) => {
  if (!descriptor) dragGhost.value = null;
});

watch(() => editorStore.currentFrame, revealPlayhead, { flush: "post" });

function revealPlayhead() {
  const viewport = timelineViewport.value;
  if (!viewport) return;
  const visibleWidth = viewport.clientWidth - TRACK_HEADER_WIDTH;
  if (visibleWidth <= 0) return;
  const offset = playheadLeft.value - viewport.scrollLeft;
  if (offset >= -10 && offset <= visibleWidth) return;
  viewport.scrollLeft = Math.max(0, playheadLeft.value - visibleWidth * 0.1);
}

function setZoom(event: Event) {
  const input = event.target
  if (input instanceof HTMLInputElement) {
    editorStore.zoom = Math.min(4, Math.max(0.25, Number(input.value) / 100));
  }
}

function adjustZoom(amount: number) {
  editorStore.zoom = Math.min(4, Math.max(0.25, Math.round((editorStore.zoom + amount) * 100) / 100));
}

function formatTick(seconds: number): string {
  if (seconds >= 60) {
    const minutes = Math.floor(seconds / 60);
    const remaining = Math.floor(seconds % 60).toString().padStart(2, "0");
    return `${minutes}:${remaining}`;
  }
  return `${seconds}s`;
}

function beginRename(track: Track) {
  editingTrackId.value = track.id;
  trackNameDraft.value = track.name;
}

function commitRename(track: Track) {
  if (editingTrackId.value !== track.id) return;
  editorStore.renameTrack(track.id, trackNameDraft.value);
  editingTrackId.value = "";
}

function selectTrack(track: Track) {
  editorStore.selectedElement = { type: "track", element: track };
}

function startTrackDrag(event: DragEvent, track: Track) {
  const transfer = event.dataTransfer;
  if (!transfer) return;
  draggedTrackId.value = track.id;
  transfer.effectAllowed = "move";
  transfer.setData("application/x-video-editor-track", track.id);
  hideNativeDragImage(transfer);
}

function trackDragOver(event: DragEvent, track: Track) {
  if (!draggedTrackId.value) return;
  event.preventDefault();
  dragOverTrackId.value = track.id;
}

function trackDragLeave(event: DragEvent, track: Track) {
  const row = event.currentTarget;
  if (
    dragOverTrackId.value === track.id
    && row instanceof HTMLElement
    && !(event.relatedTarget instanceof Node && row.contains(event.relatedTarget))
  ) {
    dragOverTrackId.value = null;
  }
}

function dropTrack(event: DragEvent, destination: Track) {
  event.preventDefault();
  const sourceId = event.dataTransfer?.getData("application/x-video-editor-track")
    || draggedTrackId.value;
  const sourceIndex = tracks.value.findIndex((track) => track.id === sourceId);
  const destinationIndex = tracks.value.findIndex((track) => track.id === destination.id);
  if (sourceId && sourceIndex >= 0 && destinationIndex >= 0) {
    const row = event.currentTarget;
    const bounds = row instanceof HTMLElement ? row.getBoundingClientRect() : null;
    const dropAfter = bounds !== null && event.clientY > bounds.top + bounds.height / 2;
    let targetIndex = destinationIndex + (dropAfter ? 1 : 0);
    if (sourceIndex < targetIndex) targetIndex -= 1;
    editorStore.reorderTrack(sourceId, targetIndex);
  }
  endTrackDrag();
}

function endTrackDrag() {
  draggedTrackId.value = null;
  dragOverTrackId.value = null;
  clearNativeDragImage();
}

function frameAtPointer(event: MouseEvent, target: HTMLElement): number {
  const localX = Math.max(0, event.clientX - target.getBoundingClientRect().left);
  return Math.round(localX / pixelsPerFrame.value);
}

function seekFromPointer(event: MouseEvent) {
  const target = event.currentTarget;
  if (target instanceof HTMLElement) {
    editorStore.seekToFrame(editorStore.snapPointerFrame(frameAtPointer(event, target)));
  }
  editorStore.selectClip(null);
}

function selectClipAtPointer(event: MouseEvent, clip: Clip) {
  const lane = event.currentTarget instanceof HTMLElement
    ? event.currentTarget.parentElement
    : null;
  editorStore.selectClip(clip.id);
  if (lane instanceof HTMLElement) {
    editorStore.seekToFrame(
      editorStore.snapPointerFrame(frameAtPointer(event, lane)),
    );
  }
}

function startDrag(event: DragEvent, trackId: string, clip: Clip) {
  // The resize handles live inside the draggable clip; do not let the browser
  // turn a resize into a move.
  if (resizeSession) {
    event.preventDefault();
    return;
  }
  if (event.dataTransfer) {
    const element = event.currentTarget;
    const duration = clip.endFrame - clip.startFrame;
    const grabOffsetFrames = element instanceof HTMLElement
      ? Math.min(
        duration,
        Math.max(
          0,
          Math.round((event.clientX - element.getBoundingClientRect().left) / pixelsPerFrame.value),
        ),
      )
      : 0;
    beginTimelineDrag({ kind: "clip", trackId, clipId: clip.id, grabOffsetFrames });
    event.dataTransfer.setData(
      "application/x-video-editor-clip",
      JSON.stringify({ trackId, clipId: clip.id, grabOffsetFrames }),
    );
    event.dataTransfer.effectAllowed = "move";
    hideNativeDragImage(event.dataTransfer);
  }
}

function endDrag() {
  dragGhost.value = null;
  clearTimelineDrag();
}

function handleDragOver(event: DragEvent, destination?: Track) {
  event.preventDefault();
  const target = event.currentTarget;
  const descriptor = activeTimelineDrag.value;
  if (!(target instanceof HTMLElement) || !descriptor) {
    dragGhost.value = null;
    return;
  }

  if (destination?.locked) {
    rejectDragOver(event);
    return;
  }

  const pointerFrame = frameAtPointer(event, target);
  let type: TrackType;
  let duration: number;
  let label: string;
  let ignoreClipId: string | undefined;
  let grabOffsetFrames = 0;

  if (descriptor.kind === "media") {
    const media = mediaStore.files.find((item) => item.id === descriptor.mediaId);
    if (!media) {
      dragGhost.value = null;
      return;
    }
    type = media.type === "audio" ? "audio" : "video";
    duration = durationFramesForMedia(media, editorStore.project?.frameRate ?? 30);
    label = media.name;
  } else {
    const sourceTrack = tracks.value.find((track) => track.id === descriptor.trackId);
    const clip = sourceTrack?.clips.find((item) => item.id === descriptor.clipId);
    if (!sourceTrack || !clip) {
      dragGhost.value = null;
      return;
    }
    type = sourceTrack.type;
    duration = clip.endFrame - clip.startFrame;
    label = mediaName(clip.mediaId);
    ignoreClipId = clip.id;
    grabOffsetFrames = descriptor.grabOffsetFrames;
  }

  if (duration < 1 || (destination && destination.type !== type)) {
    rejectDragOver(event);
    return;
  }

  const startFrame = destination
    ? editorStore.getClipDropFrame(
      destination.id,
      pointerFrame - grabOffsetFrames,
      duration,
      ignoreClipId,
    )
    : editorStore.getNewTrackDropFrame(
      type,
      pointerFrame - grabOffsetFrames,
      duration,
      ignoreClipId,
    );
  dragGhost.value = { trackId: destination?.id ?? null, startFrame, duration, label };
}

function rejectDragOver(event: DragEvent) {
  dragGhost.value = null;
  if (event.dataTransfer) event.dataTransfer.dropEffect = "none";
}

function clearGhostWhenLeaving(event: DragEvent) {
  const lane = event.currentTarget;
  if (
    lane instanceof HTMLElement
    && event.relatedTarget instanceof Node
    && lane.contains(event.relatedTarget)
  ) return;
  dragGhost.value = null;
}

function decodeClipPayload(
  payload: string,
): { trackId: string; clipId: string; grabOffsetFrames: number } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    editorStore.reportError("Unable to move the dropped clip.");
    return null;
  }
  if (
    typeof parsed !== "object"
    || parsed === null
    || !("trackId" in parsed)
    || typeof parsed.trackId !== "string"
    || !("clipId" in parsed)
    || typeof parsed.clipId !== "string"
  ) {
    editorStore.reportError("Unable to move the dropped clip.");
    return null;
  }
  let grabOffsetFrames = 0;
  if ("grabOffsetFrames" in parsed) {
    const offset = parsed.grabOffsetFrames;
    if (
      typeof offset !== "number"
      || !Number.isInteger(offset)
      || offset < 0
    ) {
      editorStore.reportError("Unable to move the dropped clip.");
      return null;
    }
    grabOffsetFrames = offset;
  }
  return {
    trackId: parsed.trackId,
    clipId: parsed.clipId,
    grabOffsetFrames,
  };
}

function handleDrop(event: DragEvent, destination?: Track) {
  event.preventDefault();
  if (draggedTrackId.value) return;
  const target = event.currentTarget;
  if (!(target instanceof HTMLElement) || !event.dataTransfer) {
    endDrag();
    return;
  }

  const frame = frameAtPointer(event, target);
  const descriptor = activeTimelineDrag.value;
  const mediaId = event.dataTransfer.getData("application/x-video-editor-media")
    || (descriptor?.kind === "media" ? descriptor.mediaId : "");
  const clipPayload = event.dataTransfer.getData("application/x-video-editor-clip");

  try {
    if (mediaId) {
      const media = mediaStore.files.find((item) => item.id === mediaId);
      if (!media) {
        editorStore.reportError("The dragged media is no longer in the media library.");
        return;
      }
      if (destination) editorStore.addMediaClip(media, destination.id, frame);
      else editorStore.addMediaClipToNewTrack(media, frame);
      return;
    }

    let clipDescriptor = descriptor?.kind === "clip" ? descriptor : null;
    if (clipPayload) {
      const payload = decodeClipPayload(clipPayload);
      if (!payload) return;
      clipDescriptor = { kind: "clip", ...payload };
    }
    if (!clipDescriptor) {
      editorStore.reportError("The dropped item is not supported.");
      return;
    }
    if (destination) {
      editorStore.moveClip(
        clipDescriptor.trackId,
        clipDescriptor.clipId,
        frame - clipDescriptor.grabOffsetFrames,
        destination.id,
      );
    } else {
      editorStore.moveClipToNewTrack(
        clipDescriptor.trackId,
        clipDescriptor.clipId,
        frame - clipDescriptor.grabOffsetFrames,
      );
    }
  } finally {
    editorStore.seekToFrame(editorStore.snapPointerFrame(frame));
    endDrag();
  }
}

function seekToVisibleStart() {
  const scrollLeft = timelineViewport.value?.scrollLeft ?? 0;
  const frame = Math.round(scrollLeft / pixelsPerFrame.value);
  editorStore.seekToFrame(editorStore.snapPointerFrame(frame));
  editorStore.selectClip(null);
}

function startResize(
  event: PointerEvent,
  trackId: string,
  clip: Clip,
  edge: "start" | "end",
) {
  if (editorStore.project?.tracks.find((track) => track.id === trackId)?.locked) return;
  event.preventDefault();
  event.stopPropagation();
  // Keeps the click that follows the gesture on the handle, so releasing over
  // the lane does not seek or clear the selection.
  if (event.currentTarget instanceof HTMLElement && typeof event.pointerId === "number") {
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  const media = mediaStore.files.find((item) => item.id === clip.mediaId);
  const frameRate = editorStore.project?.frameRate ?? 30;
  resizeSession = {
    trackId,
    clipId: clip.id,
    startFrame: clip.startFrame,
    endFrame: clip.endFrame,
    originX: event.clientX,
    edge,
    mediaType: media?.type ?? "video",
    sourceDurationFrames: media
      && media.type !== "image"
      && typeof media.duration === "number"
      && Number.isFinite(media.duration)
      && media.duration > 0
      ? Math.max(1, Math.round(media.duration * frameRate))
      : undefined,
  };
  window.addEventListener("pointermove", resizeAtPointer);
  window.addEventListener("pointerup", finishResize);
  window.addEventListener("pointercancel", cancelResize);
}

function resizeAtPointer(event: PointerEvent) {
  if (!resizeSession) return;
  const track = tracks.value.find((item) => item.id === resizeSession?.trackId);
  if (!track || !track.clips.some((clip) => clip.id === resizeSession?.clipId)) {
    resizePreview.value = null;
    return;
  }
  const delta = Math.round((event.clientX - resizeSession.originX) / pixelsPerFrame.value);
  const startFrame = resizeSession.edge === "start"
    ? resizeSession.startFrame + delta
    : resizeSession.startFrame;
  const endFrame = resizeSession.edge === "end"
    ? resizeSession.endFrame + delta
    : resizeSession.endFrame;
  const snappedBoundary = resizeSession.edge === "start"
    ? editorStore.getResizeBoundaryFrame(resizeSession.trackId, resizeSession.clipId, startFrame)
    : editorStore.getResizeBoundaryFrame(resizeSession.trackId, resizeSession.clipId, endFrame);
  const boundary = constrainResizeBoundary(
    track,
    resizeSession.clipId,
    resizeSession.edge,
    snappedBoundary,
    resizeSession.mediaType,
    resizeSession.sourceDurationFrames,
  );
  resizePreview.value = {
    clipId: resizeSession.clipId,
    startFrame: resizeSession.edge === "start" ? boundary : startFrame,
    endFrame: resizeSession.edge === "end" ? boundary : endFrame,
  };
}

function finishResize() {
  stopResize(true);
}

function cancelResize() {
  stopResize(false);
}

function stopResize(commit = false) {
  const session = resizeSession;
  const preview = resizePreview.value;
  if (
    commit
    && session
    && preview
    && (preview.startFrame !== session.startFrame || preview.endFrame !== session.endFrame)
  ) {
    editorStore.resizeClip(
      session.trackId,
      session.clipId,
      preview.startFrame,
      preview.endFrame,
      session.mediaType,
      session.sourceDurationFrames,
    );
  }
  resizeSession = null;
  resizePreview.value = null;
  window.removeEventListener("pointermove", resizeAtPointer);
  window.removeEventListener("pointerup", finishResize);
  window.removeEventListener("pointercancel", cancelResize);
}

function clipStyle(clip: Clip) {
  const preview = resizePreview.value?.clipId === clip.id ? resizePreview.value : clip;
  return {
    left: `${preview.startFrame * pixelsPerFrame.value}px`,
    width: `${(preview.endFrame - preview.startFrame) * pixelsPerFrame.value}px`,
  };
}

function mediaName(mediaId: string): string {
  return mediaStore.files.find((item) => item.id === mediaId)?.name ?? "Missing media";
}

onBeforeUnmount(() => {
  stopResize();
  endDrag();
  endTrackDrag();
});
</script>

<template>
  <section
    class="flex h-full min-h-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
  >
    <div class="shrink-0 border-b border-zinc-800 px-3 py-2">
      <div class="flex min-h-7 items-center justify-between gap-3">
        <div class="mt-1 flex flex-wrap items-center gap-1">
          <button
            aria-label="Split selected clip"
            title="Split selected clip at the playhead"
            :disabled="!canEditSelectedClip"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
            @click="editorStore.splitSelectedClip"
          >
            <Scissors :size="14" />
          </button>
          <button
            aria-label="Split and delete left"
            title="Split and delete left"
            :disabled="!canEditSelectedClip"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
            @click="editorStore.splitDeleteLeft"
          >
            <ArrowRightToLine :size="14" />
          </button>
          <button
            aria-label="Split and delete right"
            title="Split and delete right"
            :disabled="!canEditSelectedClip"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
            @click="editorStore.splitDeleteRight"
          >
            <ArrowLeftToLine :size="14" />
          </button>
          <button
            aria-label="Duplicate selected clip"
            title="Duplicate selected clip"
            :disabled="!canEditSelectedClip"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
            @click="editorStore.duplicateSelectedClip"
          >
            <Copy :size="14" />
          </button>
          <button
            aria-label="Delete selected clip"
            title="Delete selected clip"
            :disabled="!canEditSelectedClip"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
            @click="editorStore.deleteSelectedClip"
          >
            <Trash2 :size="14" />
          </button>
          <button
            aria-label="Toggle snapping"
            :title="`Snapping ${editorStore.snappingEnabled ? 'on' : 'off'}`"
            :aria-pressed="editorStore.snappingEnabled"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800"
            :class="editorStore.snappingEnabled ? 'bg-zinc-700/50' : ''"
            @click="editorStore.setSnappingEnabled(!editorStore.snappingEnabled)"
          >
            <Magnet :size="14" />
          </button>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <button
            aria-label="Undo"
            title="Undo"
            :disabled="!editorStore.canUndo"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
            @click="editorStore.undo"
          >
            <Undo2 :size="14" />
          </button>
          <button
            aria-label="Redo"
            title="Redo"
            :disabled="!editorStore.canRedo"
            class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
            @click="editorStore.redo"
          >
            <Redo2 :size="14" />
          </button>
          <div class="flex items-center gap-1">
            <button
              aria-label="Zoom out"
              title="Zoom out"
              :disabled="editorStore.zoom <= 0.25"
              class="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
              @click="adjustZoom(-0.25)"
            >
              <Minus :size="14" />
            </button>
            <input
              aria-label="Timeline zoom"
              type="range"
              min="25"
              max="400"
              step="1"
              :value="Math.round(editorStore.zoom * 100)"
              class="w-24 accent-emerald-400"
              @input="setZoom"
            />
            <button
              aria-label="Zoom in"
              title="Zoom in"
              :disabled="editorStore.zoom >= 4"
              class="rounded p-1 text-zinc-400 hover:bg-zinc-800 disabled:opacity-40"
              @click="adjustZoom(0.25)"
            >
              <Plus :size="14" />
            </button>
            <span class="w-9 text-right text-[10px] text-zinc-400">
              {{ Math.round(editorStore.zoom * 100) }}%
            </span>
          </div>
        </div>
      </div>
    </div>

    <div
      ref="timelineViewport"
      data-testid="timeline-viewport"
      class="min-h-0 flex-1 overflow-auto"
    >
      <div class="min-w-max">
        <div class="sticky top-0 z-30 flex h-8 border-b border-zinc-800 bg-zinc-900">
          <div
            data-testid="timeline-ruler-gutter"
            class="sticky left-0 z-40 w-64 shrink-0 cursor-pointer border-r border-zinc-800 bg-zinc-900"
            aria-label="Seek to beginning of visible timeline"
            @click="seekToVisibleStart"
          />
          <div
            data-testid="timeline-ruler"
            class="relative shrink-0 cursor-crosshair"
            :style="{ width: `${timelineWidth}px` }"
            @click="seekFromPointer"
          >
            <div
              class="pointer-events-none absolute inset-y-0 z-40 w-0.5 bg-rose-500"
              :style="{ left: `${playheadLeft}px` }"
              data-testid="timeline-playhead"
            >
              <span class="playhead-handle absolute -left-1.25 top-0 h-3.5 w-3 bg-rose-500" />
            </div>
            <div
              v-for="tick in rulerTicks"
              :key="tick"
              data-testid="timeline-ruler-tick"
              :data-second="tick"
              class="absolute inset-y-0 border-l border-zinc-800"
              :style="{ left: `${tick * pixelsPerSecond}px` }"
            >
              <span class="absolute left-1 top-1 text-[9px] text-zinc-500">{{ formatTick(tick) }}</span>
            </div>
          </div>
        </div>

        <div v-if="tracks.length === 0" class="flex h-12 border-b border-zinc-800">
          <div
            class="sticky left-0 z-20 flex w-64 shrink-0 items-center border-r border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-500"
          >
            Tracks
          </div>
          <div
            data-testid="timeline-empty-lane"
            aria-label="Timeline drop area"
            class="relative isolate flex h-full shrink-0 items-center border-r border-zinc-800 bg-zinc-900/50 px-3 text-[11px] text-zinc-600"
            :style="{ width: `${timelineWidth}px` }"
            @click="seekFromPointer"
            @dragover="handleDragOver"
            @dragleave="clearGhostWhenLeaving"
            @drop="handleDrop($event)"
          >
            Drop media here to create a track
            <div
              v-if="dragGhost?.trackId === null"
              data-testid="timeline-drag-ghost"
              class="pointer-events-none absolute bottom-1 top-1 z-20 overflow-hidden truncate rounded border border-dashed border-emerald-300 bg-emerald-500/40 px-2 py-1 text-[10px] text-emerald-50"
              :style="{ left: `${dragGhost.startFrame * pixelsPerFrame}px`, width: `${dragGhost.duration * pixelsPerFrame}px` }"
            >
              {{ dragGhost.label }}
            </div>
            <div
              v-if="editorStore.project"
              class="pointer-events-none absolute inset-y-0 z-40 w-0.5 bg-rose-500"
              :style="{ left: `${playheadLeft}px` }"
              data-testid="timeline-playhead"
            />
          </div>
        </div>

        <div
          v-for="track in tracks"
          :key="track.id"
          :data-testid="`timeline-track-row-${track.id}`"
          class="flex h-12 border-b border-zinc-800"
          :class="dragOverTrackId === track.id ? 'bg-emerald-500/10 ring-1 ring-inset ring-emerald-400/50' : ''"
          @dragover="trackDragOver($event, track)"
          @dragleave="trackDragLeave($event, track)"
          @drop.stop="dropTrack($event, track)"
        >
          <div
            class="sticky left-0 z-20 flex w-64 shrink-0 items-center gap-1 border-r border-zinc-800 bg-zinc-900 px-2"
          >
            <component
              :is="track.type === 'audio' ? Music2 : track.type === 'text' ? Type : Video"
              :size="15"
              class="shrink-0 text-zinc-500"
            />
            <button
              :aria-label="`Reorder ${track.name}`"
              title="Drag to reorder track"
              draggable="true"
              class="shrink-0 cursor-grab rounded p-1 text-zinc-500 hover:bg-zinc-800 active:cursor-grabbing"
              @dragstart="startTrackDrag($event, track)"
              @dragend="endTrackDrag"
              @click.stop
            >
              <GripVertical :size="13" />
            </button>
            <input
              v-if="editingTrackId === track.id"
              v-model="trackNameDraft"
              aria-label="Track name"
              class="min-w-0 flex-1 rounded bg-zinc-800 px-1 text-[10px] text-zinc-200 outline-none"
              @keydown.enter="commitRename(track)"
              @keydown.esc="editingTrackId = ''"
              @blur="commitRename(track)"
              @click.stop
            />
            <button
              v-else
              class="min-w-0 flex-1 truncate text-left text-[11px] text-zinc-300"
              :aria-label="`Track name: ${track.name}`"
              @click="selectTrack(track)"
              @dblclick.stop="beginRename(track)"
            >
              {{ track.name }}
            </button>
            <div class="flex shrink-0 items-center gap-px">
              <button
                :aria-label="`${track.locked ? 'Unlock' : 'Lock'} ${track.name}`"
                :title="`${track.locked ? 'Unlock' : 'Lock'} track`"
                :aria-pressed="track.locked"
                class="rounded p-1 text-zinc-500 hover:bg-zinc-800"
                @click.stop="editorStore.setTrackLocked(track.id, !track.locked)"
              >
                <Lock v-if="track.locked" :size="13" />
                <Unlock v-else :size="13" />
              </button>
              <button
                :aria-label="`${track.visible ? 'Hide' : 'Show'} ${track.name}`"
                :title="`${track.visible ? 'Hide' : 'Show'} track`"
                :aria-pressed="track.visible"
                class="rounded p-1 text-zinc-500 hover:bg-zinc-800"
                @click.stop="editorStore.setTrackVisible(track.id, !track.visible)"
              >
                <Eye v-if="track.visible" :size="13" />
                <EyeOff v-else :size="13" />
              </button>
            </div>
          </div>

          <div
            class="relative isolate h-full shrink-0 bg-zinc-900/50"
            :style="{ width: `${timelineWidth}px` }"
            :aria-label="`${track.name} timeline`"
            :data-testid="`timeline-lane-${track.id}`"
            @click="seekFromPointer"
            @dragover="handleDragOver($event, track)"
            @dragleave="clearGhostWhenLeaving"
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
              v-if="dragGhost?.trackId === track.id"
              data-testid="timeline-drag-ghost"
              class="pointer-events-none absolute bottom-1 top-1 z-20 overflow-hidden truncate rounded border border-dashed border-emerald-300 bg-emerald-500/40 px-2 py-1 text-[10px] text-emerald-50"
              :style="{ left: `${dragGhost.startFrame * pixelsPerFrame}px`, width: `${dragGhost.duration * pixelsPerFrame}px` }"
            >
              {{ dragGhost.label }}
            </div>
            <div
              v-for="clip in track.clips"
              :key="clip.id"
              :aria-label="`${mediaName(clip.mediaId)} clip`"
              :aria-pressed="editorStore.selectedElement?.type === 'clip' && editorStore.selectedElement.element.id === clip.id"
              :draggable="!track.locked"
              class="absolute bottom-1 top-1 z-10 overflow-hidden rounded border border-emerald-400/50 bg-emerald-500/25 text-left text-[10px] text-emerald-200"
              :class="[
                editorStore.selectedElement?.type === 'clip' && editorStore.selectedElement.element.id === clip.id ? 'ring-1 ring-emerald-300' : '',
                draggedClipId === clip.id ? 'opacity-40' : '',
              ]"
              :style="clipStyle(clip)"
              @click.stop="selectClipAtPointer($event, clip)"
              @dragstart="startDrag($event, track.id, clip)"
              @dragend="endDrag"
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
              class="pointer-events-none absolute inset-y-0 z-40 w-0.5 bg-rose-500"
              :style="{ left: `${playheadLeft}px` }"
              data-testid="timeline-playhead"
            />
            <div
              v-if="track.locked || !track.visible"
              :data-testid="`track-state-overlay-${track.id}`"
              :data-state="track.locked && !track.visible ? 'locked-hidden' : track.locked ? 'locked' : 'hidden'"
              :class="track.locked && !track.visible
                ? 'bg-zinc-950/60'
                : track.locked
                  ? 'bg-zinc-950/25'
                  : 'bg-zinc-950/45'"
              class="pointer-events-none absolute inset-0 z-30"
              aria-hidden="true"
            />
          </div>
        </div>

        <div v-if="tracks.length > 0" class="flex h-12 border-b border-zinc-800">
          <div
            class="sticky left-0 z-20 flex w-64 shrink-0 items-center border-r border-zinc-800 bg-zinc-900 px-2 text-[11px] text-zinc-500"
          >
            New track
          </div>
          <div
            data-testid="timeline-new-track-lane"
            aria-label="Create track drop area"
            class="relative isolate flex h-full shrink-0 items-center border-r border-zinc-800 bg-zinc-900/50 px-3 text-[11px] text-zinc-600"
            :style="{ width: `${timelineWidth}px` }"
            @dragover="handleDragOver"
            @dragleave="clearGhostWhenLeaving"
            @drop="handleDrop($event)"
          >
            Drop media or clips here to create a track
            <div
              v-if="dragGhost?.trackId === null"
              data-testid="timeline-drag-ghost"
              class="pointer-events-none absolute bottom-1 top-1 z-20 overflow-hidden truncate rounded border border-dashed border-emerald-300 bg-emerald-500/40 px-2 py-1 text-[10px] text-emerald-50"
              :style="{ left: `${dragGhost.startFrame * pixelsPerFrame}px`, width: `${dragGhost.duration * pixelsPerFrame}px` }"
            >
              {{ dragGhost.label }}
            </div>
            <div
              class="pointer-events-none absolute inset-y-0 z-40 w-0.5 bg-rose-500"
              :style="{ left: `${playheadLeft}px` }"
              data-testid="timeline-playhead"
            />
          </div>
        </div>
      </div>
    </div>

  </section>
</template>

<style scoped>
.playhead-handle {
  clip-path: polygon(0 0, 100% 0, 100% 60%, 50% 100%, 0 60%);
}
</style>
