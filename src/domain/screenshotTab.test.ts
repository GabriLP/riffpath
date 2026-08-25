import { describe, expect, it } from 'vitest'
import { tabFromScreenshotMarks } from './screenshotTab'

describe('screenshot tab tracing', () => {
  it('maps visual position, string and fret to a playable reference', () => {
    const tab = tabFromScreenshotMarks([
      { id: 'a', x: .5, string: 6, fret: 3 },
      { id: 'b', x: 0, string: 1, fret: 0 },
    ], 2, 80)
    expect(tab.notes).toEqual([
      { beat: 0, durationBeats: .5, pitchMidi: 64, string: 1, fret: 0 },
      { beat: 4, durationBeats: .5, pitchMidi: 43, string: 6, fret: 3 },
    ])
  })
})
