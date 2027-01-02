import { describe, expect, it } from 'vitest'

import { cropToRatio, dragCrop, NO_CROP } from '@/features/properties/crop-geometry'

describe('crop geometry', () => {
  it('moves a crop without resizing it or leaving the picture', () => {
    const crop = { left: 10, top: 20, right: 30, bottom: 40 }
    expect(dragCrop(crop, 'move', 100, -100)).toEqual({ left: 40, top: 0, right: 0, bottom: 60 })
  })

  it('keeps the opposite corner and the ratio while resizing', () => {
    const crop = dragCrop(NO_CROP, 'nw', 50, 10, 0.5)
    expect(crop).toMatchObject({ right: 0, bottom: 0 })
    expect(100 - crop.left).toBeCloseTo((100 - crop.top) * 0.5)
  })

  it('always leaves part of the picture visible', () => {
    expect(dragCrop(NO_CROP, 'e', -500, 0).right).toBe(99)
  })

  it('centres the largest crop of a ratio', () => {
    expect(cropToRatio(0.5)).toEqual({ left: 25, right: 25, top: 0, bottom: 0 })
  })
})
