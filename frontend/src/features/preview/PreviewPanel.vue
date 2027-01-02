<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type ComponentPublicInstance,
} from "vue";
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
  repeatedTime,
  sourceTimeAtFrame,
  type ActiveClip,
} from "@/features/preview/preview.controller";
import {
  rotatedExtents,
  snapAngle,
  snapToFrame,
} from "@/features/preview/canvas-snapping";
import { useShortcutActions, useShortcutsStore } from "@/features/shortcuts/shortcuts.store";
import TextCanvas from "@/features/text/TextCanvas.vue";
import { layoutText } from "@/features/text/text-drawing";
import { evaluateClipTransform } from "@/features/preview/clip-properties";
import { useEditorStore } from "@/shared/stores/editor";
import type { ClipTransform, MediaFile } from "@/shared/types";

interface ScheduledClip extends ActiveClip {
  /** Absent for text. */
  media?: MediaFile;
  layer: number;
  transform: ClipTransform;
}

interface ScheduledAudioClip extends ActiveClip {
  media: MediaFile;
  layer: number;
}

type CanvasGestureMode = "move" | "scale" | "rotate";

interface CanvasGesture {
  clipId: string;
  mode: CanvasGestureMode;
  startX: number;
  startY: number;
  startAngle: number;
  startDistance: number;
  startTransform: ClipTransform;
  transform: ClipTransform;
  changed: boolean;
}

const editorStore = useEditorStore();
const mediaStore = useMediaStore();
const mediaElements = new Map<string, HTMLMediaElement>();
const frameViewportElement = ref<HTMLElement | null>(null);
const frameElement = ref<HTMLElement | null>(null);
const frameSize = ref({ width: 0, height: 0, left: 0, top: 0 });
const viewportSize = ref({ width: 0, height: 0 });
const naturalDimensions = ref<Record<string, { width: number; height: number }>>({});
const gesture = ref<CanvasGesture | null>(null);
const snapGuides = ref<{ x: number | null; y: number | null }>({ x: null, y: null });
const shortcutsStore = useShortcutsStore();
const framePresets = [
  { id: "16:9", width: 1920, height: 1080 },
  { id: "9:16", width: 1080, height: 1920 },
  { id: "1:1", width: 1080, height: 1080 },
  { id: "4:3", width: 1440, height: 1080 },
] as const;
const endFrame = computed(() => projectEndFrame(editorStore.project));
const framePreset = ref<string>("16:9");
const customWidth = ref(1920);
const customHeight = ref(1080);
const selectedClipId = computed(() =>
  editorStore.selectedElement?.type === "clip"
    ? editorStore.selectedElement.element.id
    : null,
);
const visualLayers = computed(() => activeClipsAtFrame(
  editorStore.project,
  editorStore.previewFrame,
  ["video", "text"],
).flatMap((active, layer): ScheduledClip[] => {
  const media = mediaStore.files.find((item) => item.id === active.clip.mediaId);
  if (!active.clip.text && (!media || media.type === "audio")) return [];
  return [{
    ...active,
    media,
    layer,
    transform: evaluateClipTransform(active.clip, editorStore.previewFrame),
  }];
}));
const selectedVisualLayer = computed(() =>
  visualLayers.value.find((layer) => layer.clip.id === selectedClipId.value) ?? null,
);
const selectedGeometry = computed(() =>
  selectedVisualLayer.value ? getSelectionGeometry(selectedVisualLayer.value) : null,
);
const frameStyle = computed(() => {
  const width = editorStore.project?.width ?? 1920;
  const height = editorStore.project?.height ?? 1080;
  const availableWidth = viewportSize.value.width || width;
  const availableHeight = viewportSize.value.height || height;
  const scale = Math.min(availableWidth / width, availableHeight / height);
  return { width: `${width * scale}px`, height: `${height * scale}px` };
});
const audioClips = computed(() => activeClipsAtFrame(
  editorStore.project,
  editorStore.previewFrame,
  "audio",
).flatMap((active): ScheduledAudioClip[] => {
  const media = mediaStore.files.find((item) => item.id === active.clip.mediaId);
  return media?.type === "audio" ? [{ ...active, media, layer: 0 }] : [];
}));

