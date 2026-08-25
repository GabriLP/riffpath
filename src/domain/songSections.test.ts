import { describe, expect, it } from 'vitest'
import { compareWithReference, type ReferenceTab } from '../analysis/referenceTab'
import type { TranscribedNote } from '../analysis/types'
import { conflictingSectionIds, resolveSongSection, sectionKindLabel, suggestSongSectionsFromReference, validateSongSections, type NamedSongSection } from './songSections'

const section = (id: string, startSeconds: number, bars: 2 | 4 | 8 = 2): NamedSongSection => ({ id, name: id, kind: 'riff', startSeconds, bars })

describe('named song sections', () => {
  it('keeps a musical section inside the source duration', () => {
    expect(resolveSongSection(section('outro', 58), 120, 60)).toMatchObject({ startSeconds: 56, endSeconds: 60, bars: 2 })
  })

  it('detects overlaps but accepts touching boundaries', () => {
    expect([...conflictingSectionIds([section('a', 0), section('b', 3)], 120, 20)]).toEqual(['a', 'b'])
    expect([...conflictingSectionIds([section('a', 0), section('b', 4)], 120, 20)]).toEqual([])
  })

  it('validates names and overlap per section', () => {
    const sections = [{ ...section('a', 0), name: ' ' }, section('b', 2)]
    expect(validateSongSections(sections, 120, 20).get('a')).toEqual(['Assegna un nome alla sezione.', 'La sezione si sovrappone a un’altra.'])
    expect(validateSongSections(sections, 120, 20).get('b')).toEqual(['La sezione si sovrappone a un’altra.'])
    expect(sectionKindLabel('chorus')).toBe('Ritornello')
  })

  it('aligns imported markers to matching audio instead of assuming zero offset', () => {
    const tab: ReferenceTab = {
      title: 'Structured', bpm: 120,
      notes: [0, 4, 8, 12].map((beat, index) => ({ beat, durationBeats: 1, pitchMidi: 40 + index, string: 6, fret: index })),
      sections: [
        { name: 'Intro', kind: 'intro', startBeat: 0, endBeat: 8, source: 'marker', confidence: .99 },
        { name: 'Chorus', kind: 'chorus', startBeat: 8, endBeat: 16, source: 'marker', confidence: .99 },
      ],
    }
    const audio: TranscribedNote[] = tab.notes.map((note) => ({ startTimeSeconds: 1 + note.beat * .5, durationSeconds: .3, pitchMidi: note.pitchMidi, amplitude: .8, pitchBends: [], string: 6, fret: note.fret }))
    const suggestions = suggestSongSectionsFromReference(tab, compareWithReference(audio, tab), audio, 120, 10)
    expect(suggestions).toEqual([
      { id: 'reference-section-1', name: 'Intro', kind: 'intro', startSeconds: 1, bars: 2 },
      { id: 'reference-section-2', name: 'Chorus', kind: 'chorus', startSeconds: 5, bars: 2 },
    ])
  })
})
