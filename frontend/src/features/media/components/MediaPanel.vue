<script setup lang="ts">
import { onMounted, ref } from "vue";
import { Film, FolderOpen, Type, Upload } from "@lucide/vue";

import MediaLibrary from "./MediaLibrary.vue";
import TextPresets from "@/features/text/TextPresets.vue";
import { useMediaStore } from "@/features/media/stores/media.store.ts";
import { useEditorStore } from "@/shared/stores/editor";

const activeTab = ref("media");
const isDragging = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);
const mediaStore = useMediaStore();
const editorStore = useEditorStore();

const tabs = [
  { id: "media", label: "Media", icon: Film },
  { id: "text", label: "Text", icon: Type },
  { id: "files", label: "Files", icon: FolderOpen },
];

onMounted(() => {
  void mediaStore.loadFiles();
});

async function handleDrop(event: DragEvent) {
  isDragging.value = false;

  const files = event.dataTransfer?.files;
  if (!files?.length) return;

  await importFiles(files);
}

async function handleFileSelection(event: Event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  if (input.files?.length) await importFiles(input.files);
  input.value = "";
}

async function importFiles(files: FileList | File[]) {
  try {
    const result = await mediaStore.addFiles(files);

    if (result.added > 0) {
      console.log(`Added ${result.added} valid media file${result.added === 1 ? "" : "s"}.`);
    }
    if (result.invalid > 0) {
      console.log(`Skipped ${result.invalid} invalid file${result.invalid === 1 ? "" : "s"}.`);
    }
    if (result.duplicates > 0) {
      console.log(`Skipped ${result.duplicates} duplicate file${result.duplicates === 1 ? "" : "s"}.`);
    }
  } catch (error) {
    console.error("Failed to process dropped media files.", error);
  }
}

function handleDragOver(event: DragEvent) {
  if (!event.dataTransfer?.types.includes('Files')) return;

  event.preventDefault();
  isDragging.value = true;
}

function handleDragLeave(event: DragEvent) {
  const target = event.currentTarget as HTMLElement;
  const related = event.relatedTarget as Node | null;

  if (!related || !target.contains(related)) {
    isDragging.value = false;
  }
}
</script>

<template>
  <aside
    class="relative flex min-h-0 min-w-0 flex-col overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900"
    @click="editorStore.selectClip(null)"
    @dragover="handleDragOver"
    @dragleave="handleDragLeave"
    @drop.prevent="handleDrop"
  >
    <!-- Navigation -->
    <div
      class="flex h-12 shrink-0 items-center gap-1 border-b border-zinc-800 px-2"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        @click="activeTab = tab.id"
        :title="tab.label"
        :aria-label="tab.label"
        :aria-pressed="activeTab === tab.id"
        class="flex h-9 w-9 items-center justify-center rounded-md transition"
        :class="
          activeTab === tab.id
            ? 'bg-zinc-800 text-white'
            : 'text-zinc-500 hover:bg-zinc-800/60 hover:text-zinc-300'
        "
      >
        <component :is="tab.icon" :size="18" />
      </button>
      <input
        ref="fileInput"
        type="file"
        accept="image/*,video/*,audio/*"
        multiple
        class="hidden"
        @change="handleFileSelection"
      />
      <button
        class="ml-auto grid size-8 place-items-center rounded text-zinc-500 hover:bg-zinc-800 hover:text-white"
        title="Import media"
        aria-label="Import media"
        @click="fileInput?.click()"
      >
        <Upload :size="16" />
      </button>
    </div>

    <!-- Menu content -->
    <div class="relative flex min-h-0 flex-1 flex-col">
      <MediaLibrary v-if="activeTab === 'media'" />
      <TextPresets v-else-if="activeTab === 'text'" />

      <div
        v-else
        class="flex flex-1 items-center justify-center text-sm text-zinc-500"
      >
        {{ tabs.find((tab) => tab.id === activeTab)?.label }}
      </div>

      <!-- Drag & Drop overlay -->
      <div
        v-if="isDragging"
        class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 border-2 border-dashed border-emerald-500 bg-emerald-500/10 backdrop-blur-sm"
      >
        <div class="rounded-full bg-emerald-500/20 p-4">
          <Upload :size="28" class="text-emerald-400" />
        </div>

        <div class="text-center">
          <p class="text-sm font-medium text-white">Drop files here</p>
          <p class="mt-1 text-xs text-zinc-400">Add media to your project</p>
        </div>
      </div>
    </div>
  </aside>
</template>
