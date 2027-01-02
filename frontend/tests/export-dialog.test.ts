import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ExportDialog from '@/features/export/ExportDialog.vue'
import { cancelRender, getRender, startRender } from '@/features/export/renders.api'
import { useEditorStore } from '@/shared/stores/editor'

vi.mock('@/features/export/renders.api', () => ({
  startRender: vi.fn(),
  getRender: vi.fn(),
  cancelRender: vi.fn(),
  renderFileUrl: (id: string) => `/renders/${id}/file`,
}))

const page = new DOMWrapper(document.body)

beforeEach(() => {
  vi.useFakeTimers()
  setActivePinia(createPinia())
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(cancelRender).mockResolvedValue()
  const editor = useEditorStore()
  editor.createProject()
  editor.addMediaClip({ id: 'image', name: 'a.png', type: 'image', src: '/a.png', size: 1 })
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('export dialog', () => {
  it('follows progress and offers the finished file', async () => {
    vi.mocked(startRender).mockResolvedValue({ id: 'r1', status: 'queued', progress: 0 })
    vi.mocked(getRender)
      .mockResolvedValueOnce({ id: 'r1', status: 'rendering', progress: 0.42 })
      .mockResolvedValueOnce({ id: 'r1', status: 'done', progress: 1 })
    const wrapper = mount(ExportDialog)
    await page.get('[aria-label="Export resolution"]').setValue(720)
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(startRender).toHaveBeenCalledWith(expect.objectContaining({ height: 720, quality: 'high' }))

    await vi.advanceTimersByTimeAsync(500)
    expect(page.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('42')
    await vi.advanceTimersByTimeAsync(500)
    expect(page.get('a[download]').attributes('href')).toBe('/renders/r1/file')
    wrapper.unmount()
    expect(cancelRender).not.toHaveBeenCalled()
  })

  it('explains a failure and stops the server when cancelled', async () => {
    vi.mocked(startRender).mockRejectedValueOnce(new Error('ffmpeg was not found.'))
    const wrapper = mount(ExportDialog)
    await page.get('form').trigger('submit')
    await flushPromises()
    expect(page.get('[data-testid="export-failure"]').text()).toContain('ffmpeg was not found')

    vi.mocked(startRender).mockResolvedValue({ id: 'r2', status: 'rendering', progress: 0.1 })
    await page.get('form').trigger('submit')
    await flushPromises()
    await page.findAll('button').find((button) => button.text() === 'Cancel export')!.trigger('click')
    expect(cancelRender).toHaveBeenCalledWith('r2')
    wrapper.unmount()
  })
})
