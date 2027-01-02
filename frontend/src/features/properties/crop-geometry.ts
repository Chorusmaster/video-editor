import { MIN_CROP_SIZE } from '@/features/preview/clip-properties'
import type { ClipCrop } from '@/shared/types'

export type CropHandle = 'move' | 'n' | 's' | 'e' | 'w' | 'nw' | 'ne' | 'sw' | 'se'

export const NO_CROP: Readonly<ClipCrop> = { left: 0, top: 0, right: 0, bottom: 0 }

/**
 * Applies a drag to a crop. Everything is in percent of the source picture;
 * `ratio` is the locked width-to-height ratio in those same percent units.
 */
export function dragCrop(
  start: ClipCrop,
  handle: CropHandle,
  deltaX: number,
  deltaY: number,
  ratio: number | null = null,
): ClipCrop {
  if (handle === 'move') {
    const x = clamp(deltaX, -start.left, start.right)
    const y = clamp(deltaY, -start.top, start.bottom)
    return {
      left: start.left + x,
      right: start.right - x,
      top: start.top + y,
      bottom: start.bottom - y,
    }
  }

  const crop = { ...start }
  if (handle.includes('w')) crop.left = clamp(start.left + deltaX, 0, 100 - start.right - MIN_CROP_SIZE)
  if (handle.includes('e')) crop.right = clamp(start.right - deltaX, 0, 100 - start.left - MIN_CROP_SIZE)
  if (handle.includes('n')) crop.top = clamp(start.top + deltaY, 0, 100 - start.bottom - MIN_CROP_SIZE)
  if (handle.includes('s')) crop.bottom = clamp(start.bottom - deltaY, 0, 100 - start.top - MIN_CROP_SIZE)
  if (ratio === null || handle.length === 1) return crop

  // The corner opposite the dragged one stays in place.
  const availableWidth = 100 - (handle.includes('w') ? start.right : start.left)
  const availableHeight = 100 - (handle.includes('n') ? start.bottom : start.top)
  const smallest = Math.max(MIN_CROP_SIZE, MIN_CROP_SIZE * ratio)
  const wanted = Math.max(100 - crop.left - crop.right, (100 - crop.top - crop.bottom) * ratio)
  const width = clamp(wanted, smallest, Math.min(availableWidth, availableHeight * ratio))
  const height = width / ratio
  if (handle.includes('w')) crop.left = 100 - crop.right - width
  else crop.right = 100 - crop.left - width
  if (handle.includes('n')) crop.top = 100 - crop.bottom - height
  else crop.bottom = 100 - crop.top - height
  return crop
}

/** Largest crop with the given ratio, centred on the picture. */
export function cropToRatio(ratio: number): ClipCrop {
  const width = Math.min(100, 100 * ratio)
  const height = Math.min(100, 100 / ratio)
  return {
    left: (100 - width) / 2,
    right: (100 - width) / 2,
    top: (100 - height) / 2,
    bottom: (100 - height) / 2,
  }
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.max(minimum, Math.min(maximum, value))
}
