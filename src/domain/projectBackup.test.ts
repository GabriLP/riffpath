import { describe, expect, it } from 'vitest'
import { decodeBackup, encodeBackup } from './projectBackup'
import type { PersonalLesson } from './personalLessons'

const lesson = { lesson: { id: 'x', title: 'Riff', subtitle: 'Demo', bpm: 90, tuning: ['E'], focus: 'Test', notes: [{ id: 'n', name: 'E2', midi: 40, string: 6, fret: 0, beat: 0, duration: 1 }] }, savedAt: 10 } satisfies PersonalLesson

describe('portable project backup', () => {
  it('round-trips lessons, settings and binary audio exactly', () => {
    const audioBytes = new Uint8Array(44); audioBytes.set([1, 2, 3, 255])
    const encoded = encodeBackup({ lessons: [lesson], settings: { 'riffpath-fps': '120' }, audio: [{ id: 'a', name: 'a.wav', mimeType: 'audio/wav', savedAt: 12, bytes: audioBytes.buffer }] })
    const decoded = decodeBackup(encoded)
    expect(decoded.lessons[0].lesson.title).toBe('Riff')
    expect(decoded.settings['riffpath-fps']).toBe('120')
    expect([...new Uint8Array(decoded.audio[0].bytes).slice(0, 4)]).toEqual([1, 2, 3, 255])
    expect(decoded.preview).toMatchObject({ lessons: 1, audioFiles: 1, audioBytes: 44 })
  })

  it('rejects foreign and truncated files', () => {
    expect(() => decodeBackup(new TextEncoder().encode('not a backup file').buffer)).toThrow()
    const valid = encodeBackup({ lessons: [], settings: {}, audio: [] })
    expect(() => decodeBackup(valid.slice(0, 10))).toThrow()
  })

  it('rejects invalid lesson data before restore', () => {
    const valid = encodeBackup({ lessons: [], settings: {}, audio: [] })
    const bytes = new Uint8Array(valid)
    const manifestLength = new DataView(valid).getUint32(8, true)
    const manifest = JSON.parse(new TextDecoder().decode(bytes.slice(12, 12 + manifestLength)))
    manifest.lessons = [{ lesson: { id: 'bad', title: 'Bad', bpm: 90, notes: [] }, savedAt: 1 }]
    const changed = new TextEncoder().encode(JSON.stringify(manifest))
    const archive = new Uint8Array(12 + changed.length); archive.set(bytes.slice(0, 8)); new DataView(archive.buffer).setUint32(8, changed.length, true); archive.set(changed, 12)
    expect(() => decodeBackup(archive.buffer)).toThrow('Dati del profilo')
  })
})
