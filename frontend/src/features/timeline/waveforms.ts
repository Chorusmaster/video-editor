import { shallowReactive } from 'vue'
import { getMediaWaveform } from '@/features/media/api/media.api'

/** Levels per second in the waveforms the backend sends. */
export const WAVEFORM_RATE = 100

const EMPTY = new Uint8Array()
const waveforms = shallowReactive(new Map<string, Uint8Array>())

/** Peak levels of a media file; empty until they arrive, or without sound. */
export function waveformFor(mediaId: string): Uint8Array {
  const known = waveforms.get(mediaId)
  if (known) return known
  // Deferred, because this runs while a component renders.
  queueMicrotask(() => {
    if (waveforms.has(mediaId)) return
    waveforms.set(mediaId, EMPTY)
    getMediaWaveform(mediaId).then(
      (levels) => waveforms.set(mediaId, levels),
      (error: unknown) => console.error('Unable to load a waveform.', error),
    )
  })
  return EMPTY
}

/** Loudest level between two moments of the source, from 0 to 1. */
export function peakBetween(levels: Uint8Array, from: number, to: number): number {
  const first = Math.max(0, Math.floor(from * WAVEFORM_RATE))
  const last = Math.min(levels.length, Math.max(first + 1, Math.ceil(to * WAVEFORM_RATE)))
  let peak = 0
  for (let index = first; index < last; index += 1) peak = Math.max(peak, levels[index]!)
  return peak / 255
}
