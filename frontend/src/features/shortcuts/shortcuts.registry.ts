import type { ShortcutDefinition } from './shortcuts.types'

export const shortcuts: readonly ShortcutDefinition[] = [
  { id: 'play-pause', label: 'Play / pause', category: 'Playback', defaultKeys: 'Space' },
  { id: 'previous-frame', label: 'Previous frame', category: 'Playback', defaultKeys: 'ArrowLeft' },
  { id: 'next-frame', label: 'Next frame', category: 'Playback', defaultKeys: 'ArrowRight' },
  { id: 'back-second', label: 'Back one second', category: 'Playback', defaultKeys: 'Shift+ArrowLeft' },
  { id: 'forward-second', label: 'Forward one second', category: 'Playback', defaultKeys: 'Shift+ArrowRight' },
  { id: 'go-to-start', label: 'Go to start', category: 'Playback', defaultKeys: 'Home' },
  { id: 'go-to-end', label: 'Go to end', category: 'Playback', defaultKeys: 'End' },

  { id: 'undo', label: 'Undo', category: 'Editing', defaultKeys: 'Ctrl+KeyZ' },
  { id: 'redo', label: 'Redo', category: 'Editing', defaultKeys: 'Ctrl+Shift+KeyZ' },
  { id: 'split', label: 'Split at playhead', category: 'Editing', defaultKeys: 'Ctrl+KeyB' },
  { id: 'delete-left', label: 'Delete left of playhead', category: 'Editing', defaultKeys: 'KeyQ' },
  { id: 'delete-right', label: 'Delete right of playhead', category: 'Editing', defaultKeys: 'KeyW' },
  { id: 'duplicate', label: 'Duplicate clip', category: 'Editing', defaultKeys: 'Ctrl+KeyD' },
  { id: 'delete', label: 'Delete clip or keyframe', category: 'Editing', defaultKeys: 'Delete' },
  { id: 'toggle-keyframe', label: 'Add or remove keyframe', category: 'Editing', defaultKeys: 'KeyK' },
  { id: 'add-text', label: 'Add text', category: 'Editing', defaultKeys: 'KeyT' },

  { id: 'toggle-snapping', label: 'Toggle snapping', category: 'Timeline', defaultKeys: 'KeyN' },
  { id: 'toggle-preview-axis', label: 'Toggle preview axis', category: 'Timeline', defaultKeys: 'KeyS' },
  { id: 'zoom-in', label: 'Zoom in', category: 'Timeline', defaultKeys: 'Ctrl+Equal' },
  { id: 'zoom-out', label: 'Zoom out', category: 'Timeline', defaultKeys: 'Ctrl+Minus' },

  { id: 'save-project', label: 'Save project', category: 'Project', defaultKeys: 'Ctrl+KeyS', allowInInput: true },
  { id: 'save-copy', label: 'Save a copy', category: 'Project', defaultKeys: 'Ctrl+Shift+KeyS', allowInInput: true },
  { id: 'open-project', label: 'Open project', category: 'Project', defaultKeys: 'Ctrl+KeyO', allowInInput: true },
  { id: 'new-project', label: 'New project', category: 'Project', defaultKeys: null, allowInInput: true },
  { id: 'export', label: 'Export video', category: 'Project', defaultKeys: 'Ctrl+KeyE', allowInInput: true },
  { id: 'show-shortcuts', label: 'Keyboard shortcuts', category: 'Project', defaultKeys: 'Ctrl+Slash', allowInInput: true },
]
