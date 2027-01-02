import type { TextContent } from '@/shared/types'
import { fontFor, trackFont } from './font-loading'
import { applyTextCase } from './text-case'

const LINE_HEIGHT = 1.2
const MAX_CANVAS_SIDE = 8192

export interface TextLayout {
  /** Size of the drawn box in project pixels. */
  width: number
  height: number
  lines: string[]
  padding: number
}

let measuringContext: CanvasRenderingContext2D | null | undefined

export function layoutText(text: TextContent): TextLayout {
  measuringContext ??= document.createElement('canvas').getContext('2d')
  trackFont(text)
  const lines = applyTextCase(text).split('\n')
  if (measuringContext) measuringContext.font = fontFor(text)
  const textWidth = Math.max(1, ...lines.map((line) =>
    measuringContext?.measureText(line).width ?? line.length * text.fontSize * 0.55))
  // Room for the outline and for italics that lean out of their advance width.
  const padding = Math.ceil(text.strokeWidth + text.fontSize * (text.backgroundColor ? 0.25 : 0.12))
  return {
    width: Math.ceil(textWidth) + padding * 2,
    height: Math.ceil(lines.length * text.fontSize * LINE_HEIGHT) + padding * 2,
    lines,
    padding,
  }
}

/**
 * Draws text the same way for the preview and for the export. `pixelRatio` is
 * the number of canvas pixels per project pixel.
 */
export function drawText(canvas: HTMLCanvasElement, text: TextContent, pixelRatio: number): TextLayout {
  const layout = layoutText(text)
  const ratio = Math.min(
    pixelRatio,
    MAX_CANVAS_SIDE / layout.width,
    MAX_CANVAS_SIDE / layout.height,
  )
  canvas.width = Math.max(1, Math.round(layout.width * ratio))
  canvas.height = Math.max(1, Math.round(layout.height * ratio))
  const context = canvas.getContext('2d')
  if (!context) return layout

  context.scale(canvas.width / layout.width, canvas.height / layout.height)
  if (text.backgroundColor && text.content.trim()) {
    context.fillStyle = text.backgroundColor
    context.fillRect(0, 0, layout.width, layout.height)
  }
  context.font = fontFor(text)
  context.textAlign = text.align
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  const x = text.align === 'left'
    ? layout.padding
    : text.align === 'right'
      ? layout.width - layout.padding
      : layout.width / 2
  const lineHeight = text.fontSize * LINE_HEIGHT
  const positions = layout.lines.map((line, index) =>
    [line, layout.padding + lineHeight * (index + 0.5)] as const)
  if (text.strokeWidth > 0) {
    context.strokeStyle = text.strokeColor
    // Half of a stroke is hidden under the fill.
    context.lineWidth = text.strokeWidth * 2
    for (const [line, y] of positions) context.strokeText(line, x, y)
  }
  context.fillStyle = text.color
  for (const [line, y] of positions) context.fillText(line, x, y)
  return layout
}
