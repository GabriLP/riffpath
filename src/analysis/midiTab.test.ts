import { describe, expect, it } from 'vitest'
import { parseMidiReferences } from './midiTab'

describe('MIDI reference import', () => {
  it('reads tempo, guitar notes and marker meta-events', () => {
    const track = [
      0x00, 0xff, 0x03, 0x06, ...text('Guitar'),
      0x00, 0xff, 0x06, 0x05, ...text('Intro'),
      0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20,
      0x00, 0xc0, 0x1d,
      0x00, 0x90, 0x40, 0x64,
      0x83, 0x60, 0x80, 0x40, 0x00,
      0x00, 0xff, 0x2f, 0x00,
    ]
    const bytes = new Uint8Array([
      ...text('MThd'), ...u32(6), 0, 1, 0, 1, 1, 0xe0,
      ...text('MTrk'), ...u32(track.length), ...track,
    ])
    const source = parseMidiReferences(bytes.buffer, 'demo.mid')[0]
    expect(source.name).toBe('demo.mid · Guitar')
    expect(source.tab).toMatchObject({ title: 'Guitar', bpm: 120 })
    expect(source.tab.notes).toEqual([{ beat: 0, durationBeats: 1, pitchMidi: 64, string: null, fret: null }])
    expect(source.tab.sections).toEqual([{ name: 'Intro', kind: 'intro', startBeat: 0, endBeat: 1, source: 'marker', confidence: .98 }])
  })
})

const text = (value: string) => [...value].map((character) => character.charCodeAt(0))
const u32 = (value: number) => [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]
