import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import {
  listProjects,
  openProject as fetchProject,
  saveProject as persistProject,
} from '@/features/projects/projects.api'
import { useEditorStore } from '@/shared/stores/editor'
import type { Project } from '@/shared/types'

vi.mock('@/features/projects/projects.api', () => ({
  listProjects: vi.fn(),
  openProject: vi.fn(),
  saveProject: vi.fn(),
}))

const project: Project = {
  id: 'project-1',
  name: 'Current project',
  width: 1920,
  height: 1080,
  frameRate: 30,
  media: [],
  tracks: [],
  createdAt: 1,
  updatedAt: 1,
}

beforeEach(() => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(listProjects).mockResolvedValue([])
})

describe('editor project persistence', () => {
  it('tracks edits relative to the clean new-project baseline', () => {
    const store = useEditorStore()
    store.createProject()

    expect(store.isDirty).toBe(false)
    store.project!.name = 'Edited project'
    expect(store.isDirty).toBe(true)
  })

  it('keeps the active project when saving fails', async () => {
    const store = useEditorStore()
    store.project = project
    vi.mocked(persistProject).mockRejectedValue(new Error('Disk full'))

    await expect(store.saveCurrentProject()).resolves.toBe(false)

    expect(store.project).toEqual(project)
    expect(store.errorMessage).toContain('Disk full')
    expect(console.error).toHaveBeenCalledWith('Unable to save project: Disk full')
  })

  it('keeps the active project when opening another project fails', async () => {
    const store = useEditorStore()
    store.project = project
    vi.mocked(fetchProject).mockRejectedValue(new Error('Project is unavailable'))

    await expect(store.openSavedProject('missing-project')).resolves.toBe(false)

    expect(store.project).toEqual(project)
    expect(store.errorMessage).toContain('Project is unavailable')
    expect(store.isLoading).toBe(false)
    expect(console.error).toHaveBeenCalledWith('Unable to open project: Project is unavailable')
  })

  it('refreshes the project list after a successful save', async () => {
    const store = useEditorStore()
    store.project = project
    vi.mocked(persistProject).mockImplementation(async (value) => value)
    vi.mocked(listProjects).mockResolvedValue([
      { id: project.id, name: project.name, updatedAt: 2 },
    ])

    await expect(store.saveCurrentProject()).resolves.toBe(true)

    expect(store.project?.updatedAt).toBeGreaterThanOrEqual(project.updatedAt)
    expect(store.savedProjects).toEqual([
      { id: project.id, name: project.name, updatedAt: 2 },
    ])
    expect(store.isDirty).toBe(false)
  })

  it('keeps edits made while a save is in flight', async () => {
    const store = useEditorStore()
    store.project = structuredClone(project)
    let finish: () => void = () => {}
    vi.mocked(persistProject).mockImplementation((value) => {
      const sent = JSON.parse(JSON.stringify(value)) as Project
      return new Promise((resolve) => { finish = () => resolve(sent) })
    })

    const saving = store.saveCurrentProject()
    store.project!.name = 'Renamed during save'
    finish()

    await expect(saving).resolves.toBe(true)
    expect(store.project?.name).toBe('Renamed during save')
    expect(store.isDirty).toBe(true)
  })

  it('continues in the saved copy and never undoes back into the original', async () => {
    const store = useEditorStore()
    store.project = structuredClone(project)
    store.setProjectDimensions(1080, 1080)
    vi.mocked(persistProject).mockImplementation(async (value) => JSON.parse(JSON.stringify(value)) as Project)

    await expect(store.saveProjectCopy('Copy')).resolves.toBe(true)
    const copyId = store.project!.id
    expect(copyId).not.toBe(project.id)
    expect(store.isDirty).toBe(false)

    expect(store.undo()).toBe(true)
    expect(store.project).toMatchObject({ id: copyId, name: 'Copy', width: 1920 })
  })
})
