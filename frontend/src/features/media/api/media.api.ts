import type { MediaFile, MediaType } from '@/shared/types'
import { apiUrl, readApiError } from '@/shared/api'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isMediaType(value: unknown): value is MediaType {
  return value === 'image' || value === 'video' || value === 'audio'
}

function parseMediaFile(value: unknown): MediaFile {
  if (
    !isRecord(value)
    || typeof value.id !== 'string'
    || typeof value.name !== 'string'
    || !isMediaType(value.type)
    || typeof value.src !== 'string'
    || typeof value.size !== 'number'
    || !Number.isFinite(value.size)
  ) {
    throw new Error('The media service returned an invalid asset record.')
  }

  return {
    id: value.id,
    name: value.name,
    type: value.type,
    src: value.src,
    size: value.size,
    ...(typeof value.lastModified === 'number' ? { lastModified: value.lastModified } : {}),
    ...(typeof value.duration === 'number' ? { duration: value.duration } : {}),
    ...(typeof value.width === 'number' ? { width: value.width } : {}),
    ...(typeof value.height === 'number' ? { height: value.height } : {}),
  }
}

function normalizeAsset(asset: MediaFile): MediaFile {
  return {
    ...asset,
    src: apiUrl(asset.src).toString(),
  }
}

export async function listMedia(): Promise<MediaFile[]> {
  const response = await fetch(apiUrl('/api/assets'))
  if (!response.ok) throw new Error(await readApiError(response))

  const payload: unknown = await response.json()
  if (!Array.isArray(payload)) {
    throw new Error('The media service returned an invalid asset list.')
  }
  return payload.map(parseMediaFile).map(normalizeAsset)
}

export async function uploadMedia(file: File): Promise<MediaFile> {
  const form = new FormData()
  form.append('file', file)

  const response = await fetch(apiUrl('/api/assets'), {
    method: 'POST',
    body: form,
  })
  if (!response.ok) throw new Error(await readApiError(response))

  const payload: unknown = await response.json()
  return normalizeAsset(parseMediaFile(payload))
}

export async function deleteMedia(assetId: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/assets/${encodeURIComponent(assetId)}`), {
    method: 'DELETE',
  })
  if (!response.ok) throw new Error(await readApiError(response))
}
