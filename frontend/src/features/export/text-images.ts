import { loadProjectFonts } from '@/features/text/font-loading'
import { drawText } from '@/features/text/text-drawing'
import type { Project } from '@/shared/types'
import type { TextImage } from './renders.api'

/** Draws every visible text clip, sharp enough for the largest size it reaches. */
export async function createTextImages(project: Project): Promise<Record<string, TextImage>> {
  await loadProjectFonts(project)
  const images: Record<string, TextImage> = {}
  for (const clip of project.tracks.flatMap((track) => track.visible ? track.clips : [])) {
    if (!clip.text?.content.trim()) continue
    const scales = clip.keyframes?.scale.map((keyframe) => keyframe.value) ?? []
    const largest = Math.max(...(scales.length > 0 ? scales : [clip.transform?.scale ?? 100])) / 100
    const canvas = document.createElement('canvas')
    const { width, height } = drawText(canvas, clip.text, Math.min(4, Math.max(1, largest)))
    images[clip.id] = { png: canvas.toDataURL('image/png').split(',')[1] ?? '', width, height }
  }
  return images
}
