<script setup lang="ts">
import { onMounted } from 'vue'
import { useEditorStore } from '@/shared/stores/editor'

const editorStore = useEditorStore()

onMounted(async () => {
  if (!editorStore.project) editorStore.createProject()
  await editorStore.loadProjects()
})

function startNewProject() {
  if (
    editorStore.isDirty
    && !window.confirm('Discard unsaved changes and create a new project?')
  ) {
    return
  }
  editorStore.createProject()
  console.info('New project created.')
}

async function handleSave() {
  const saved = await editorStore.saveCurrentProject()
  if (saved) console.info('Project saved.')
}

async function handleProjectChange(event: Event) {
  const select = event.target
  if (!(select instanceof HTMLSelectElement) || !select.value) return

  if (
    editorStore.isDirty
    && !window.confirm('Discard unsaved changes and open the selected project?')
  ) {
    return
  }
  const opened = await editorStore.openSavedProject(select.value)
  if (opened) console.info('Project opened.')
}
</script>

<template>
  <header class="flex h-12 shrink-0 items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-3">
    <button
      aria-label="New project"
      class="rounded bg-zinc-800 px-2 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
      @click="startNewProject"
    >
      New
    </button>

    <input
      v-if="editorStore.project"
      v-model="editorStore.project.name"
      aria-label="Project name"
      class="min-w-24 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-white"
    />

    <button
      aria-label="Save project"
      class="rounded bg-emerald-500 px-2 py-1 text-xs font-medium text-zinc-950 disabled:opacity-50"
      :disabled="editorStore.isSaving || !editorStore.project"
      @click="handleSave"
    >
      {{ editorStore.isSaving ? 'Saving...' : 'Save' }}
    </button>

    <select
      :value="editorStore.project?.id ?? ''"
      aria-label="Open saved project"
      class="max-w-52 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
      @change="handleProjectChange"
    >
      <option value="">Open saved project...</option>
      <option v-for="saved in editorStore.savedProjects" :key="saved.id" :value="saved.id">
        {{ saved.name }} ({{ saved.id.slice(0, 8) }})
      </option>
    </select>

  </header>
</template>
