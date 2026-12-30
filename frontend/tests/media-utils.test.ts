import { describe, expect, it } from 'vitest'

import { getMediaType } from '@/features/media/utils/media.utils'

describe('getMediaType', () => {
  it.each([
    ['image/png', 'image'],
    ['video/mp4', 'video'],
    ['audio/mpeg', 'audio'],
  ])('detects %s', (mimeType, expected) => {
    const file = new File(['media'], 'asset', { type: mimeType })
    expect(getMediaType(file)).toBe(expected)
  })

  it('rejects unsupported media types', () => {
    const file = new File(['data'], 'asset.txt', { type: 'text/plain' })
    expect(getMediaType(file)).toBeNull()
  })
})
