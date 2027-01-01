<script setup lang="ts">
import { computed, ref } from 'vue'
import { Film, Plus, Search, Trash2, X } from '@lucide/vue'
import BaseDialog from '@/shared/components/BaseDialog.vue'
import { useMediaStore } from '@/features/media/stores/media.store'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'
import { formatProjectDuration, formatUpdatedAt } from './project-format'
import type { ProjectSummary } from './projects.api'

const emit = defineEmits<{ close: []; create: []; open: [projectId: string] }>()

const editorStore = useEditorStore()
const mediaStore = useMediaStore()
const query = ref('')
const sortBy = ref<'recent' | 'name'>('recent')
const confirmingId = ref<string | null>(null)
const deletingId = ref<string | null>(null)

const visibleProjects = computed(() => {
  const needle = query.value.trim().toLocaleLowerCase()
  return editorStore.savedProjects
    .filter((project) => project.name.toLocaleLowerCase().includes(needle))
    .sort((left, right) => sortBy.value === 'name'
      ? left.name.localeCompare(right.name)
      : right.updatedAt - left.updatedAt)
})

function coverFor(project: ProjectSummary): MediaFile | undefined {
  return mediaStore.files.find((file) => file.id === project.coverAssetId)
}

function detailsFor(project: ProjectSummary): string {
  const clips = project.clipCount
  return [
    formatUpdatedAt(project.updatedAt),
    clips === undefined ? null : `${clips} ${clips === 1 ? 'clip' : 'clips'}`,
    project.width && project.height ? `${project.width}×${project.height}` : null,
  ].filter(Boolean).join(' · ')
}

function choose(project: ProjectSummary) {
  if (project.id === editorStore.project?.id) emit('close')
  else emit('open', project.id)
}

async function confirmDelete(project: ProjectSummary) {
  deletingId.value = project.id
  const deleted = await editorStore.deleteSavedProject(project.id)
  if (deleted) console.info('Project deleted.')
  deletingId.value = null
  confirmingId.value = null
}
</script>

<template>
  <BaseDialog title="Projects" width-class="max-w-2xl" @close="emit('close')">
    <template #header>
      <button
        aria-label="Close projects"
        title="Close"
        class="rounded p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        @click="emit('close')"
      >
        <X :size="16" />
      </button>
    </template>

    <div class="flex shrink-0 items-center gap-2 border-b border-zinc-800 px-4 pb-3">
      <label class="flex min-w-0 flex-1 items-center gap-2 rounded border border-zinc-700 bg-zinc-950 px-2 focus-within:border-emerald-500">
        <Search :size="14" class="shrink-0 text-zinc-500" />
        <input
          v-model="query"
          data-autofocus
          type="text"
          aria-label="Search projects"
          placeholder="Search by name"
          class="min-w-0 flex-1 bg-transparent py-1.5 text-xs text-white outline-none placeholder:text-zinc-500"
        />
      </label>
      <select
        v-model="sortBy"
        aria-label="Sort projects"
        class="rounded border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200"
      >
        <option value="recent">Last edited</option>
        <option value="name">Name</option>
      </select>
      <button
        class="flex items-center gap-1.5 rounded bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-zinc-700"
        @click="emit('create')"
      >
        <Plus :size="14" />
        New project
      </button>
    </div>

    <ul v-if="visibleProjects.length > 0" class="h-96 min-h-0 overflow-y-auto p-2">
      <li
        v-for="saved in visibleProjects"
        :key="saved.id"
        class="group flex items-center gap-2 rounded-md pr-2 focus-within:bg-zinc-800/60 hover:bg-zinc-800/60"
      >
        <button
          :aria-label="`Open ${saved.name}`"
          :disabled="editorStore.isLoading || deletingId === saved.id"
          class="flex min-w-0 flex-1 items-center gap-3 rounded-md p-2 text-left disabled:opacity-50"
          @click="choose(saved)"
        >
          <span class="relative flex h-14 w-24 shrink-0 items-center justify-center overflow-hidden rounded bg-zinc-950">
            <img
              v-if="coverFor(saved)?.type === 'image'"
              :src="coverFor(saved)?.src"
              alt=""
              class="size-full object-cover"
            />
            <video
              v-else-if="coverFor(saved)?.type === 'video'"
              :src="coverFor(saved)?.src"
              muted
              playsinline
              preload="metadata"
              aria-hidden="true"
              tabindex="-1"
              class="size-full object-cover"
            />
            <Film v-else :size="18" class="text-zinc-600" />
            <span
              v-if="formatProjectDuration(saved)"
              class="absolute bottom-1 right-1 rounded-sm bg-black/80 px-1 text-[10px] tabular-nums text-zinc-100"
            >
              {{ formatProjectDuration(saved) }}
            </span>
          </span>
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-2">
              <span class="truncate text-[13px] text-zinc-100">{{ saved.name }}</span>
              <span
                v-if="saved.id === editorStore.project?.id"
                class="shrink-0 rounded-sm bg-emerald-500/15 px-1.5 text-[11px] text-emerald-300"
              >
                Open now
              </span>
            </span>
            <span class="mt-0.5 block truncate text-[11px] text-zinc-400">{{ detailsFor(saved) }}</span>
          </span>
        </button>

        <span v-if="confirmingId === saved.id" class="flex shrink-0 items-center gap-1 text-xs">
          <button
            :aria-label="`Confirm deleting ${saved.name}`"
            :disabled="deletingId === saved.id"
            class="rounded bg-rose-600 px-2 py-1 text-white hover:bg-rose-500 disabled:opacity-50"
            @click="confirmDelete(saved)"
          >
            {{ deletingId === saved.id ? 'Deleting…' : 'Delete forever' }}
          </button>
          <button
            :disabled="deletingId === saved.id"
            class="rounded px-2 py-1 text-zinc-300 hover:bg-zinc-700"
            @click="confirmingId = null"
          >
            Keep
          </button>
        </span>
        <button
          v-else
          :aria-label="`Delete ${saved.name}`"
          title="Delete project"
          class="shrink-0 rounded p-1.5 text-zinc-500 hover:bg-zinc-700 hover:text-rose-300"
          @click="confirmingId = saved.id"
        >
          <Trash2 :size="14" />
        </button>
      </li>
    </ul>
    <div v-else class="flex h-96 flex-col items-center justify-center px-6 text-center">
      <p class="text-sm text-zinc-300">
        {{ query.trim() ? `No projects match “${query.trim()}”` : 'No saved projects yet' }}
      </p>
      <p class="mt-1 text-xs text-zinc-500">
        {{ query.trim() ? 'Try a different name.' : 'Save the current project and it will appear here.' }}
      </p>
    </div>
  </BaseDialog>
</template>
