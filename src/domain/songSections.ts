import { normalizeSection, type TranscriptionSection } from './transcriptionEditing'

export const SONG_SECTION_KINDS = ['intro', 'verse', 'chorus', 'riff', 'bridge', 'solo', 'outro', 'custom'] as const
export type SongSectionKind = typeof SONG_SECTION_KINDS[number]
export type SectionBars = 2 | 4 | 8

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
  return ({ intro: 'Intro', verse: 'Strofa', chorus: 'Ritornello', riff: 'Riff', bridge: 'Bridge', solo: 'Assolo', outro: 'Outro', custom: 'Altro' })[kind]
}