watch(
  () => [editorStore.project?.width, editorStore.project?.height] as const,
  ([width, height]) => {
    if (width) customWidth.value = width;
    if (height) customHeight.value = height;
    const match = framePresets.find((preset) => preset.width === width && preset.height === height);
    framePreset.value = match?.id ?? "custom";
    void nextTick(updateFrameSize);
  },
  { immediate: true },
);

function updateFrameSize() {
  const viewport = frameViewportElement.value?.getBoundingClientRect();
  if (viewport) {
    viewportSize.value = { width: viewport.width, height: viewport.height };
  }
  void nextTick(() => {
    const frame = frameElement.value?.getBoundingClientRect();
    if (frame) {
      frameSize.value = { width: frame.width, height: frame.height, left: frame.left, top: frame.top };
    }
  });
}

let resizeObserver: ResizeObserver | null = null;
onMounted(() => {
  updateFrameSize();
  window.addEventListener("resize", updateFrameSize);
  if (typeof ResizeObserver !== "undefined" && frameViewportElement.value) {
    resizeObserver = new ResizeObserver(updateFrameSize);
    resizeObserver.observe(frameViewportElement.value);
  }
});

function changeFramePreset(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLSelectElement)) return;
  if (input.value === "custom") {
    framePreset.value = "custom";
    return;
  }
  const preset = framePresets.find((item) => item.id === input.value);
  if (preset) {
    framePreset.value = preset.id;
    editorStore.setProjectDimensions(preset.width, preset.height);
  }
}

function applyCustomDimensions() {
  const width = Number(customWidth.value);
  const height = Number(customHeight.value);
  if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
    customWidth.value = editorStore.project?.width ?? 1920;
    customHeight.value = editorStore.project?.height ?? 1080;
    return;
  }
  editorStore.setProjectDimensions(width, height);
}

function effectiveFrameSize() {
  const project = editorStore.project;
  return {
    width: frameSize.value.width || project?.width || 1920,
    height: frameSize.value.height || project?.height || 1080,
    left: frameSize.value.left,
    top: frameSize.value.top,
  };
}

function layerTransform(layer: ScheduledClip): ClipTransform {
  return gesture.value?.clipId === layer.clip.id ? gesture.value.transform : layer.transform;
}

function mediaBox(layer: ScheduledClip) {
  const project = editorStore.project;
  const frame = effectiveFrameSize();
  const frameScale = frame.width / (project?.width ?? frame.width);
  if (layer.clip.text) {
    const { width, height } = layoutText(layer.clip.text);
    return { width: width * frameScale, height: height * frameScale, frameScale };
  }
  const crop = layer.clip.crop;
  const dimensions = naturalDimensions.value[layer.clip.id]
    ?? (layer.media?.width && layer.media.height
      ? { width: layer.media.width, height: layer.media.height }
      : null);
  const sourceWidth = (dimensions?.width ?? project?.width ?? frame.width)
    * (crop ? (100 - crop.left - crop.right) / 100 : 1);
  const sourceHeight = (dimensions?.height ?? project?.height ?? frame.height)
    * (crop ? (100 - crop.top - crop.bottom) / 100 : 1);
  const fit = Math.min(frame.width / sourceWidth, frame.height / sourceHeight);
  return {
    width: sourceWidth * fit,
    height: sourceHeight * fit,
    frameScale,
  };
}

function layerStyle(layer: ScheduledClip) {
  const box = mediaBox(layer);
  const transform = layerTransform(layer);
  return {
    width: `${box.width}px`,
    height: `${box.height}px`,
    zIndex: layer.layer + 1,
    opacity: transform.opacity / 100,
    transform: `translate(-50%, -50%) translate(${transform.positionX * box.frameScale}px, ${transform.positionY * box.frameScale}px) rotate(${transform.rotation}deg) scale(${transform.scale / 100})`,
  };
}

/** Places the whole picture so that only its uncropped part fills the layer. */
function cropStyle(layer: ScheduledClip) {
  const crop = layer.clip.crop;
  if (!crop) return { inset: "0", width: "100%", height: "100%" };
  const visibleWidth = 100 - crop.left - crop.right;
  const visibleHeight = 100 - crop.top - crop.bottom;
  return {
    left: `${-crop.left / visibleWidth * 100}%`,
    top: `${-crop.top / visibleHeight * 100}%`,
    width: `${10000 / visibleWidth}%`,
    height: `${10000 / visibleHeight}%`,
  };
}

