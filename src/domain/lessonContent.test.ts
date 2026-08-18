import { describe, expect, it } from 'vitest'
import { guidedLessonForUnit, guidedLessons } from './lessonContent'
import { curriculum } from './curriculum'

describe('guided lesson content', () => {
  it('contains a complete theory-to-practice sequence', () => {
    for (const lesson of guidedLessons) {
      expect(lesson.stages.map((stage) => stage.kind)).toEqual([
        'understand', 'observe', 'prepare', 'practice', 'riff', 'review',
      ])
      expect(lesson.outcomes.length).toBeGreaterThanOrEqual(3)
      expect(lesson.visual.ariaLabel.length).toBeGreaterThan(24)
    }
  })

  it('provides guided content for every curriculum unit', () => {
    expect(guidedLessons).toHaveLength(curriculum.length)
    for (const unit of curriculum) expect(guidedLessonForUnit(unit.id)?.curriculumUnitId).toBe(unit.id)
    expect(guidedLessonForUnit('power-chord-roots')?.id).toBe('power-chord-foundations')
    expect(guidedLessonForUnit('missing')).toBeNull()
  })
})
