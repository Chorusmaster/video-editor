import { apiUrl, readApiError } from '@/shared/api'
import type {
  Clip,
  Effect,
  EffectType,
  Project,
  ProjectMediaReference,
  Track,
  TrackType,
} from '@/shared/types'

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function isEffectType(value: unknown): value is EffectType {
  return value === 'brightness'
    || value === 'contrast'
    || value === 'saturation'
    || value === 'blur'
}

function isTrackType(value: unknown): value is TrackType {
  return value === 'video' || value === 'audio' || value === 'text'
}

function requiredString(record: Record<string, unknown>, field: string): string {
  const value = record[field]
  if (typeof value !== 'string' || !value) {
    throw new Error(`The project service returned an invalid ${field}.`)
  }
  return value
}

function parseEffect(value: unknown): Effect {
  if (!isRecord(value)) throw new Error('The project service returned an invalid effect.')
  const type = value.type
  if (
    !isEffectType(type)
    || typeof value.value !== 'number'
    || typeof value.enabled !== 'boolean'
  ) {
    throw new Error('The project service returned an invalid effect.')
  }
  return {
    id: requiredString(value, 'id'),
    type,
    value: value.value,
    enabled: value.enabled,
  }
}

function parseClip(value: unknown): Clip {
  if (!isRecord(value)) throw new Error('The project service returned an invalid clip.')
  const { startFrame, endFrame, sourceOffsetFrame, volume, effects } = value
  if (
    !isInteger(startFrame)
    || !isInteger(endFrame)
    || !isInteger(sourceOffsetFrame)
    || (volume !== undefined && typeof volume !== 'number')
    || !Array.isArray(effects)
  ) {
    throw new Error('The project service returned an invalid clip.')
  }
  return {
    id: requiredString(value, 'id'),
    mediaId: requiredString(value, 'mediaId'),
    startFrame,
    endFrame,
    sourceOffsetFrame,
    ...(typeof volume === 'number' ? { volume } : {}),
    effects: effects.map(parseEffect),
  }
}

function parseTrack(value: unknown): Track {
  if (!isRecord(value) || !Array.isArray(value.clips)) {
    throw new Error('The project service returned an invalid track.')
  }
  const type = value.type
  if (!isTrackType(type)) {
    throw new Error('The project service returned an invalid track type.')
  }
  if (
    typeof value.muted !== 'boolean'
    || typeof value.locked !== 'boolean'
    || typeof value.visible !== 'boolean'
  ) {
    throw new Error('The project service returned invalid track settings.')
  }
  return {
    id: requiredString(value, 'id'),
    name: requiredString(value, 'name'),
    type,
    clips: value.clips.map(parseClip),
    muted: value.muted,
    locked: value.locked,
    visible: value.visible,
  }
}

function parseMediaReference(value: unknown): ProjectMediaReference {
  if (!isRecord(value)) throw new Error('The project service returned an invalid media reference.')
  return { assetId: requiredString(value, 'assetId') }
}

function parseProject(value: unknown): Project {
  if (
    !isRecord(value)
    || !isInteger(value.width)
    || !isInteger(value.height)
    || typeof value.frameRate !== 'number'
    || !Number.isFinite(value.frameRate)
    || !Array.isArray(value.media)
    || !Array.isArray(value.tracks)
    || !isInteger(value.createdAt)
    || !isInteger(value.updatedAt)
    || (value.durationFrames !== undefined && !isInteger(value.durationFrames))
  ) {
    throw new Error('The project service returned an invalid project.')
  }

  const media = value.media.map(parseMediaReference)
  const tracks = value.tracks.map(parseTrack)
  const mediaIds = media.map((reference) => reference.assetId)
  const clipIds = tracks.flatMap((track) => track.clips.map((clip) => clip.mediaId))
  if (
    new Set(mediaIds).size !== mediaIds.length
    || new Set(clipIds).size !== new Set(mediaIds).size
    || clipIds.some((id) => !mediaIds.includes(id))
  ) {
    throw new Error('The project service returned inconsistent media references.')
  }

  return {
    id: requiredString(value, 'id'),
    name: requiredString(value, 'name'),
    width: value.width,
    height: value.height,
    frameRate: value.frameRate,
    ...(typeof value.durationFrames === 'number' ? { durationFrames: value.durationFrames } : {}),
    media,
    tracks,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  }
}

function parseProjectSummary(value: unknown): ProjectSummary {
  if (!isRecord(value) || !isInteger(value.updatedAt)) {
    throw new Error('The project service returned an invalid project summary.')
  }
  return {
    id: requiredString(value, 'id'),
    name: requiredString(value, 'name'),
    updatedAt: value.updatedAt,
  }
}

export async function listProjects(): Promise<ProjectSummary[]> {
  const response = await fetch(apiUrl('/api/projects'))
  if (!response.ok) throw new Error(await readApiError(response))
  const payload: unknown = await response.json()
  if (!Array.isArray(payload)) throw new Error('The project service returned an invalid project list.')
  return payload.map(parseProjectSummary)
}

export async function saveProject(project: Project): Promise<Project> {
  const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(project.id)}`), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(project),
  })
  if (!response.ok) throw new Error(await readApiError(response))
  return parseProject(await response.json())
}

export async function openProject(projectId: string): Promise<Project> {
  const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(projectId)}`))
  if (!response.ok) throw new Error(await readApiError(response))
  return parseProject(await response.json())
}