function textPixelRatio(layer: ScheduledClip): number {
  const scale = layerTransform(layer).scale / 100;
  const ratio = mediaBox(layer).frameScale * scale * (window.devicePixelRatio || 1);
  // Steps avoid redrawing the text on every frame of a zoom.
  return Math.min(4, Math.max(0.25, 2 ** Math.ceil(Math.log2(ratio))));
}

function selectionStyle(layer: ScheduledClip) {
  return { ...layerStyle(layer), opacity: 1 };
}

interface HandlePosition {
  id: string;
  x: number;
  y: number;
}

interface SelectionGeometry {
  corners: HandlePosition[];
  rotation: HandlePosition;
}

function getSelectionGeometry(layer: ScheduledClip): SelectionGeometry {
  const box = mediaBox(layer);
  const transform = layerTransform(layer);
  const frame = effectiveFrameSize();
  const project = editorStore.project;
  const centerX = frame.width / 2
    + transform.positionX * frame.width / (project?.width ?? frame.width);
  const centerY = frame.height / 2
    + transform.positionY * frame.height / (project?.height ?? frame.height);
  const halfWidth = box.width * transform.scale / 200;
  const halfHeight = box.height * transform.scale / 200;
  const angle = transform.rotation * Math.PI / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const corners = [
    { id: "nw", x: -halfWidth, y: -halfHeight },
    { id: "ne", x: halfWidth, y: -halfHeight },
    { id: "sw", x: -halfWidth, y: halfHeight },
    { id: "se", x: halfWidth, y: halfHeight },
  ].map(({ id, x, y }) => ({
    id,
    x: centerX + x * cosine - y * sine,
    y: centerY + x * sine + y * cosine,
  }));
  const rotationDistance = halfHeight + 20;
  return {
    corners,
    rotation: {
      id: "rotate",
      x: centerX + rotationDistance * sine,
      y: centerY - rotationDistance * cosine,
    },
  };
}

function handleStyle(position: HandlePosition) {
  return {
    left: `${position.x}px`,
    top: `${position.y}px`,
    transform: "translate(-50%, -50%)",
  };
}

function pointerPosition(event: PointerEvent) {
  updateFrameSize();
  const frame = effectiveFrameSize();
  return { x: event.clientX - frame.left, y: event.clientY - frame.top, frame };
}

function beginGesture(
  event: PointerEvent,
  layer: ScheduledClip,
  mode: CanvasGestureMode,
) {
  if (event.button !== 0) return;
  event.preventDefault();
  if (editorStore.playing) editorStore.playing = false;
  editorStore.selectClip(layer.clip.id);
  if (layer.track.locked) return;

  const transform = layerTransform(layer);
  const point = pointerPosition(event);
  const project = editorStore.project;
  const centerX = point.frame.width / 2
    + transform.positionX * point.frame.width / (project?.width ?? point.frame.width);
  const centerY = point.frame.height / 2
    + transform.positionY * point.frame.height / (project?.height ?? point.frame.height);
  gesture.value = {
    clipId: layer.clip.id,
    mode,
    startX: event.clientX,
    startY: event.clientY,
    startAngle: Math.atan2(point.y - centerY, point.x - centerX),
    startDistance: Math.hypot(point.x - centerX, point.y - centerY),
    startTransform: { ...transform },
    transform: { ...transform },
    changed: false,
  };
  window.addEventListener("pointermove", updateGesture);
  window.addEventListener("pointerup", finishGesture);
  window.addEventListener("pointercancel", cancelGesture);
}

function onLayerPointerDown(event: PointerEvent, layer: ScheduledClip) {
  beginGesture(event, layer, "move");
}

function onHandlePointerDown(
  event: PointerEvent,
  layer: ScheduledClip,
  mode: Exclude<CanvasGestureMode, "move">,
) {
  beginGesture(event, layer, mode);
}

