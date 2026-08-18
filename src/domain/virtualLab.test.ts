import { describe, expect, it } from 'vitest'
import { runVirtualLab } from './virtualLab'

describe('virtual guitar lab', () => {
  it('passes the deterministic pitch, signal and timing corpus', () => {
    const report = runVirtualLab()
    expect(report.total).toBe(13)
    expect(report.passed).toBe(report.total)
    expect(report.checks.filter((check) => check.id.startsWith('pitch-'))).toHaveLength(7)
  })
})
