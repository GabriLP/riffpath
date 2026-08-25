import { describe, expect, it } from 'vitest'
import { applyReferenceConsensus, applyReferenceFingering, classifySectionName, compareWithReference, compareWithReferences, parseMusicXml, type ReferenceTab } from './referenceTab'
import type { TranscribedNote } from './types'

const xml = `<?xml version="1.0"?><score-partwise version="4.0">
<work><work-title>Test Riff</work-title></work><part-list><score-part id="P1"><part-name>Electric Guitar</part-name></score-part></part-list>
<part id="P1"><measure number="1"><attributes><divisions>4</divisions></attributes><direction><sound tempo="120"/></direction>
<note><pitch><step>E</step><octave>2</octave></pitch><duration>4</duration><notations><technical><string>6</string><fret>0</fret></technical></notations></note>
<note><chord/><pitch><step>B</step><octave>2</octave></pitch><duration>4</duration><notations><technical><string>5</string><fret>2</fret></technical></notations></note>
<note><pitch><step>G</step><octave>2</octave></pitch><duration>2</duration><notations><technical><string>6</string><fret>3</fret></technical></notations></note>
</measure></part></score-partwise>`

describe('MusicXML reference tablature', () => {
  it('reads tempo, polyphony, rhythm and technical positions', () => {
    const tab = parseMusicXml(xml)
    expect(tab).toMatchObject({ title: 'Test Riff', bpm: 120 })
    expect(tab.notes).toEqual([
      { beat: 0, durationBeats: 1, pitchMidi: 40, string: 6, fret: 0 },
      { beat: 0, durationBeats: 1, pitchMidi: 47, string: 5, fret: 2 },
      { beat: 1, durationBeats: .5, pitchMidi: 43, string: 6, fret: 3 },
    ])
  })

  it('recognizes rehearsal marks and structural direction words', () => {
    const structured = `<?xml version="1.0"?><score-partwise><part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list><part id="P1">
      <measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes><direction><direction-type><rehearsal>Intro</rehearsal></direction-type></direction><note><pitch><step>E</step><octave>2</octave></pitch><duration>4</duration></note></measure>
      <measure number="2"><direction><direction-type><words>turn distortion on</words></direction-type></direction><note><pitch><step>F</step><octave>2</octave></pitch><duration>4</duration></note></measure>
      <measure number="3"><direction><direction-type><words>Chorus 1</words></direction-type></direction><note><pitch><step>G</step><octave>2</octave></pitch><duration>4</duration></note></measure>
    </part></score-partwise>`
    expect(parseMusicXml(structured).sections).toEqual([
      { name: 'Intro', kind: 'intro', startBeat: 0, endBeat: 8, source: 'rehearsal', confidence: .98 },
      { name: 'Chorus 1', kind: 'chorus', startBeat: 8, endBeat: 12, source: 'marker', confidence: .9 },
    ])
    expect(classifySectionName('Pre-Ritornello 2')).toBe('pre-chorus')
    expect(classifySectionName('BREAKDOWN')).toBe('breakdown')
  })

  it('aligns matching pitches and can adopt only verified fingering', () => {
    const audio: TranscribedNote[] = [
      { startTimeSeconds: .1, durationSeconds: .4, pitchMidi: 40, amplitude: .8, pitchBends: [], string: 5, fret: 7 },
      { startTimeSeconds: .12, durationSeconds: .4, pitchMidi: 47, amplitude: .8, pitchBends: [], string: 6, fret: 7 },
      { startTimeSeconds: .6, durationSeconds: .2, pitchMidi: 43, amplitude: .8, pitchBends: [], string: 5, fret: 10 },
    ]
    const reference = parseMusicXml(xml)
    const comparison = compareWithReference(audio, reference)
    expect(comparison.exactMatches).toBe(3)
    expect(comparison.agreement).toBe(1)
    expect(applyReferenceFingering(audio, reference, comparison).map(({ string, fret }) => [string, fret])).toEqual([[6, 0], [5, 2], [6, 3]])
  })

  it('keeps repeated notes monotonic and reports gaps instead of reusing a note', () => {
    const audio: TranscribedNote[] = [
      { startTimeSeconds: 0, durationSeconds: .2, pitchMidi: 40, amplitude: .8, pitchBends: [], string: 6, fret: 0 },
      { startTimeSeconds: .3, durationSeconds: .2, pitchMidi: 40, amplitude: .8, pitchBends: [], string: 6, fret: 0 },
      { startTimeSeconds: .6, durationSeconds: .2, pitchMidi: 43, amplitude: .8, pitchBends: [], string: 6, fret: 3 },
    ]
    const reference: ReferenceTab = {
      title: 'Repeated', bpm: 100,
      notes: [
        { beat: 0, durationBeats: 1, pitchMidi: 40, string: 6, fret: 0 },
        { beat: 1, durationBeats: 1, pitchMidi: 40, string: 6, fret: 0 },
        { beat: 2, durationBeats: 1, pitchMidi: 43, string: 6, fret: 3 },
      ],
    }
    const comparison = compareWithReference(audio, reference)
    expect(comparison.exactMatches).toBe(3)
    expect(comparison.fingeringMatches).toBe(3)
    expect(comparison.missingReferenceIndices).toEqual([])
    expect(comparison.extraAudioIndices).toEqual([])
  })

  it('uses the majority fingering when several references agree', () => {
    const audio: TranscribedNote[] = [
      { startTimeSeconds: 0, durationSeconds: .2, pitchMidi: 40, amplitude: .8, pitchBends: [], string: null, fret: null },
      { startTimeSeconds: .5, durationSeconds: .2, pitchMidi: 43, amplitude: .8, pitchBends: [], string: null, fret: null },
    ]
    const makeTab = (first: [number, number]): ReferenceTab => ({
      title: 'source', bpm: 100,
      notes: [
        { beat: 0, durationBeats: 1, pitchMidi: 40, string: first[0], fret: first[1] },
        { beat: 1, durationBeats: 1, pitchMidi: 43, string: 6, fret: 3 },
      ],
    })
    const set = compareWithReferences(audio, [
      { name: 'A', tab: makeTab([6, 0]) },
      { name: 'B', tab: makeTab([6, 0]) },
      { name: 'C', tab: makeTab([5, 5]) },
    ])
    expect(set?.primaryIndex).toBe(0)
    expect(set?.consensusMatches.map(({ string, fret, votes }) => [string, fret, votes])).toEqual([[6, 0, 2], [6, 3, 3]])
    expect(applyReferenceConsensus(audio, set!).map(({ string, fret }) => [string, fret])).toEqual([[6, 0], [6, 3]])
  })

  it('leaves a fingering conflict unresolved when no majority exists', () => {
    const audio: TranscribedNote[] = [{ startTimeSeconds: 0, durationSeconds: .2, pitchMidi: 40, amplitude: .8, pitchBends: [], string: null, fret: null }]
    const makeTab = (string: number, fret: number): ReferenceTab => ({ title: 'source', bpm: 100, notes: [{ beat: 0, durationBeats: 1, pitchMidi: 40, string, fret }] })
    const set = compareWithReferences(audio, [
      { name: 'A', tab: makeTab(6, 0) },
      { name: 'B', tab: makeTab(5, 5) },
      { name: 'C', tab: makeTab(4, 10) },
    ])
    expect(set?.consensusMatches).toEqual([])
    expect(applyReferenceConsensus(audio, set!).map(({ string, fret }) => [string, fret])).toEqual([[null, null]])
  })
})
