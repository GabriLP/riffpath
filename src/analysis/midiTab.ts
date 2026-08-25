import { classifySectionName, type ReferenceTabNote, type ReferenceTabSection, type ReferenceTabSource } from './referenceTab'

type MidiMarker = { tick: number; name: string; confidence: number }
type MidiTrackData = { name: string; notes: Array<ReferenceTabNote & { channel: number }>; markers: MidiMarker[]; programs: Set<number> }

/** Minimal, dependency-free SMF reader for reference timing and section markers. */
export function parseMidiReferences(bytes: ArrayBuffer, fileName: string): ReferenceTabSource[] {
  const view = new DataView(bytes)
  const cursor = { value: 0 }
  if (ascii(view, cursor.value, 4) !== 'MThd') throw new Error('Header MIDI non valido.')
  cursor.value += 4
  const headerLength = u32(view, cursor)
  if (headerLength < 6) throw new Error('Header MIDI incompleto.')
  const format = u16(view, cursor)
  const trackCount = u16(view, cursor)
  const division = u16(view, cursor)
  cursor.value = 8 + headerLength
  if (division & 0x8000) throw new Error('I file MIDI con timing SMPTE non sono ancora supportati.')
  if (format > 2 || !trackCount || !division) throw new Error('Struttura MIDI non supportata.')

  const tracks: MidiTrackData[] = []
  const tempos: Array<{ tick: number; bpm: number }> = []
  const globalMarkers: MidiMarker[] = []
  for (let trackIndex = 0; trackIndex < trackCount; trackIndex += 1) {
    if (ascii(view, cursor.value, 4) !== 'MTrk') throw new Error(`Traccia MIDI ${trackIndex + 1} non valida.`)
    cursor.value += 4
    const length = u32(view, cursor)
    const end = Math.min(view.byteLength, cursor.value + length)
    const parsed = parseTrack(view, cursor, end, division, tempos)
    cursor.value = end
    if (!parsed.notes.length) globalMarkers.push(...parsed.markers)
    tracks.push(parsed)
  }
  const bpm = [...tempos].sort((left, right) => left.tick - right.tick)[0]?.bpm ?? 120
  const title = tracks.find((track) => track.name)?.name || fileName.replace(/\.(?:midi?|smf)$/i, '')
  return tracks
    .filter((track) => track.notes.length)
    .map((track, index) => {
      const notes = track.notes
        .map(({ channel: _channel, ...note }) => note)
        .sort((left, right) => left.beat - right.beat || left.pitchMidi - right.pitchMidi)
      const markers = [...globalMarkers, ...track.markers]
      return {
        source: {
          name: `${fileName} · ${track.name || `Traccia ${index + 1}`}`,
          tab: { title, bpm, notes, sections: midiSections(markers, notes, division) },
        },
        guitar: /guitar|chitarra|lead|rhythm/i.test(track.name) || [...track.programs].some((program) => program >= 24 && program <= 31),
      }
    })
    .sort((left, right) => Number(right.guitar) - Number(left.guitar) || right.source.tab.notes.length - left.source.tab.notes.length)
    .map(({ source }) => source)
}

