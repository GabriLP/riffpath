import { describe, expect, it } from 'vitest'
import { repertoireManifests } from './repertoirePassport'
import { techniqueMicroLessons } from './techniqueMicroLessons'

describe('song-linked technique lessons', () => {
  it('covers every lesson referenced by the thirty curated manifests', () => {
    const ids = new Set(techniqueMicroLessons.map((lesson) => lesson.id))
    const referenced = repertoireManifests.flatMap((manifest) => manifest.sections.map((section) => section.lessonId))
    expect(referenced.every((id) => ids.has(id))).toBe(true)
  })
})
