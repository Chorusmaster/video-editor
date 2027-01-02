import { apiUrl, readApiError } from '@/shared/api'

export interface CustomFont {
  id: string
  family: string
  src: string
}

function parseFont(value: unknown): CustomFont {
  const record = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  if (
    typeof record.id !== 'string'
    || typeof record.family !== 'string'
    || typeof record.src !== 'string'
  ) {
    throw new Error('The font service returned an invalid font.')
  }
  return { id: record.id, family: record.family, src: apiUrl(record.src).toString() }
}

export async function listFonts(): Promise<CustomFont[]> {
  const response = await fetch(apiUrl('/api/fonts'))
  if (!response.ok) throw new Error(await readApiError(response))
  const payload: unknown = await response.json()
  if (!Array.isArray(payload)) throw new Error('The font service returned an invalid list.')
  return payload.map(parseFont)
}

export async function uploadFont(file: File): Promise<CustomFont> {
  const form = new FormData()
  form.append('file', file)
  const response = await fetch(apiUrl('/api/fonts'), { method: 'POST', body: form })
  if (!response.ok) throw new Error(await readApiError(response))
  return parseFont(await response.json())
}
