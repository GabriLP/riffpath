import { describe, expect, it } from 'vitest'
import { estimateCalibrationOffset, median } from './calibration'

describe('calibration statistics', () => {
  it('computes medians for odd and even samples', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([1, 2, 3, 4])).toBe(2.5)
  })

  it('rejects implausible values and robustly removes an outlier', () => {
    const estimate = estimateCalibrationOffset([72, 75, 71, 74, 320, 900])
    expect(estimate.offsetMs).toBe(73)
    expect(estimate.accepted).toHaveLength(4)
    expect(estimate.rejected).toEqual(expect.arrayContaining([320, 900]))
  })
})
