<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Clapperboard, CopyPlus, FilePlus2, FolderOpen, Keyboard, Save } from '@lucide/vue'
import ExportDialog from '@/features/export/ExportDialog.vue'
import ShortcutsDialog from '@/features/shortcuts/ShortcutsDialog.vue'
import { useShortcutActions, useShortcutsStore } from '@/features/shortcuts/shortcuts.store'
import { DEFAULT_PROJECT_NAME, useEditorStore } from '@/shared/stores/editor'
import ProjectNameDialog from './ProjectNameDialog.vue'
import ProjectsDialog from './ProjectsDialog.vue'
import UnsavedChangesDialog from './UnsavedChangesDialog.vue'

type PendingAction = { type: 'create' } | { type: 'open'; projectId: string }

const editorStore = useEditorStore()
const shortcutsStore = useShortcutsStore()
const showProjects = ref(false)
const showExport = ref(false)
const showShortcuts = ref(false)
const nameDialog = ref<'save' | 'copy' | null>(null)
// What the user asked for before being told about unsaved changes.
const pendingAction = ref<PendingAction | null>(null)

const saveState = computed(() => {
  if (editorStore.isSaving) return { label: 'Saving…', dot: 'bg-zinc-500' }
  if (editorStore.isDirty) return { label: 'Unsaved changes', dot: 'bg-amber-400' }
  if (editorStore.isPersisted) return { label: 'Saved', dot: 'bg-emerald-400' }
  return { label: 'Not saved yet', dot: 'bg-zinc-500' }
})

useShortcutActions({
  'save-project': handleSave,
  'save-copy': () => { nameDialog.value = 'copy' },
  'open-project': openProjects,
  'new-project': () => request({ type: 'create' }),
  export: openExport,
  'show-shortcuts': () => { showShortcuts.value = true },
})

onMounted(async () => {
  window.addEventListener('beforeunload', warnBeforeUnload)
  if (!editorStore.project) editorStore.createProject()
  await editorStore.loadProjects()
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
})

function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (editorStore.isDirty) event.preventDefault()
}

function openExport() {
  editorStore.playing = false
  showExport.value = true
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
      :title="shortcutsStore.hint('New project', 'new-project')"
      class="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white"
      @click="request({ type: 'create' })"
    >
      <FilePlus2 :size="15" />
      New
    </button>
    <button
      aria-label="Open project"
      :title="shortcutsStore.hint('Open project', 'open-project')"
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
      :title="shortcutsStore.hint('Save a copy under a new name', 'save-copy')"
      :disabled="editorStore.isSaving || !editorStore.project"
      class="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-50"
      @click="nameDialog = 'copy'"
    >
      <CopyPlus :size="15" />
      Save a copy
    </button>
    <button
      aria-label="Save project"
      :title="shortcutsStore.hint('Save project', 'save-project')"
      class="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-800 hover:text-white disabled:opacity-50"
      :disabled="editorStore.isSaving || !editorStore.project"
      @click="handleSave"
    >
      <Save :size="15" />
      Save
    </button>
    <button
      aria-label="Keyboard shortcuts"
      :title="shortcutsStore.hint('Keyboard shortcuts', 'show-shortcuts')"
      class="rounded p-1.5 text-zinc-300 hover:bg-zinc-800 hover:text-white"
      @click="showShortcuts = true"
    >
      <Keyboard :size="16" />
    </button>
    <button
      aria-label="Export video"
      :title="shortcutsStore.hint('Export video', 'export')"
      class="ml-1 flex items-center gap-1.5 rounded bg-emerald-500 px-3 py-1.5 text-xs font-medium text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
      :disabled="!editorStore.project"
      @click="openExport"
    >
      <Clapperboard :size="15" />
      Export
    </button>

    <ExportDialog v-if="showExport" @close="showExport = false" />
    <ShortcutsDialog v-if="showShortcuts" @close="showShortcuts = false" />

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
