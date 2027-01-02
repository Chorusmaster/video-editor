import { flushPromises } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'

import { getMediaWaveform } from '@/features/media/api/media.api'
import { peakBetween, waveformFor } from '@/features/timeline/waveforms'

vi.mock('@/features/media/api/media.api', () => ({ getMediaWaveform: vi.fn() }))

it('requests each waveform once and finds the loudest level in a range', async () => {
  vi.mocked(getMediaWaveform).mockResolvedValue(Uint8Array.from([0, 51, 255, 102]))
  expect(waveformFor('a')).toHaveLength(0)
  waveformFor('a')
  await flushPromises()

  const levels = waveformFor('a')
  expect(getMediaWaveform).toHaveBeenCalledTimes(1)
  expect(peakBetween(levels, 0, 0.02)).toBeCloseTo(0.2)
  expect(peakBetween(levels, 0.01, 0.04)).toBe(1)
  expect(peakBetween(levels, 5, 6)).toBe(0)
})
