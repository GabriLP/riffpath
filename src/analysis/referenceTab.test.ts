import { describe, expect, it } from 'vitest'
import { applyReferenceFingering, compareWithReference, parseMusicXml } from './referenceTab'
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
})
