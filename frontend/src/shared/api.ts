export const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'

export function apiUrl(path: string): URL {
  return new URL(path, apiBaseUrl)
}

export async function readApiError(response: Response): Promise<string> {
  const text = await response.text()
  if (!text) return response.statusText || `Request failed (${response.status})`

  try {
    const payload: unknown = JSON.parse(text)
    if (
      typeof payload === 'object'
      && payload !== null
      && 'detail' in payload
      && typeof payload.detail === 'string'
    ) {
      return payload.detail
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
  }

  return text
}
