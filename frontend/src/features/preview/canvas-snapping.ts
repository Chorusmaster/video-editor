export interface SnapBox {
  centerX: number
  centerY: number
  halfWidth: number
  halfHeight: number
}

export interface SnapResult {
  offsetX: number
  offsetY: number
  /** Positions of the frame lines the box now touches. */
  guideX: number | null
  guideY: number | null
}

export const SNAP_DISTANCE = 8
export const ANGLE_STEP = 15

/** Half-extents of the upright box around a rotated rectangle. */
export function rotatedExtents(halfWidth: number, halfHeight: number, degrees: number) {
  const angle = degrees * Math.PI / 180
  const cosine = Math.abs(Math.cos(angle))
  const sine = Math.abs(Math.sin(angle))
  return {
    halfWidth: halfWidth * cosine + halfHeight * sine,
    halfHeight: halfWidth * sine + halfHeight * cosine,
  }
}

/** Pulls a box to the edges and the centre lines of the frame. */
export function snapToFrame(
  box: SnapBox,
  frame: { width: number; height: number },
  distance = SNAP_DISTANCE,
): SnapResult {
  const horizontal = snapAxis(box.centerX, box.halfWidth, frame.width, distance)
  const vertical = snapAxis(box.centerY, box.halfHeight, frame.height, distance)
  return {
    offsetX: horizontal.offset,
    offsetY: vertical.offset,
    guideX: horizontal.guide,
    guideY: vertical.guide,
  }
}

function snapAxis(center: number, half: number, size: number, distance: number) {
  const candidates = [
    { guide: size / 2, offset: size / 2 - center },
    { guide: 0, offset: half - center },
    { guide: size, offset: size - half - center },
  ].filter(({ offset }) => Math.abs(offset) <= distance)
  candidates.sort((left, right) => Math.abs(left.offset) - Math.abs(right.offset))
  const nearest = candidates[0]
  return { guide: nearest?.guide ?? null, offset: nearest?.offset ?? 0 }
}

export function snapAngle(degrees: number, step = ANGLE_STEP): number {
  // Adding zero turns -0 into 0.
  return Math.round(degrees / step) * step + 0
}
