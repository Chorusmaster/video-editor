import type { TextContent } from '@/shared/types'

export interface TextPreset {
  id: string
  label: string
  text: TextContent
}

const BASE: TextContent = {
  content: 'Text',
  fontFamily: 'Arial',
  fontSize: 96,
  bold: false,
  italic: false,
  align: 'center',
  color: '#ffffff',
  strokeColor: '#000000',
  strokeWidth: 0,
}

export const DEFAULT_TEXT = BASE

export const textPresets: readonly TextPreset[] = [
  { id: 'plain', label: 'Plain text', text: BASE },
  {
    id: 'title',
    label: 'Title',
    text: { ...BASE, content: 'Title', fontSize: 180, bold: true },
  },
  {
    id: 'outlined',
    label: 'Outlined',
    text: { ...BASE, content: 'Outlined', fontFamily: 'Impact', fontSize: 130, strokeWidth: 10 },
  },
  {
    id: 'caption',
    label: 'Caption',
    text: { ...BASE, content: 'Caption', fontSize: 64, backgroundColor: '#000000' },
  },
]

// Exports use the picture drawn here, so any font the browser has is safe.
// Rubik comes with the editor; the others depend on the operating system.
export const fontFamilies = [
  'Rubik',
  'Arial',
  'Arial Black',
  'Comic Sans MS',
  'Courier New',
  'Georgia',
  'Impact',
  'Segoe UI',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
]
