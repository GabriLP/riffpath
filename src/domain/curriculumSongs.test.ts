import { describe, expect, it } from 'vitest'
import { curriculum } from './curriculum'
import { songApplicationsFor } from './curriculumSongs'

describe('song-backed curriculum', () => {
  it('pairs every fundamental mission with multiple real-song applications', () => {
    curriculum.forEach((unit) => {
      const applications = songApplicationsFor(unit.id)
      expect(applications.length, unit.id).toBeGreaterThanOrEqual(3)
      expect(applications.some((item) => item.readiness === 'ora'), unit.id).toBe(true)
    })
  })
})
