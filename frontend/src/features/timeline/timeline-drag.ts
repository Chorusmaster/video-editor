import { shallowRef } from 'vue'
import type { TextContent } from '@/shared/types'

export type TimelineDragDescriptor =
  | { kind: 'media'; mediaId: string }
  | { kind: 'text'; text: TextContent }
  | {
      kind: 'clip'
      trackId: string
      clipId: string
      grabOffsetFrames: number
    }

export const activeTimelineDrag = shallowRef<TimelineDragDescriptor | null>(null)

let nativeDragImage: HTMLCanvasElement | null = null

export function beginTimelineDrag(descriptor: TimelineDragDescriptor): void {
  activeTimelineDrag.value = descriptor
}

export function clearTimelineDrag(): void {
  activeTimelineDrag.value = null
  clearNativeDragImage()
}

export function hideNativeDragImage(dataTransfer: DataTransfer): void {
  clearNativeDragImage()
  const transparentImage = document.createElement('canvas')
  transparentImage.width = 1
  transparentImage.height = 1
  transparentImage.style.position = 'fixed'
  transparentImage.style.left = '-1px'
  transparentImage.style.top = '-1px'
  transparentImage.style.pointerEvents = 'none'
  document.body.appendChild(transparentImage)
  nativeDragImage = transparentImage
  dataTransfer.setDragImage(transparentImage, 0, 0)
}

export function clearNativeDragImage(): void {
  nativeDragImage?.remove()
  nativeDragImage = null
}
