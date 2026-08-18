import { describe, expect, it } from 'vitest'
import { GUITAR_TECHNIQUES, techniqueOf } from './guitarTechnique'

describe('guitar techniques', () => {
  it('provides tab notation and an instruction for every technique', () => {
    expect(GUITAR_TECHNIQUES).toHaveLength(7)
    GUITAR_TECHNIQUES.filter((item) => item !== 'normal').forEach((item) => {
      expect(techniqueOf(item).tab).not.toBe('')
      expect(techniqueOf(item).action.length).toBeGreaterThan(20)
    })
  })
})
