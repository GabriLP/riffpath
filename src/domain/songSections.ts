import { normalizeSection, type TranscriptionSection } from './transcriptionEditing'
import type { ReferenceComparison, ReferenceTab } from '../analysis/referenceTab'
import type { TranscribedNote } from '../analysis/types'

export const SONG_SECTION_KINDS = ['intro', 'verse', 'pre-chorus', 'chorus', 'riff', 'bridge', 'interlude', 'breakdown', 'solo', 'outro', 'custom'] as const
export type SongSectionKind = typeof SONG_SECTION_KINDS[number]
export type SectionBars = 1 | 2 | 4 | 8

export type NamedSongSection = {
  id: string
  name: string
  kind: SongSectionKind
  startSeconds: number
  bars: SectionBars
}

export type ResolvedSongSection = NamedSongSection & TranscriptionSection

export function resolveSongSection(section: NamedSongSection, bpm: number, songDurationSeconds: number): ResolvedSongSection {
  const normalized = normalizeSection(section.startSeconds, section.bars * 4, bpm, songDurationSeconds)
  return { ...section, ...normalized }
}

export function conflictingSectionIds(sections: NamedSongSection[], bpm: number, songDurationSeconds: number) {
  const resolved = sections.map((section) => resolveSongSection(section, bpm, songDurationSeconds))
  const conflicts = new Set<string>()
  for (let left = 0; left < resolved.length; left += 1) {
    for (let right = left + 1; right < resolved.length; right += 1) {
      const overlap = Math.min(resolved[left].endSeconds, resolved[right].endSeconds)
        - Math.max(resolved[left].startSeconds, resolved[right].startSeconds)
      if (overlap > .025) {
        conflicts.add(resolved[left].id)
        conflicts.add(resolved[right].id)
      }
    }
  }
  return conflicts
}

export function validateSongSections(sections: NamedSongSection[], bpm: number, songDurationSeconds: number) {
  const conflicts = conflictingSectionIds(sections, bpm, songDurationSeconds)
  const errors = new Map<string, string[]>()
  sections.forEach((section) => {
    const sectionErrors: string[] = []
    if (!section.name.trim()) sectionErrors.push('Assegna un nome alla sezione.')
    if (conflicts.has(section.id)) sectionErrors.push('La sezione si sovrappone a un’altra.')
    const resolved = resolveSongSection(section, bpm, songDurationSeconds)
    if (resolved.endSeconds - resolved.startSeconds < .25) sectionErrors.push('La sezione è troppo breve.')
    if (sectionErrors.length) errors.set(section.id, sectionErrors)
  })
  return errors
}

export function sectionKindLabel(kind: SongSectionKind) {
  return ({ intro: 'Intro', verse: 'Strofa', 'pre-chorus': 'Pre-ritornello', chorus: 'Ritornello', riff: 'Riff', bridge: 'Bridge', interlude: 'Interludio', breakdown: 'Breakdown', solo: 'Assolo', outro: 'Outro', custom: 'Altro' })[kind]
}

/**
 * Converts semantic markers from MusicXML/Guitar Pro into editor sections.
 * Reference beats are aligned to the actual audio through exact note matches,
 * so a count-in, pickup or a slightly different BPM does not shift the map.
 */
export function suggestSongSectionsFromReference(
  tab: ReferenceTab,
  comparison: ReferenceComparison,
  audio: TranscribedNote[],
  editorBpm: number,
  songDurationSeconds: number,
): NamedSongSection[] {
  if (!tab.sections?.length || songDurationSeconds <= 0) return []
  const transform = referenceBeatTransform(tab, comparison, audio, editorBpm)
  const mapped = tab.sections
    .filter((section) => section.confidence >= .65 && section.endBeat > section.startBeat)
    .map((section, index) => {
      const startSeconds = clamp(transform(section.startBeat), 0, songDurationSeconds)
      const nextStart = tab.sections?.[index + 1] ? clamp(transform(tab.sections[index + 1].startBeat), 0, songDurationSeconds) : songDurationSeconds
      const endSeconds = Math.max(startSeconds, Math.min(songDurationSeconds, transform(section.endBeat), nextStart))
      const availableBars = Math.max(.5, (endSeconds - startSeconds) * Math.max(40, editorBpm) / 240)
      const bars = chooseSectionBars(availableBars)
      return {
        id: `reference-section-${index + 1}`,
        name: section.name.slice(0, 28),
        kind: section.kind as SongSectionKind,
        startSeconds,
        bars,
      }
    })
    .filter((section, index, sections) => section.startSeconds < songDurationSeconds - .05 && (index === 0 || section.startSeconds - sections[index - 1].startSeconds > .05))
    .slice(0, 8)
  // Rounding a marker span to the editor's supported 1/2/4/8-bar blocks must
  // never create overlaps. Shorten the preceding block when necessary.
  return mapped.map((section, index) => {
    const next = mapped[index + 1]
    if (!next) return section
    const secondsPerBar = 240 / Math.max(40, editorBpm)
    const fitting = ([8, 4, 2, 1] as SectionBars[]).find((bars) => section.startSeconds + bars * secondsPerBar <= next.startSeconds + .025)
    return { ...section, bars: fitting ?? 1 }
  })
}

function referenceBeatTransform(tab: ReferenceTab, comparison: ReferenceComparison, audio: TranscribedNote[], editorBpm: number) {
  const pairs = comparison.matches
    .filter((match) => match.exactPitch && audio[match.audioIndex] && tab.notes[match.referenceIndex])
    .map((match) => ({ beat: tab.notes[match.referenceIndex].beat, seconds: audio[match.audioIndex].startTimeSeconds }))
    .sort((left, right) => left.beat - right.beat || left.seconds - right.seconds)
  const expectedSlope = 60 / Math.max(20, tab.bpm ?? editorBpm)
  const slopes: number[] = []
  for (let index = 1; index < pairs.length; index += 1) {
    const beatDelta = pairs[index].beat - pairs[index - 1].beat
    const secondsDelta = pairs[index].seconds - pairs[index - 1].seconds
    if (beatDelta >= .5 && secondsDelta > 0) slopes.push(secondsDelta / beatDelta)
  }
  const rawSlope = median(slopes) ?? expectedSlope
  const slope = clamp(rawSlope, expectedSlope * .65, expectedSlope * 1.55)
  const offsets = pairs.map((pair) => pair.seconds - pair.beat * slope)
  const firstAudio = audio.length ? Math.min(...audio.map((note) => note.startTimeSeconds)) : 0
  const firstReference = tab.notes.length ? Math.min(...tab.notes.map((note) => note.beat)) : 0
  const offset = median(offsets) ?? firstAudio - firstReference * slope
  return (beat: number) => offset + beat * slope
}

function chooseSectionBars(value: number): SectionBars {
  if (value >= 6) return 8
  if (value >= 3) return 4
  if (value < 1.5) return 1
  return 2
}

function median(values: number[]) {
  if (!values.length) return null
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value))
}
