import { apiUrl, readApiError } from '@/shared/api'
import type {
  Clip,
  ClipCrop,
  ClipTransform,
  ClipTransformProperty,
  Effect,
  EffectType,
  Project,
  ProjectMediaReference,
  TextContent,
  Track,
  TrackType,
} from '@/shared/types'
import {
  createEmptyClipKeyframes,
  DEFAULT_CLIP_TRANSFORM,
  isValidClipCrop,
  isValidClipKeyframes,
  isValidClipTransform,
} from '@/features/preview/clip-properties'

export interface ProjectSummary {
  id: string
  name: string
  updatedAt: number
  width?: number
  height?: number
  frameRate?: number
  durationFrames?: number
  clipCount?: number
  coverAssetId?: string
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

const transformProperties: ClipTransformProperty[] = [
  'positionX',
  'positionY',
  'scale',
  'rotation',
  'opacity',
]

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
    || !Number.isFinite(value.value)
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

function parseClipTransform(value: unknown): ClipTransform {
  if (value === undefined) return { ...DEFAULT_CLIP_TRANSFORM }
  if (
    !isRecord(value)
    || Object.keys(value).some((property) => !transformProperties.includes(property as ClipTransformProperty))
  ) {
    throw new Error('The project service returned an invalid clip transform.')
  }

  const transform = { ...DEFAULT_CLIP_TRANSFORM }
  for (const property of transformProperties) {
    const propertyValue = value[property]
    if (propertyValue === undefined) continue
    if (typeof propertyValue !== 'number' || !Number.isFinite(propertyValue)) {
      throw new Error('The project service returned an invalid clip transform.')
    }
    transform[property] = propertyValue
  }
  if (!isValidClipTransform(transform)) {
    throw new Error('The project service returned an invalid clip transform.')
  }
  return transform
}

function parseClipKeyframes(value: unknown, duration: number): Clip['keyframes'] {
  if (value === undefined) return createEmptyClipKeyframes()
  if (
    !isRecord(value)
    || Object.keys(value).some((property) => !transformProperties.includes(property as ClipTransformProperty))
  ) {
    throw new Error('The project service returned invalid clip keyframes.')
  }

  const keyframes = createEmptyClipKeyframes()
  for (const property of transformProperties) {
    const entries = value[property]
    if (entries === undefined) continue
    if (!Array.isArray(entries)) throw new Error('The project service returned invalid clip keyframes.')
    keyframes[property] = entries.map((entry) => {
      if (
        !isRecord(entry)
        || Object.keys(entry).some((field) => field !== 'frame' && field !== 'value')
        || !isInteger(entry.frame)
        || typeof entry.value !== 'number'
        || !Number.isFinite(entry.value)
      ) {
        throw new Error('The project service returned invalid clip keyframes.')
      }
      return { frame: entry.frame, value: entry.value }
    })
  }
  if (!isValidClipKeyframes(keyframes, duration)) {
    throw new Error('The project service returned invalid clip keyframes.')
  }
  return keyframes
}

function parseCrop(value: unknown): ClipCrop {
  const sides = isRecord(value)
    ? [value.left, value.top, value.right, value.bottom]
    : []
  if (sides.length === 4 && sides.every((side) => typeof side === 'number')) {
    const [left, top, right, bottom] = sides as [number, number, number, number]
    const crop = { left, top, right, bottom }
    if (isValidClipCrop(crop)) return crop
  }
  throw new Error('The project service returned an invalid clip crop.')
}

function parseText(value: unknown): TextContent {
  if (
    !isRecord(value)
    || typeof value.content !== 'string'
    || typeof value.fontSize !== 'number'
    || !(value.fontSize > 0)
    || typeof value.bold !== 'boolean'
    || typeof value.italic !== 'boolean'
    || (value.align !== 'left' && value.align !== 'center' && value.align !== 'right')
    || typeof value.strokeWidth !== 'number'
    || !(value.strokeWidth >= 0)
  ) {
    throw new Error('The project service returned an invalid text clip.')
  }
  return {
    content: value.content,
    fontFamily: requiredString(value, 'fontFamily'),
    fontSize: value.fontSize,
    bold: value.bold,
    italic: value.italic,
    align: value.align,
    ...(value.textCase === 'upper' || value.textCase === 'lower'
      ? { textCase: value.textCase }
      : {}),
    color: requiredString(value, 'color'),
    strokeColor: requiredString(value, 'strokeColor'),
    strokeWidth: value.strokeWidth,
    ...(typeof value.backgroundColor === 'string'
      ? { backgroundColor: value.backgroundColor }
      : {}),
  }
}

function parseClip(value: unknown): Clip {
  if (!isRecord(value)) throw new Error('The project service returned an invalid clip.')
  const { startFrame, endFrame, sourceOffsetFrame, volume, effects } = value
  if (
    !isInteger(startFrame)
    || startFrame < 0
    || !isInteger(endFrame)
    || endFrame <= startFrame
    || !isInteger(sourceOffsetFrame)
    || sourceOffsetFrame < 0
    || (volume !== undefined && (typeof volume !== 'number' || !Number.isFinite(volume)))
    || !Array.isArray(effects)
  ) {
    throw new Error('The project service returned an invalid clip.')
  }
  const duration = endFrame - startFrame
  return {
    id: requiredString(value, 'id'),
    ...(value.text === undefined
      ? { mediaId: requiredString(value, 'mediaId') }
      : { text: parseText(value.text) }),
    ...(value.crop === undefined ? {} : { crop: parseCrop(value.crop) }),
    startFrame,
    endFrame,
    sourceOffsetFrame,
    ...(typeof volume === 'number' ? { volume } : {}),
    transform: parseClipTransform(value.transform),
    keyframes: parseClipKeyframes(value.keyframes, duration),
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
    || value.width <= 0
    || !isInteger(value.height)
    || value.height <= 0
    || typeof value.frameRate !== 'number'
    || !Number.isFinite(value.frameRate)
    || value.frameRate <= 0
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
  const clipIds = tracks.flatMap((track) => track.clips.flatMap((clip) => clip.mediaId ?? []))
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
    ...optionalNumbers(value),
    ...(typeof value.coverAssetId === 'string' ? { coverAssetId: value.coverAssetId } : {}),
  }
}

function optionalNumbers(record: Record<string, unknown>): Partial<ProjectSummary> {
  const details: Partial<ProjectSummary> = {}
  for (const field of ['width', 'height', 'frameRate', 'durationFrames', 'clipCount'] as const) {
    const value = record[field]
    if (typeof value === 'number' && Number.isFinite(value)) details[field] = value
  }
  return details
}

export async function deleteProject(projectId: string): Promise<void> {
  const response = await fetch(apiUrl(`/api/projects/${encodeURIComponent(projectId)}`), {
    method: 'DELETE',
  })
  if (!response.ok) throw new Error(await readApiError(response))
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
