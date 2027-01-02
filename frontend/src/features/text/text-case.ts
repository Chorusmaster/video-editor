import type { TextContent } from '@/shared/types'

/** The text as shown; what the user typed stays unchanged. */
export function applyTextCase(text: TextContent): string {
  if (text.textCase === 'upper') return text.content.toUpperCase()
  if (text.textCase === 'lower') return text.content.toLowerCase()
  return text.content
}
