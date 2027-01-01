<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { CopyPlus, FilePlus2, FolderOpen, Save } from '@lucide/vue'
import { isDialogOpen } from '@/shared/components/BaseDialog.vue'
import { DEFAULT_PROJECT_NAME, useEditorStore } from '@/shared/stores/editor'
import ProjectNameDialog from './ProjectNameDialog.vue'
import ProjectsDialog from './ProjectsDialog.vue'
import UnsavedChangesDialog from './UnsavedChangesDialog.vue'

type PendingAction = { type: 'create' } | { type: 'open'; projectId: string }

const editorStore = useEditorStore()
const showProjects = ref(false)
const nameDialog = ref<'save' | 'copy' | null>(null)
// What the user asked for before being told about unsaved changes.
const pendingAction = ref<PendingAction | null>(null)

const saveState = computed(() => {
  if (editorStore.isSaving) return { label: 'Saving…', dot: 'bg-zinc-500' }
  if (editorStore.isDirty) return { label: 'Unsaved changes', dot: 'bg-amber-400' }
  if (editorStore.isPersisted) return { label: 'Saved', dot: 'bg-emerald-400' }
  return { label: 'Not saved yet', dot: 'bg-zinc-500' }
})

onMounted(async () => {
  window.addEventListener('keydown', handleShortcut)
  window.addEventListener('beforeunload', warnBeforeUnload)
  if (!editorStore.project) editorStore.createProject()
  await editorStore.loadProjects()
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleShortcut)
  window.removeEventListener('beforeunload', warnBeforeUnload)
})

function handleShortcut(event: KeyboardEvent) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
  // `code` is the physical key, so the shortcuts also work on a Cyrillic layout.
  if (event.code !== 'KeyS' && event.code !== 'KeyO') return
  event.preventDefault()
  if (event.repeat || isDialogOpen()) return
  if (event.code === 'KeyS') void handleSave()
  else openProjects()
}

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (editorStore.isDirty) event.preventDefault()
}

function openProjects() {
  showProjects.value = true
  void editorStore.loadProjects()
}

function restoreEmptyName() {
  const project = editorStore.project
  if (project && !project.name.trim()) project.name = DEFAULT_PROJECT_NAME
}

async function handleSave() {
  const project = editorStore.project
  if (!project || editorStore.isSaving) return
  restoreEmptyName()
  if (!editorStore.isPersisted && project.name === DEFAULT_PROJECT_NAME) {
    nameDialog.value = 'save'
    return
  }
  await save()
}

async function submitName(name: string) {
  if (nameDialog.value === 'copy') {
    if (!await editorStore.saveProjectCopy(name)) return
    console.info('Project copy saved.')
    nameDialog.value = null
    return
  }
  if (editorStore.project) editorStore.project.name = name
  await save()
}

async function save() {
  if (!await editorStore.saveCurrentProject()) return
  console.info('Project saved.')
  nameDialog.value = null
  await runPendingAction()
}

async function request(action: PendingAction) {
  pendingAction.value = action
  if (!editorStore.isDirty) await runPendingAction()
}

async function runPendingAction() {
  const action = pendingAction.value
  if (!action) return
  pendingAction.value = null
  if (action.type === 'create') {
    editorStore.createProject()
    console.info('New project created.')
  } else {
    if (!await editorStore.openSavedProject(action.projectId)) return
    console.info('Project opened.')
  }
  showProjects.value = false
}
</script>

<template>
  <header class="flex h-12 shrink-0 items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2">
    <button
      aria-label="New project"
      title="New project"
      class="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
      @click="request({ type: 'create' })"
    >
      <FilePlus2 :size="15" />
      New
    </button>
    <button
      aria-label="Open project"
      title="Open project (Ctrl+O)"
      class="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
      @click="openProjects"
    >
      <FolderOpen :size="15" />
      Open
    </button>

    <div class="flex min-w-0 flex-1 items-center justify-center gap-3 px-2">
      <input
        v-if="editorStore.project"
        v-model="editorStore.project.name"
        aria-label="Project name"
        title="Rename project"
        class="field-sizing-content min-w-24 max-w-md truncate rounded border border-transparent bg-transparent px-2 py-1 text-[13px] font-medium text-white outline-none hover:border-zinc-700 focus:border-emerald-500 focus:bg-zinc-950"
        @blur="restoreEmptyName"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
      />
      <span
        data-testid="project-save-state"
        class="flex shrink-0 items-center gap-1.5 text-[11px] text-zinc-400"
      >
        <span class="size-1.5 rounded-full" :class="saveState.dot" />
        {{ saveState.label }}
      </span>
    </div>

    <button
      aria-label="Save a copy"
      title="Save a copy under a new name"
      :disabled="editorStore.isSaving || !editorStore.project"
      class="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-50"
      @click="nameDialog = 'copy'"
    >
      <CopyPlus :size="15" />
      Save a copy
    </button>
    <button
      aria-label="Save project"
      title="Save project (Ctrl+S)"
      class="flex items-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
      :disabled="editorStore.isSaving || !editorStore.project"
      @click="handleSave"
    >
      <Save :size="15" />
      Save
    </button>

    <ProjectsDialog
      v-if="showProjects"
      @close="showProjects = false"
      @create="request({ type: 'create' })"
      @open="request({ type: 'open', projectId: $event })"
    />
    <UnsavedChangesDialog
      v-if="pendingAction && editorStore.isDirty && !nameDialog"
      :project-name="editorStore.project?.name ?? ''"
      :busy="editorStore.isSaving"
      @close="pendingAction = null"
      @discard="runPendingAction"
      @save="handleSave"
    />
    <ProjectNameDialog
      v-if="nameDialog"
      :title="nameDialog === 'copy' ? 'Save a copy' : 'Save project'"
      :initial-name="nameDialog === 'copy' ? `${editorStore.project?.name ?? ''} copy` : editorStore.project?.name ?? ''"
      :submit-label="nameDialog === 'copy' ? 'Save copy' : 'Save'"
      :busy="editorStore.isSaving"
      @close="nameDialog = null"
      @submit="submitName"
    />
  </header>
</template>
