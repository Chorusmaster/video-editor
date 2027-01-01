import { DOMWrapper, enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ProjectBar from '@/features/projects/ProjectBar.vue'
import {
  deleteProject,
  listProjects,
  openProject,
  saveProject,
} from '@/features/projects/projects.api'
import { useEditorStore } from '@/shared/stores/editor'
import type { Project } from '@/shared/types'

vi.mock('@/features/projects/projects.api', () => ({
  deleteProject: vi.fn(),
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

enableAutoUnmount(afterEach)

// Dialogs are teleported to the document body.
const page = new DOMWrapper(document.body)

function setup() {
  const pinia = createPinia()
  setActivePinia(pinia)
  vi.spyOn(console, 'info').mockImplementation(() => {})
  const wrapper = mount(ProjectBar, { global: { plugins: [pinia] } })
  return { store: useEditorStore(), wrapper }
}

describe('project bar', () => {
  it('offers to save unsaved changes before opening another project', async () => {
    const pinia = createPinia()
    setActivePinia(pinia)
    vi.mocked(openProject).mockResolvedValue(savedProject)
    const consoleInfo = vi.spyOn(console, 'info').mockImplementation(() => {})
    const wrapper = mount(ProjectBar, { global: { plugins: [pinia] } })
    await flushPromises()
    useEditorStore().project!.name = 'Unsaved name'

    await wrapper.get('[aria-label="Open project"]').trigger('click')
    await flushPromises()
    await page.get('[aria-label="Open Saved edit"]').trigger('click')
    expect(openProject).not.toHaveBeenCalled()

    await page.findAll('button').find((button) => button.text() === "Don't save")!.trigger('click')
    await flushPromises()

    expect(openProject).toHaveBeenCalledWith(savedProject.id)
    expect(useEditorStore().project?.name).toBe(savedProject.name)
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(consoleInfo).toHaveBeenCalledWith('Project opened.')
    expect(page.find('[role="dialog"]').exists()).toBe(false)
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

  it('asks for a name on the first save, then saves without asking', async () => {
    vi.mocked(saveProject).mockImplementation(async (value) => value)
    const { store, wrapper } = setup()
    await flushPromises()

    await wrapper.get('[aria-label="Save project"]').trigger('click')
    expect(saveProject).not.toHaveBeenCalled()
    await page.get('[role="dialog"] input').setValue('Holiday film')
    vi.mocked(listProjects).mockResolvedValue([
      { id: store.project!.id, name: 'Holiday film', updatedAt: 3 },
    ])
    await page.get('[role="dialog"] form').trigger('submit')
    await flushPromises()

    expect(store.project?.name).toBe('Holiday film')
    expect(page.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.get('[data-testid="project-save-state"]').text()).toBe('Saved')

    store.project!.name = 'Untitled project'
    await wrapper.get('[aria-label="Save project"]').trigger('click')
    await flushPromises()
    expect(saveProject).toHaveBeenCalledTimes(2)
  })

  it('saves with Ctrl+S on any keyboard layout', async () => {
    vi.mocked(saveProject).mockImplementation(async (value) => value)
    const { store } = setup()
    await flushPromises()
    store.project!.name = 'Named'

    const event = new KeyboardEvent('keydown', {
      code: 'KeyS', key: 'і', ctrlKey: true, cancelable: true,
    })
    window.dispatchEvent(event)
    await flushPromises()

    expect(event.defaultPrevented).toBe(true)
    expect(saveProject).toHaveBeenCalledTimes(1)
  })

  it('keeps the current project when the unsaved-changes dialog is cancelled', async () => {
    const { store, wrapper } = setup()
    await flushPromises()
    store.project!.name = 'Work in progress'
    await flushPromises()

    await wrapper.get('[aria-label="New project"]').trigger('click')
    expect(page.get('[role="dialog"]').text()).toContain('Work in progress')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()

    expect(page.find('[role="dialog"]').exists()).toBe(false)
    expect(store.project?.name).toBe('Work in progress')
  })

  it('searches saved projects and deletes one only after confirmation', async () => {
    vi.mocked(deleteProject).mockResolvedValue()
    vi.mocked(listProjects).mockResolvedValue([
      { id: 'old', name: 'Old edit', updatedAt: 1 },
      { id: 'new', name: 'New edit', updatedAt: 2 },
    ])
    const { wrapper } = setup()
    await wrapper.get('[aria-label="Open project"]').trigger('click')
    await flushPromises()
    expect(page.findAll('[role="dialog"] li').map((row) => row.text()))
      .toEqual([expect.stringContaining('New edit'), expect.stringContaining('Old edit')])

    await page.get('[aria-label="Search projects"]').setValue('old')
    expect(page.findAll('[role="dialog"] li')).toHaveLength(1)

    await page.get('[aria-label="Delete Old edit"]').trigger('click')
    expect(deleteProject).not.toHaveBeenCalled()
    await page.get('[aria-label="Confirm deleting Old edit"]').trigger('click')
    await flushPromises()
    expect(deleteProject).toHaveBeenCalledWith('old')
  })
})
