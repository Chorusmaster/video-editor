const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/

const KEY_LABELS: Record<string, string> = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowUp: '↑',
  ArrowDown: '↓',
  Equal: '=',
  Minus: '-',
  Slash: '/',
  Backslash: '\\',
  Comma: ',',
  Period: '.',
  Semicolon: ';',
  Quote: '\'',
  Backquote: '`',
  BracketLeft: '[',
  BracketRight: ']',
  Escape: 'Esc',
}

// Browsers act on these before the page sees them.
const RESERVED = new Set([
  'Ctrl+KeyN', 'Ctrl+KeyT', 'Ctrl+KeyW',
  'Ctrl+Shift+KeyN', 'Ctrl+Shift+KeyT', 'Ctrl+Shift+KeyW',
  'F5', 'F11', 'F12', 'Tab', 'Shift+Tab', 'Escape', 'Enter',
])

/**
 * Describes a key press by physical key, so a shortcut stays on the same key in
 * every keyboard layout. Returns null while only modifiers are held.
 */
export function keysFromEvent(event: KeyboardEvent): string | null {
  if (!event.code || MODIFIER_CODES.test(event.code)) return null
  return [
    event.ctrlKey || event.metaKey ? 'Ctrl' : '',
    event.altKey ? 'Alt' : '',
    event.shiftKey ? 'Shift' : '',
    event.code,
  ].filter(Boolean).join('+')
}

export function isReserved(keys: string): boolean {
  return RESERVED.has(keys)
}

export function keyParts(keys: string): string[] {
  return keys.split('+').map((part) =>
    KEY_LABELS[part]
      ?? part.replace(/^Key(?=[A-Z]$)|^Digit(?=\d$)/, '').replace(/^Numpad/, 'Num '))
}

export function formatKeys(keys: string): string {
  return keyParts(keys).join('+')
}
