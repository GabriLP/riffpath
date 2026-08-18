import type { SongCatalogEntry, Technique } from './songCatalog'

export type SongMilestoneKind = 'riff' | 'rhythm' | 'full-song' | 'solo'
export type SongJourneyStatus = 'playable-now' | 'project' | 'future-goal'

export type SongMilestone = {
  kind: SongMilestoneKind
  label: string
  difficulty: 1 | 2 | 3 | 4 | 5
  scope: string
  prerequisite: SongMilestoneKind | null
}

export type SongJourneyEntry = {
  song: SongCatalogEntry
  genre: string
  tuning: string
  status: SongJourneyStatus
  milestone: SongMilestone
  nextMilestone: SongMilestone | null
  milestones: SongMilestone[]
  matchReason: string
  score: number
}

type JourneyOverride = {
  genre?: string
  tuning?: string
  riffDifficulty?: 1 | 2 | 3 | 4 | 5
  riffScope?: string
  rhythmDifficulty?: 1 | 2 | 3 | 4 | 5
  fullDifficulty?: 1 | 2 | 3 | 4 | 5
  hasSolo?: boolean
}

const overrides: Record<string, JourneyOverride> = {
  'rage-against-the-machine-killing-in-the-name': { genre: 'Rap metal', tuning: 'Drop D', riffDifficulty: 2, riffScope: 'Riff principale rallentato', fullDifficulty: 4 },
  'rage-against-the-machine-bulls-on-parade': { genre: 'Rap metal', riffDifficulty: 3, riffScope: 'Riff principale senza effetti', fullDifficulty: 4, hasSolo: true },
  'red-hot-chili-peppers-can-t-stop': { genre: 'Funk rock', riffDifficulty: 4, riffScope: 'Pattern principale con muting', hasSolo: false },
  'dream-theater-pull-me-under': { genre: 'Progressive metal', riffDifficulty: 3, riffScope: 'Riff iniziale al 50%', rhythmDifficulty: 4, fullDifficulty: 5, hasSolo: true },
  'dream-theater-as-i-am': { genre: 'Progressive metal', tuning: 'C standard', riffDifficulty: 3, riffScope: 'Riff portante rallentato', rhythmDifficulty: 4, fullDifficulty: 5, hasSolo: true },
  'dream-theater-the-root-of-all-evil': { genre: 'Progressive metal', riffDifficulty: 4, rhythmDifficulty: 5, fullDifficulty: 5, hasSolo: true },
  'dream-theater-panic-attack': { genre: 'Progressive metal', riffDifficulty: 4, rhythmDifficulty: 5, fullDifficulty: 5, hasSolo: true },
  'opeth-harvest': { genre: 'Progressive metal', riffDifficulty: 2, riffScope: 'Arpeggio introduttivo', rhythmDifficulty: 3, fullDifficulty: 4, hasSolo: true },
  'opeth-windowpane': { genre: 'Progressive metal', riffDifficulty: 2, riffScope: 'Tema clean iniziale', rhythmDifficulty: 3, fullDifficulty: 4, hasSolo: true },
  'opeth-the-drapery-falls': { genre: 'Progressive death metal', riffDifficulty: 3, riffScope: 'Intro clean', rhythmDifficulty: 4, fullDifficulty: 5, hasSolo: true },
  'opeth-ghost-of-perdition': { genre: 'Progressive death metal', tuning: 'Drop D', riffDifficulty: 4, rhythmDifficulty: 5, fullDifficulty: 5, hasSolo: true },
  'parkway-drive-wreckage': { genre: 'Metalcore', tuning: 'Drop B', riffDifficulty: 3, riffScope: 'Riff centrale rallentato', rhythmDifficulty: 4, fullDifficulty: 5 },
  'parkway-drive-carrion': { genre: 'Metalcore', tuning: 'Drop B', riffDifficulty: 3, riffScope: 'Intro ritmica al 50%', rhythmDifficulty: 4, fullDifficulty: 5 },
}