function updateGesture(event: PointerEvent) {
  updateFrameSize();
  const active = gesture.value;
  if (!active) return;
  const next = { ...active.startTransform };
  if (active.mode === "move") {
    const project = editorStore.project;
    const frame = effectiveFrameSize();
    next.positionX += (event.clientX - active.startX) * (project?.width ?? frame.width) / frame.width;
    next.positionY += (event.clientY - active.startY) * (project?.height ?? frame.height) / frame.height;
    snapPosition(active.clipId, next);
  } else {
    const point = pointerPosition(event);
    const project = editorStore.project;
    const frameScaleX = point.frame.width / (project?.width ?? point.frame.width);
    const frameScaleY = point.frame.height / (project?.height ?? point.frame.height);
    const centerX = point.frame.width / 2 + active.startTransform.positionX * frameScaleX;
    const centerY = point.frame.height / 2 + active.startTransform.positionY * frameScaleY;
    const angle = Math.atan2(point.y - centerY, point.x - centerX);
    if (active.mode === "rotate") {
      const turn = ((angle - active.startAngle) * 180 / Math.PI + 540) % 360 - 180;
      next.rotation = active.startTransform.rotation + turn;
      if (event.ctrlKey || event.metaKey) next.rotation = snapAngle(next.rotation);
    } else if (active.startDistance > 0) {
      const distance = Math.hypot(point.x - centerX, point.y - centerY);
      next.scale = Math.max(0.01, active.startTransform.scale * distance / active.startDistance);
    }
  }
  for (const key of Object.keys(next) as Array<keyof ClipTransform>) {
    next[key] = Math.round(next[key] * 100) / 100 + 0;
  }
  const changed = Object.keys(next).some(
    (key) => next[key as keyof ClipTransform] !== active.startTransform[key as keyof ClipTransform],
  );
  gesture.value = { ...active, transform: next, changed };
}

function snapPosition(clipId: string, transform: ClipTransform) {
  const layer = visualLayers.value.find((item) => item.clip.id === clipId);
  if (!layer) return;
  const frame = effectiveFrameSize();
  const { width, height, frameScale } = mediaBox(layer);
  const result = snapToFrame(
    {
      centerX: frame.width / 2 + transform.positionX * frameScale,
      centerY: frame.height / 2 + transform.positionY * frameScale,
      ...rotatedExtents(
        width * transform.scale / 200,
        height * transform.scale / 200,
        transform.rotation,
      ),
    },
    frame,
  );
  transform.positionX += result.offsetX / frameScale;
  transform.positionY += result.offsetY / frameScale;
  snapGuides.value = { x: result.guideX, y: result.guideY };
}

function removeGestureListeners() {
  snapGuides.value = { x: null, y: null };
  window.removeEventListener("pointermove", updateGesture);
  window.removeEventListener("pointerup", finishGesture);
  window.removeEventListener("pointercancel", cancelGesture);
}

function finishGesture() {
  const active = gesture.value;
  removeGestureListeners();
  gesture.value = null;
  if (active?.changed) editorStore.commitCanvasTransform(active.clipId, active.transform);
}

function cancelGesture() {
  removeGestureListeners();
  gesture.value = null;
}

function deselectCanvas() {
  if (!gesture.value) editorStore.selectClip(null);
}

function rememberMediaDimensions(clipId: string, width: number, height: number) {
  // Template refs call this on every render, so writing unchanged dimensions
  // would schedule another render and recurse until Vue aborts the flush.
  const known = naturalDimensions.value[clipId];
  if (known?.width === width && known.height === height) return;
  if (width > 0 && height > 0) {
    naturalDimensions.value = {
      ...naturalDimensions.value,
      [clipId]: { width, height },
    };
  }
}

function rememberImageDimensions(clipId: string, event: Event) {
  const image = event.target;
  if (image instanceof HTMLImageElement) {
    rememberMediaDimensions(clipId, image.naturalWidth, image.naturalHeight);
  }
}

function onVideoMetadata(clipId: string) {
  const video = mediaElements.get(clipId);
  if (video instanceof HTMLVideoElement) {
    rememberMediaDimensions(clipId, video.videoWidth, video.videoHeight);
  }
  syncMediaElements();
}

function setMediaElement(
  clipId: string,
  element: Element | ComponentPublicInstance | null,
) {
  if (element instanceof HTMLMediaElement) {
    mediaElements.set(clipId, element);
    if (element instanceof HTMLVideoElement) {
      rememberMediaDimensions(clipId, element.videoWidth, element.videoHeight);
    }
  } else {
    mediaElements.delete(clipId);
  }
}

