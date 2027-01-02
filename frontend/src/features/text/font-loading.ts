import { shallowRef } from 'vue'
import type { Project, TextContent } from '@/shared/types'
import { applyTextCase } from './text-case'

// Changes whenever a font arrives, so that measured and drawn text refreshes.
const revision = shallowRef(0)
const requested = new Set<string>()

export function fontFor(text: TextContent): string {
  const style = text.italic ? 'italic ' : ''
  const weight = text.bold ? 'bold ' : ''
  return `${style}${weight}${text.fontSize}px "${text.fontFamily.replaceAll('"', '')}", sans-serif`
}

/**
 * Canvas does not wait for web fonts. This makes the calling render depend on
 * them and requests the parts that the text needs.
 */
export function trackFont(text: TextContent): void {
  void revision.value
  if (!document.fonts) return
  const characters = [...new Set(applyTextCase(text))].sort().join('')
  const key = `${text.fontFamily}|${text.bold}|${text.italic}|${characters}`
  if (requested.has(key)) return
  requested.add(key)
  document.fonts.load(fontFor(text), characters || ' ').then(
    (faces) => { if (faces.length > 0) revision.value += 1 },
    (error: unknown) => console.error(`Unable to load the font ${text.fontFamily}.`, error),
  )
}

/** Registers an uploaded font; the browser downloads it when it is first used. */
export function registerFont(family: string, src: string): void {
  if (!document.fonts || typeof FontFace === 'undefined') return
  document.fonts.add(new FontFace(family, `url(${JSON.stringify(src)})`))
  // Text with this font may have been drawn with a fallback already.
  requested.clear()
  revision.value += 1
}

/** Waits for every font a project needs, before its text is drawn for export. */
export async function loadProjectFonts(project: Project): Promise<void> {
  if (!document.fonts) return
  const texts = project.tracks.flatMap((track) => track.clips.flatMap((clip) => clip.text ?? []))
  await Promise.allSettled(texts.map((text) =>
    document.fonts.load(fontFor(text), applyTextCase(text) || ' ')))
}
