import { describe, expect, it } from 'vitest'
import * as alphaTab from '@coderline/alphatab'
import { referenceSourcesFromScore } from './guitarProTab'

describe('Guitar Pro reference import', () => {
  it('preserves timing, pitch, string and fret from the semantic score', () => {
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex('\\title "Demo" \\tempo 80 . :4 0.1 3.1 0.6 |')
    const source = referenceSourcesFromScore(score, 'demo.gp5')[0]
    expect(source).toBeTruthy()
    expect(source.tab).toMatchObject({ title: 'Demo', bpm: 80 })
    expect(source.tab.notes.map((note) => ({ beat: note.beat, pitchMidi: note.pitchMidi, string: note.string, fret: note.fret }))).toEqual([
      { beat: 0, pitchMidi: 64, string: 1, fret: 0 },
      { beat: 1, pitchMidi: 67, string: 1, fret: 3 },
      { beat: 2, pitchMidi: 40, string: 6, fret: 0 },
    ])
  })

  it('keeps Guitar Pro section markers as semantic song regions', () => {
    const score = alphaTab.importer.ScoreLoader.loadAlphaTex('\\tempo 120 . 0.6 | 3.6 |')
    score.masterBars[0].section = { marker: 'A', text: 'Intro' } as alphaTab.model.Section
    score.masterBars[1].section = { marker: 'B', text: 'Verse 1' } as alphaTab.model.Section
    const sections = referenceSourcesFromScore(score, 'sections.gp')[0].tab.sections
    expect(sections).toEqual([
      { name: 'Intro', kind: 'intro', startBeat: 0, endBeat: 4, source: 'marker', confidence: .99 },
      { name: 'Verse 1', kind: 'verse', startBeat: 4, endBeat: 8, source: 'marker', confidence: .99 },
    ])
  })
})