function syncMediaElements() {
  const active = [...visualLayers.value, ...audioClips.value]
    .flatMap(({ clip, track, media }) =>
      media?.type === "video" || media?.type === "audio" ? [{ clip, track, media }] : []);
  const activeIds = new Set(active.map((item) => item.clip.id));
  const frameRate = editorStore.project?.frameRate ?? 30;

  for (const item of active) {
    const element = mediaElements.get(item.clip.id);
    if (!element) continue;
    const clipTime = sourceTimeAtFrame(item.clip, editorStore.previewFrame, frameRate);
    if (clipTime === null) continue;
    const sourceTime = repeatedTime(clipTime, item.media);
    let drift = Math.abs(element.currentTime - sourceTime);
    // The end of a repeating animation is right next to its beginning.
    if (item.media.loops && item.media.duration) {
      drift = Math.min(drift, Math.abs(item.media.duration - drift));
    }

    element.muted = item.track.muted;
    if (typeof item.clip.volume === "number" && Number.isFinite(item.clip.volume)) {
      element.volume = Math.min(1, Math.max(0, item.clip.volume));
    }

    if (!editorStore.playing || element.paused || drift > 0.15) {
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
    editorStore.previewFrame,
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

function goToEnd() {
  editorStore.playing = false;
  editorStore.seekToFrame(endFrame.value);
}

const oneSecond = () => Math.round(editorStore.project?.frameRate ?? 30);
useShortcutActions({
  "play-pause": togglePlayback,
  "previous-frame": () => stepFrame(-1),
  "next-frame": () => stepFrame(1),
  "back-second": () => stepFrame(-oneSecond()),
  "forward-second": () => stepFrame(oneSecond()),
  "go-to-start": goToStart,
  "go-to-end": goToEnd,
});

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
  resizeObserver?.disconnect();
  window.removeEventListener("resize", updateFrameSize);
  cancelGesture();
});

function messageFor(error: unknown): string {
  return error instanceof Error ? error.message : "An unexpected media error occurred.";
}
</script>

<template>
  <section
    class="flex h-full min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 text-zinc-400"
  >
    <header class="flex h-10.5 shrink-0 items-center justify-between gap-2 px-3.5">
      <div class="flex items-center gap-2">
        <Monitor :size="16" class="text-emerald-400" />
        <h2 class="text-sm font-semibold text-zinc-200">Preview</h2>
      </div>
      <div class="flex min-w-0 items-center gap-1.5">
        <label class="sr-only" for="project-frame-ratio">Project frame ratio</label>
        <select
          id="project-frame-ratio"
          aria-label="Project frame ratio"
          :value="framePreset"
          class="max-w-24 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
          @change="changeFramePreset"
        >
          <option v-for="preset in framePresets" :key="preset.id" :value="preset.id">
            {{ preset.id }}
          </option>
          <option value="custom">Custom</option>
        </select>
        <template v-if="framePreset === 'custom'">
          <input
            v-model.number="customWidth"
            aria-label="Custom frame width"
            type="number"
            min="1"
            class="w-16 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
            @change="applyCustomDimensions"
          />
          <span class="text-[10px] text-zinc-500">×</span>
          <input
            v-model.number="customHeight"
            aria-label="Custom frame height"
            type="number"
            min="1"
            class="w-16 rounded border border-zinc-700 bg-zinc-950 px-1.5 py-1 text-[11px] text-zinc-200"
            @change="applyCustomDimensions"
          />
        </template>
      </div>
    </header>

    <div
      class="flex min-h-0 flex-1 items-center justify-center bg-zinc-800 px-8 py-7"
      @pointerdown.self="deselectCanvas"
    >
      <div
        ref="frameViewportElement"
        data-testid="preview-frame-viewport"
        class="flex h-full w-full items-center justify-center"
        @pointerdown.self="deselectCanvas"
      >
        <div class="relative shrink-0">
          <div
            ref="frameElement"
            data-testid="project-frame"
            class="relative overflow-hidden bg-black outline outline-zinc-700"
            @pointerdown.self="deselectCanvas"
            :style="frameStyle"
          >
            <template v-for="layer in visualLayers" :key="layer.clip.id">
              <div
                class="absolute left-1/2 top-1/2 block cursor-move touch-none"
                :data-testid="`visual-layer-${layer.clip.id}`"
                :style="layerStyle(layer)"
                @pointerdown.stop="onLayerPointerDown($event, layer)"
              >
                <TextCanvas
                  v-if="layer.clip.text"
                  :text="layer.clip.text"
                  :pixel-ratio="textPixelRatio(layer)"
                  class="block size-full"
                />
                <div v-else-if="layer.media" class="relative size-full overflow-hidden">
                  <img
                    v-if="layer.media.type === 'image'"
                    :src="layer.media.src"
                    :alt="layer.media.name"
                    class="absolute max-w-none select-none object-fill"
                    :style="cropStyle(layer)"
                    draggable="false"
                    @load="rememberImageDimensions(layer.clip.id, $event)"
                  />
                  <video
                    v-else
                    :ref="(element) => setMediaElement(layer.clip.id, element)"
                    :src="layer.media.src"
                    :muted="layer.track.muted"
                    :loop="layer.media.loops"
                    playsinline
                    preload="auto"
                    class="absolute max-w-none object-fill"
                    :style="cropStyle(layer)"
                    @loadedmetadata="onVideoMetadata(layer.clip.id)"
                  />
                </div>
              </div>
            </template>
          </div>
          <div
            v-if="snapGuides.x !== null"
            data-testid="snap-guide-x"
            class="pointer-events-none absolute inset-y-0 z-10 w-px -translate-x-1/2 bg-sky-400"
            :style="{ left: `${snapGuides.x}px` }"
          />
          <div
            v-if="snapGuides.y !== null"
            data-testid="snap-guide-y"
            class="pointer-events-none absolute inset-x-0 z-10 h-px -translate-y-1/2 bg-sky-400"
            :style="{ top: `${snapGuides.y}px` }"
          />
          <div
            v-if="selectedVisualLayer && selectedGeometry"
            class="pointer-events-none absolute inset-0"
            :style="{ zIndex: 20 }"
            data-testid="selection-controls"
          >
            <div
              class="absolute left-1/2 top-1/2 border border-dashed border-emerald-300"
              :style="selectionStyle(selectedVisualLayer)"
              data-testid="selected-clip-outline"
            />
            <template v-if="!selectedVisualLayer.track.locked">
              <button
                v-for="corner in selectedGeometry.corners"
                :key="corner.id"
                :aria-label="`Scale clip from ${corner.id} corner`"
                title="Scale clip"
                class="pointer-events-auto absolute size-3 rounded-sm border border-zinc-950 bg-emerald-300"
                :style="handleStyle(corner)"
                @pointerdown.stop="onHandlePointerDown($event, selectedVisualLayer, 'scale')"
              />
              <button
                aria-label="Rotate selected clip"
                title="Rotate clip (hold Ctrl for 15° steps)"
                class="pointer-events-auto absolute size-3 rounded-full border-2 border-emerald-300 bg-zinc-950"
                :style="handleStyle(selectedGeometry.rotation)"
                @pointerdown.stop="onHandlePointerDown($event, selectedVisualLayer, 'rotate')"
              />
            </template>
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
          :title="shortcutsStore.hint('Go to start', 'go-to-start')"
          @click="goToStart"
        >
          <SkipBack :size="17" />
        </button>
        <button
          :aria-label="editorStore.playing ? 'Pause' : 'Play'"
          class="flex size-8.5 items-center justify-center rounded-full bg-emerald-400 text-zinc-950 transition hover:scale-105 hover:bg-emerald-300"
          :title="shortcutsStore.hint('Play / pause', 'play-pause')"
          @click="togglePlayback"
        >
          <Pause v-if="editorStore.playing" :size="18" fill="currentColor" />
          <Play v-else :size="18" fill="currentColor" />
        </button>
        <button
          aria-label="Next frame"
          class="flex size-7.5 items-center justify-center rounded-md transition hover:bg-zinc-800 hover:text-zinc-100"
          :title="shortcutsStore.hint('Next frame', 'next-frame')"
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
