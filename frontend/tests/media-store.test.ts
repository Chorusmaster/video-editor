import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'

import { deleteMedia, listMedia, uploadMedia } from '@/features/media/api/media.api'
import { useMediaStore } from '@/features/media/stores/media.store'
import { getMediaMetadata } from '@/features/media/utils/media.utils'
import { useEditorStore } from '@/shared/stores/editor'
import type { MediaFile } from '@/shared/types'

vi.mock('@/features/media/api/media.api', () => ({
  deleteMedia: vi.fn(),
  listMedia: vi.fn(),
  uploadMedia: vi.fn(),
}))

vi.mock('@/features/media/utils/media.utils', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/media/utils/media.utils')>()
  return {
    ...actual,
    getMediaMetadata: vi.fn(),
  }
})

const asset: MediaFile = {
  id: 'asset-1',
  name: 'clip.mp4',
  type: 'video',
  src: 'http://localhost:8000/api/assets/asset-1/content',
  size: 5,
}

beforeEach(() => {
  vi.restoreAllMocks()
  setActivePinia(createPinia())
  vi.clearAllMocks()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(deleteMedia).mockResolvedValue()
  vi.mocked(listMedia).mockResolvedValue([])
  vi.mocked(getMediaMetadata).mockResolvedValue({ duration: 2, width: 320, height: 180 })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:local')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})

describe('media store', () => {
  it('uploads supported files and stores the server-issued asset ID', async () => {
    const store = useMediaStore()
    const file = new File(['video'], 'clip.mp4', { type: 'video/mp4' })
    vi.mocked(uploadMedia).mockResolvedValue(asset)

    const result = await store.addFiles([file])

    expect(result).toMatchObject({ added: 1, invalid: 0, duplicates: 0 })
    expect(store.files[0]).toMatchObject({ id: 'asset-1', src: asset.src, duration: 2 })
    expect(uploadMedia).toHaveBeenCalledWith(file)
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local')
  })

  it('keeps an unsupported upload out of the library and exposes its error', async () => {
    const store = useMediaStore()
    const file = new File(['text'], 'notes.txt', { type: 'text/plain' })

    const result = await store.addFiles([file])

    expect(result).toMatchObject({ added: 0, invalid: 1 })
    expect(store.errorMessage).toContain('notes.txt: unsupported media type')
    expect(console.error).toHaveBeenCalledWith('notes.txt: unsupported media type.')
    expect(uploadMedia).not.toHaveBeenCalled()
  })

  it('does not upload a duplicate image', async () => {
    const store = useMediaStore()
    const file = new File(['image'], 'still.png', { type: 'image/png' })
    store.files.push({
      id: 'existing',
      name: file.name,
      type: 'image',
      src: 'http://localhost:8000/existing',
      size: file.size,
    })

    const result = await store.addFiles([file])

    expect(result).toMatchObject({ added: 0, invalid: 0, duplicates: 1 })
    expect(uploadMedia).not.toHaveBeenCalled()
    expect(store.files).toHaveLength(1)
  })

  it('reloads backend assets and reports browser metadata failures', async () => {
    const store = useMediaStore()
    vi.mocked(listMedia).mockResolvedValue([asset])
    vi.mocked(getMediaMetadata).mockRejectedValue(new Error('Unsupported codec'))

    await store.loadFiles()

    expect(store.files).toEqual([asset])
    expect(store.errorMessage).toContain('metadata was unavailable')
    expect(console.error).toHaveBeenCalledWith(
      'Media loaded, but browser metadata was unavailable for 1 asset.',
    )
    expect(store.isLoading).toBe(false)
  })

  it('prevents removal of an asset referenced by an active project clip', async () => {
    const store = useMediaStore()
    const editor = useEditorStore()
    store.files.push(asset)
    editor.project = {
      id: 'project-1',
      name: 'Project',
      width: 1920,
      height: 1080,
      frameRate: 30,
      media: [{ assetId: asset.id }],
      tracks: [{
        id: 'track-1',
        name: 'Video 1',
        type: 'video',
        clips: [{
          id: 'clip-1',
          mediaId: asset.id,
          startFrame: 0,
          endFrame: 60,
          sourceOffsetFrame: 0,
          effects: [],
        }],
        muted: false,
        locked: false,
        visible: true,
      }],
      createdAt: 1,
      updatedAt: 1,
    }

    await expect(store.removeFile(asset.id)).resolves.toBe(false)

    expect(store.files).toHaveLength(1)
    expect(store.errorMessage).toContain('used by a project clip')
    expect(console.error).toHaveBeenCalledWith(
      'This media is used by a project clip and cannot be removed.',
    )
    expect(deleteMedia).not.toHaveBeenCalled()
  })

  it('deletes an unused asset on the backend before removing it locally', async () => {
    const store = useMediaStore()
    store.files.push(asset)
    store.selectFile(asset.id)

    await expect(store.removeFile(asset.id)).resolves.toBe(true)

    expect(deleteMedia).toHaveBeenCalledWith(asset.id, false)
    expect(store.files).toHaveLength(0)
    expect(store.selectedFileId).toBeNull()
  })

  it('accepts a GIF that the backend converted, and recognises it as a duplicate', async () => {
    const store = useMediaStore()
    const file = new File(['gif'], 'cat.gif', { type: 'image/gif' })
    vi.mocked(uploadMedia).mockResolvedValue({
      ...asset, id: 'gif-1', name: 'cat.gif', size: file.size, loops: true,
    })

    await store.addFiles([file])
    expect(store.files[0]).toMatchObject({ type: 'video', loops: true, duration: 2 })
    await expect(store.addFiles([file])).resolves.toMatchObject({ added: 0, duplicates: 1 })
  })
})
