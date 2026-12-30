import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ProjectBar from '@/features/projects/ProjectBar.vue'
import {
  listProjects,
  openProject,
  saveProject,
} from '@/features/projects/projects.api'
import { useEditorStore } from '@/shared/stores/editor'
import type { Project } from '@/shared/types'

vi.mock('@/features/projects/projects.api', () => ({
  listProjects: vi.fn(),
  openProject: vi.fn(),
  saveProject: vi.fn(),
}))

const savedProject: Project = {
  id: 'saved-project',
  name: 'Saved edit',
  width: 1920,
  height: 1080,
  frameRate: 30,
  media: [],
  tracks: [],
  createdAt: 1,
  updatedAt: 2,
}

beforeEach(() => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.mocked(listProjects).mockResolvedValue([
    { id: savedProject.id, name: savedProject.name, updatedAt: savedProject.updatedAt },
  ])
})

describe('project chooser', () => {
  it('opens a saved project selected from the chooser', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.mocked(openProject).mockResolvedValue(savedProject)
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true)
    const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {})
    const wrapper = mount(ProjectBar, { global: { plugins: [pinia] } })
    await flushPromises()
    useEditorStore().project!.name = 'Unsaved name'

    await wrapper.get('select[aria-label="Open saved project"]').setValue(savedProject.id)
    await flushPromises()

    expect(confirm).toHaveBeenCalled()
    expect(openProject).toHaveBeenCalledWith(savedProject.id)
    expect(useEditorStore().project?.name).toBe(savedProject.name)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(consoleInfo).toHaveBeenCalledWith('Project opened.')
  })

  it('logs save failures without showing a message or clearing the project', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    const store = useEditorStore()
    store.project = { ...savedProject, name: 'Unsaved name' }
    vi.mocked(saveProject).mockRejectedValue(new Error('Disk full'))
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    const wrapper = mount(ProjectBar, { global: { plugins: [pinia] } })
    await flushPromises()

    await wrapper.get('button[aria-label="Save project"]').trigger('click')
    await flushPromises()

    expect(store.project?.name).toBe('Unsaved name')
    expect(store.errorMessage).toContain('Disk full')
    expect(consoleError).toHaveBeenCalledWith('Unable to save project: Disk full')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })
})