export function buildSongJourney(songs: SongCatalogEntry[], playerLevel: number, focus?: Technique): SongJourneyEntry[] {
  const safeLevel = Math.max(1, Math.min(5, Math.round(playerLevel)))
  return songs.map((song) => journeyEntry(song, safeLevel, focus)).sort((left, right) => right.score - left.score || left.song.title.localeCompare(right.song.title))
}

export function journeyAlternatives(entries: SongJourneyEntry[], status: SongJourneyStatus, limit = 8) {
  return entries.filter((entry) => entry.status === status).slice(0, limit)
}

function journeyEntry(song: SongCatalogEntry, playerLevel: number, focus?: Technique): SongJourneyEntry {
  const override = overrides[song.id] ?? {}
  const milestones = milestonesFor(song, override)
  const playable = milestones.filter((milestone) => milestone.kind !== 'solo' && milestone.difficulty <= playerLevel)
  const milestone = playable.at(-1) ?? milestones[0]
  const nextMilestone = milestones[milestones.indexOf(milestone) + 1] ?? null
  const status: SongJourneyStatus = playable.length ? 'playable-now' : milestone.difficulty <= playerLevel + 1 ? 'project' : 'future-goal'
  const techniqueMatch = focus ? song.techniques.includes(focus) : false
  const score = (techniqueMatch ? 40 : 0) + (status === 'playable-now' ? 25 : status === 'project' ? 12 : 0) - Math.abs(milestone.difficulty - playerLevel) * 3
  return {
    song,
    genre: override.genre ?? inferGenre(song.artist),
    tuning: override.tuning ?? 'Standard',
    status,
    milestone,
    nextMilestone,
    milestones,
    matchReason: techniqueMatch ? `${song.lessonFit} · allena la competenza attuale` : song.lessonFit,
    score,
  }
}

function milestonesFor(song: SongCatalogEntry, override: JourneyOverride): SongMilestone[] {
  const riffDifficulty = override.riffDifficulty ?? clampDifficulty(song.difficulty - 2)
  const defaultRhythmDifficulty = song.difficulty === 1 ? 1 : Math.max(riffDifficulty + 1, song.difficulty - 1)
  const rhythmDifficulty = clampDifficulty(Math.max(riffDifficulty, override.rhythmDifficulty ?? defaultRhythmDifficulty))
  const fullDifficulty = clampDifficulty(Math.max(rhythmDifficulty, override.fullDifficulty ?? song.difficulty))
  const milestones: SongMilestone[] = [
    { kind: 'riff', label: 'Riff d’ingresso', difficulty: riffDifficulty, scope: override.riffScope ?? 'Riff più riconoscibile', prerequisite: null },
    { kind: 'rhythm', label: 'Sezioni ritmiche', difficulty: rhythmDifficulty, scope: 'Intro, strofa e ritornello senza assolo', prerequisite: 'riff' },
    { kind: 'full-song', label: 'Brano completo', difficulty: fullDifficulty, scope: 'Tutte le transizioni alla velocità obiettivo', prerequisite: 'rhythm' },
  ]
  const hasSolo = override.hasSolo ?? (song.techniques.includes('bends') || song.difficulty >= 4)
  if (hasSolo) milestones.push({ kind: 'solo', label: 'Assolo', difficulty: clampDifficulty(Math.max(4, fullDifficulty + 1)), scope: 'Fraseggio lead dopo il consolidamento del brano', prerequisite: 'full-song' })
  return milestones
}

function clampDifficulty(value: number): 1 | 2 | 3 | 4 | 5 { return Math.max(1, Math.min(5, Math.round(value))) as 1 | 2 | 3 | 4 | 5 }

function inferGenre(artist: string) {
  if (['Nirvana'].includes(artist)) return 'Grunge'
  if (['The Beatles'].includes(artist)) return 'Classic rock / pop'
  if (['Red Hot Chili Peppers'].includes(artist)) return 'Funk rock'
  if (['Parkway Drive'].includes(artist)) return 'Metalcore'
  if (['Rage Against the Machine'].includes(artist)) return 'Rap metal'
  if (['Green Day', 'Ramones', 'The Clash'].includes(artist)) return 'Punk rock'
  if (['Black Sabbath', 'Judas Priest', 'Metallica'].includes(artist)) return 'Metal'
  return 'Rock'
}