function parseTrack(view: DataView, cursor: { value: number }, end: number, division: number, tempos: Array<{ tick: number; bpm: number }>): MidiTrackData {
  let tick = 0
  let runningStatus = 0
  let name = ''
  const notes: MidiTrackData['notes'] = []
  const markers: MidiMarker[] = []
  const programs = new Set<number>()
  const active = new Map<string, number[]>()
  while (cursor.value < end) {
    tick += variableInt(view, cursor, end)
    let status = view.getUint8(cursor.value++)
    if (status < 0x80) {
      if (!runningStatus) throw new Error('Running status MIDI senza evento precedente.')
      cursor.value -= 1
      status = runningStatus
    } else if (status < 0xf0) runningStatus = status

    if (status === 0xff) {
      const type = view.getUint8(cursor.value++)
      const length = variableInt(view, cursor, end)
      const start = cursor.value
      const value = decodeText(view, start, length)
      if (type === 0x03 && value.trim()) name = value.trim()
      if (type === 0x51 && length === 3) {
        const micros = (view.getUint8(start) << 16) | (view.getUint8(start + 1) << 8) | view.getUint8(start + 2)
        if (micros > 0) tempos.push({ tick, bpm: 60_000_000 / micros })
      }
      if ((type === 0x06 || type === 0x07 || (type === 0x01 && classifySectionName(value) !== 'custom')) && value.trim()) {
        markers.push({ tick, name: value.trim().slice(0, 40), confidence: type === 0x06 ? .98 : .88 })
      }
      cursor.value = Math.min(end, start + length)
      if (type === 0x2f) break
      continue
    }
    if (status === 0xf0 || status === 0xf7) {
      const length = variableInt(view, cursor, end)
      cursor.value = Math.min(end, cursor.value + length)
      continue
    }
    const kind = status & 0xf0
    const channel = status & 0x0f
    const first = view.getUint8(cursor.value++)
    const second = kind === 0xc0 || kind === 0xd0 ? 0 : view.getUint8(cursor.value++)
    if (kind === 0xc0) programs.add(first)
    if (kind !== 0x80 && kind !== 0x90) continue
    const key = `${channel}:${first}`
    if (kind === 0x90 && second > 0) {
      const starts = active.get(key) ?? []
      starts.push(tick)
      active.set(key, starts)
      continue
    }
    const starts = active.get(key)
    const startTick = starts?.shift()
    if (startTick === undefined) continue
    notes.push({ beat: startTick / division, durationBeats: Math.max(.0625, (tick - startTick) / division), pitchMidi: first, string: null, fret: null, channel })
    if (!starts?.length) active.delete(key)
  }
  active.forEach((starts, key) => {
    const [channel, pitchMidi] = key.split(':').map(Number)
    starts.forEach((startTick) => notes.push({ beat: startTick / division, durationBeats: Math.max(.25, (tick - startTick) / division), pitchMidi, string: null, fret: null, channel }))
  })
  return { name, notes, markers, programs }
}

function midiSections(markers: MidiMarker[], notes: ReferenceTabNote[], division: number): ReferenceTabSection[] {
  const unique = markers
    .map((marker) => ({ ...marker, startBeat: marker.tick / division }))
    .sort((left, right) => left.startBeat - right.startBeat || right.confidence - left.confidence)
    .filter((marker, index, values) => index === 0 || marker.startBeat - values[index - 1].startBeat > .01)
  const songEnd = Math.max(...notes.map((note) => note.beat + note.durationBeats), 0)
  return unique.map((marker, index) => ({
    name: marker.name,
    kind: classifySectionName(marker.name),
    startBeat: marker.startBeat,
    endBeat: Math.max(marker.startBeat + .25, unique[index + 1]?.startBeat ?? songEnd),
    source: 'marker',
    confidence: marker.confidence,
  }))
}

function variableInt(view: DataView, cursor: { value: number }, end: number) {
  let value = 0
  for (let count = 0; count < 4 && cursor.value < end; count += 1) {
    const byte = view.getUint8(cursor.value++)
    value = (value << 7) | (byte & 0x7f)
    if (!(byte & 0x80)) return value
  }
  return value
}

function ascii(view: DataView, start: number, length: number) {
  if (start + length > view.byteLength) return ''
  return String.fromCharCode(...Array.from({ length }, (_, index) => view.getUint8(start + index)))
}

function decodeText(view: DataView, start: number, length: number) {
  if (!length || start + length > view.byteLength) return ''
  return new TextDecoder('utf-8').decode(new Uint8Array(view.buffer, view.byteOffset + start, length))
}

function u16(view: DataView, cursor: { value: number }) {
  const value = view.getUint16(cursor.value, false)
  cursor.value += 2
  return value
}

function u32(view: DataView, cursor: { value: number }) {
  const value = view.getUint32(cursor.value, false)
  cursor.value += 4
  return value
}
