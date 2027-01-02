import { apiUrl, readApiError } from '@/shared/api'
import type { Project } from '@/shared/types'

export type RenderQuality = 'high' | 'medium' | 'low'
export type RenderState = 'queued' | 'rendering' | 'done' | 'failed' | 'cancelled'

export interface RenderStatus {
  id: string
  status: RenderState
  progress: number
  error?: string
}

export interface TextImage {
  /** Base64-encoded PNG. */
  png: string
  width: number
  height: number
}

export interface RenderRequest {
  project: Project
  textImages: Record<string, TextImage>
  height?: number
  quality: RenderQuality
}

const STATES: readonly string[] = ['queued', 'rendering', 'done', 'failed', 'cancelled']

function parseStatus(value: unknown): RenderStatus {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  if (
    typeof record.id !== 'string'
    || typeof record.status !== 'string'
    || !STATES.includes(record.status)
    || typeof record.progress !== 'number'
  ) {
    throw new Error('The export service returned an invalid status.')
  }
  return {
    id: record.id,
    status: record.status as RenderState,
    progress: record.progress,
    ...(typeof record.error === 'string' ? { error: record.error } : {}),
  }
}

export async function startRender(request: RenderRequest): Promise<RenderStatus> {
  const response = await fetch(apiUrl('/api/renders'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (!response.ok) throw new Error(await readApiError(response))
  return parseStatus(await response.json())
}

export async function getRender(id: string): Promise<RenderStatus> {
  const response = await fetch(apiUrl(`/api/renders/${encodeURIComponent(id)}`))
  if (!response.ok) throw new Error(await readApiError(response))
  return parseStatus(await response.json())
}

export async function cancelRender(id: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/renders/${encodeURIComponent(id)}`), { method: 'DELETE' })
  if (!response.ok) throw new Error(await readApiError(response))
}

export function renderFileUrl(id: string): string {
  return apiUrl(`/api/renders/${encodeURIComponent(id)}/file`).toString()
}
