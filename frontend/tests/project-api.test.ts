import { afterEach, describe, expect, it, vi } from 'vitest'

import { openProject, saveProject } from '@/features/projects/projects.api'
import type { Project } from '@/shared/types'

function payload(): Record<string, unknown> {
  return {
    id: 'project-1',
    name: 'Project',
    width: 1920,
    height: 1080,
    frameRate: 30,
    media: [{ assetId: 'asset-1' }],
    tracks: [
      {
        id: 'track-1',
        name: 'Video 1',
        type: 'video',
        clips: [
          {
            id: 'clip-1',
            mediaId: 'asset-1',
            startFrame: 0,
            endFrame: 30,
            sourceOffsetFrame: 0,
            effects: [],
          },
        ],
        muted: false,
        locked: false,
        visible: true,
      },
    ],
    createdAt: 1,
    updatedAt: 2,
  }
}

function response(data: unknown) {
  return { ok: true, json: async () => data }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('project clip animation parsing', () => {
  it('normalizes legacy clips without transform fields', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(payload())))

    const project = await openProject('project-1')

    expect(project.tracks[0]?.clips[0]).toMatchObject({
      transform: { positionX: 0, positionY: 0, scale: 100, rotation: 0, opacity: 100 },
      keyframes: { positionX: [], positionY: [], scale: [], rotation: [], opacity: [] },
    })
  })

  it('sends and parses animation data on save', async () => {
    const data = payload()
    const clip = (data.tracks as Array<{ clips: Array<Record<string, unknown>> }>)[0]!.clips[0]!
    clip.transform = { positionX: 12, positionY: -4, scale: 150, rotation: 30, opacity: 85 }
    clip.keyframes = {
      positionX: [{ frame: 4, value: 12 }],
      positionY: [],
      scale: [],
      rotation: [],
      opacity: [],
    }
    const fetch = vi.fn().mockResolvedValue(response(data))
    vi.stubGlobal('fetch', fetch)

    await saveProject(data as unknown as Project)

    const request = fetch.mock.calls[0]?.[1] as RequestInit
    expect(JSON.parse(request.body as string)).toMatchObject({
      tracks: [{ clips: [{ transform: clip.transform, keyframes: clip.keyframes }] }],
    })
  })

  it('rejects malformed and out-of-range animation from the project service', async () => {
    const data = payload()
    const clip = (data.tracks as Array<{ clips: Array<Record<string, unknown>> }>)[0]!.clips[0]!
    clip.transform = { scale: 0 }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(data)))

    await expect(openProject('project-1')).rejects.toThrow('invalid clip transform')

    clip.transform = { scale: 100 }
    clip.keyframes = {
      positionX: [],
      positionY: [],
      scale: [{ frame: 30, value: 100 }],
    }
    await expect(openProject('project-1')).rejects.toThrow('invalid clip keyframes')
  })
})
