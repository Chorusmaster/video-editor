export type ShortcutCategory = 'Playback' | 'Editing' | 'Timeline' | 'Project'

export interface ShortcutDefinition {
  id: ShortcutId
  label: string
  category: ShortcutCategory
  /** Modifiers followed by a physical key code, for example `Ctrl+Shift+KeyZ`. */
  defaultKeys: string | null
  /** Whether it also works while the user is typing in a text field. */
  allowInInput?: boolean
}

export type ShortcutId =
  | 'play-pause'
  | 'previous-frame'
  | 'next-frame'
  | 'back-second'
  | 'forward-second'
  | 'go-to-start'
  | 'go-to-end'
  | 'undo'
  | 'redo'
  | 'split'
  | 'delete-left'
  | 'delete-right'
  | 'duplicate'
  | 'delete'
  | 'toggle-keyframe'
  | 'add-text'
  | 'toggle-snapping'
  | 'toggle-preview-axis'
  | 'zoom-in'
  | 'zoom-out'
  | 'save-project'
  | 'save-copy'
  | 'open-project'
  | 'new-project'
  | 'export'
  | 'show-shortcuts'
