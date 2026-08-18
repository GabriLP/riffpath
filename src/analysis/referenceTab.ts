import type { TranscribedNote } from './types'

export type ReferenceTabNote = {
  beat: number
  durationBeats: number
  pitchMidi: number
  string: number | null
  fret: number | null
}

export type ReferenceTab = { title: string; bpm: number | null; notes: ReferenceTabNote[] }
export type ReferenceMatch = { audioIndex: number; referenceIndex: number; exactPitch: boolean; pitchClassMatch: boolean }
export type ReferenceComparison = { matches: ReferenceMatch[]; exactMatches: number; pitchClassMatches: number; agreement: number }

export function parseMusicXml(xml: string): ReferenceTab {
  if (!/<score-partwise\b/i.test(xml)) throw new Error('Il file non sembra un MusicXML partwise valido.')
  const title = textOf(xml, 'movement-title') || textOf(xml, 'work-title') || 'Tablatura di riferimento'
  const partNames = new Map<string, string>()
  for (const match of xml.matchAll(/<score-part\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/score-part>/gi)) {
    partNames.set(match[1], textOf(match[2], 'part-name'))
  }
  const parts = [...xml.matchAll(/<part\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/part>/gi)]
  if (!parts.length) throw new Error('MusicXML senza parti musicali.')
  const selected = parts.find((match) => /guitar|chitarra/i.test(partNames.get(match[1]) ?? '') || /<technical>[\s\S]*?<string>/i.test(match[2])) ?? parts[0]
  const parsed = parsePart(selected[2])
  if (!parsed.notes.length) throw new Error('La parte selezionata non contiene note leggibili.')
  return { title, bpm: parsed.bpm, notes: parsed.notes }
}

export function compareWithReference(audio: TranscribedNote[], reference: ReferenceTab): ReferenceComparison {
  if (!audio.length || !reference.notes.length) return { matches: [], exactMatches: 0, pitchClassMatches: 0, agreement: 0 }
  const audioOrder = audio.map((note, index) => ({ note, index })).sort((a, b) => a.note.startTimeSeconds - b.note.startTimeSeconds)
  const referenceOrder = reference.notes.map((note, index) => ({ note, index })).sort((a, b) => a.note.beat - b.note.beat)
  const audioDuration = Math.max(.001, audioOrder.at(-1)!.note.startTimeSeconds - audioOrder[0].note.startTimeSeconds)
  const referenceDuration = Math.max(.001, referenceOrder.at(-1)!.note.beat - referenceOrder[0].note.beat)
  const usedAudio = new Set<number>()
  const matches: ReferenceMatch[] = []

  referenceOrder.forEach(({ note: target, index: referenceIndex }) => {
    const normalizedTarget = (target.beat - referenceOrder[0].note.beat) / referenceDuration
    let best: { orderIndex: number; cost: number; exact: boolean; pitchClass: boolean } | null = null
    audioOrder.forEach(({ note, index }, orderIndex) => {
      if (usedAudio.has(orderIndex)) return
      const exact = note.pitchMidi === target.pitchMidi
      const pitchClass = modulo(note.pitchMidi, 12) === modulo(target.pitchMidi, 12)
      if (!exact && !pitchClass) return
      const normalizedAudio = (note.startTimeSeconds - audioOrder[0].note.startTimeSeconds) / audioDuration
      const cost = Math.abs(normalizedAudio - normalizedTarget) + (exact ? 0 : .18)
      if (!best || cost < best.cost) best = { orderIndex, cost, exact, pitchClass }
    })
    const resolved = best as { orderIndex: number; cost: number; exact: boolean; pitchClass: boolean } | null
    if (!resolved || resolved.cost > .18) return
    usedAudio.add(resolved.orderIndex)
    matches.push({ audioIndex: audioOrder[resolved.orderIndex].index, referenceIndex, exactPitch: resolved.exact, pitchClassMatch: resolved.pitchClass })
  })

  const exactMatches = matches.filter((match) => match.exactPitch).length
  const pitchClassMatches = matches.filter((match) => match.pitchClassMatch).length
  const denominator = Math.max(audio.length, reference.notes.length)
  return { matches, exactMatches, pitchClassMatches, agreement: round3((exactMatches + (pitchClassMatches - exactMatches) * .5) / denominator) }
}

export function applyReferenceFingering(audio: TranscribedNote[], reference: ReferenceTab, comparison: ReferenceComparison) {
  const result = audio.map((note) => ({ ...note }))
  comparison.matches.forEach((match) => {
    if (!match.exactPitch) return
    const source = reference.notes[match.referenceIndex]
    if (source.string === null || source.fret === null) return
    result[match.audioIndex] = {
      ...result[match.audioIndex], string: source.string, fret: source.fret,
      confidence: Math.max(result[match.audioIndex].confidence ?? 0, .92),
      reviewReasons: (result[match.audioIndex].reviewReasons ?? []).filter((reason) => reason !== 'unplayable'),
    }
  })
  return result
}

function parsePart(part: string) {
  let divisions = 1
  let cursor = 0
  let previousOnset = 0
  let bpm: number | null = null
  const notes: ReferenceTabNote[] = []
  const tokens = part.match(/<(?:attributes|direction|sound|backup|forward|note)\b[\s\S]*?<\/(?:attributes|direction|backup|forward|note)>|<sound\b[^>]*\/?\s*>/gi) ?? []
  tokens.forEach((token) => {
    if (/^<attributes/i.test(token)) divisions = numberOf(token, 'divisions') ?? divisions
    if (/^<(?:direction|sound)/i.test(token)) bpm = tempoOf(token) ?? bpm
    if (/^<backup/i.test(token)) cursor -= (numberOf(token, 'duration') ?? 0) / divisions
    if (/^<forward/i.test(token)) cursor += (numberOf(token, 'duration') ?? 0) / divisions
    if (!/^<note/i.test(token)) return
    const durationBeats = (numberOf(token, 'duration') ?? 0) / divisions
    const chord = /<chord\s*\/>/i.test(token)
    const onset = chord ? previousOnset : cursor
    if (!/<rest\b/i.test(token)) {
      const pitchMidi = midiOf(token)
      if (pitchMidi !== null) notes.push({
        beat: Math.max(0, onset), durationBeats: Math.max(.0625, durationBeats), pitchMidi,
        string: numberOf(token, 'string'), fret: numberOf(token, 'fret'),
      })
    }
    previousOnset = onset
    if (!chord) cursor += durationBeats
  })
  return { bpm, notes }
}

function midiOf(note: string) {
  const step = textOf(note, 'step').toUpperCase()
  const octave = numberOf(note, 'octave')
  if (!(step in STEP) || octave === null) return null
  return (octave + 1) * 12 + STEP[step] + (numberOf(note, 'alter') ?? 0)
}

function tempoOf(xml: string) {
  const attribute = xml.match(/tempo=["']([\d.]+)["']/i)?.[1]
  return attribute ? Number(attribute) : numberOf(xml, 'per-minute')
}

function textOf(xml: string, tag: string) { return decodeXml(xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1]?.replace(/<[^>]+>/g, '').trim() ?? '') }
function numberOf(xml: string, tag: string) { const value = textOf(xml, tag); return value !== '' && Number.isFinite(Number(value)) ? Number(value) : null }
function decodeXml(value: string) { return value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'") }
function modulo(value: number, divisor: number) { return ((value % divisor) + divisor) % divisor }
function round3(value: number) { return Math.round(value * 1_000) / 1_000 }
const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
