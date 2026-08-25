import { songCatalog, type SongCatalogEntry, type Technique } from './songCatalog'

export type GuitarSkill = Technique | 'downpicking' | 'string-muting' | 'dynamics' | 'accents' | 'endurance' | 'position-shifts' | 'drop-tunings' | 'wah-control' | 'whammy-control' | 'pickup-control'
export type PassportLevel = 'riff' | 'accompaniment' | 'full-song' | 'performance'
export type PracticeStepKind = 'setup' | 'technique' | 'phrase' | 'riff' | 'rhythm-sections' | 'full-song' | 'spaced-review'

export type RepertoireSectionManifest = {
  id: string
  label: string
  kind: 'intro' | 'verse' | 'chorus' | 'bridge' | 'solo' | 'outro' | 'riff'
  requiredForAccompaniment: boolean
  techniques: GuitarSkill[]
  lessonId: string
}

export type PassportThreshold = { tempoPercent: number; accuracy: number; timingMs: number; requiredTakes: number; memoryMode?: boolean; articulation?: number }
export type RepertoireManifest = {
  schema: 'riffpath-repertoire/v1'
  songId: string
  artist: string
  title: string
  identity: { versionKind: 'studio'; confidence: 1 }
  difficulty: 1 | 2 | 3 | 4 | 5
  tuning: string
  techniques: GuitarSkill[]
  prerequisites: GuitarSkill[]
  sections: RepertoireSectionManifest[]
  thresholds: Record<PassportLevel, PassportThreshold>
  milestones: PassportLevel[]
  toneTemplateId: string
  contentStatus: 'curated'
}

export type PassportAttempt = {
  id: string
  songId: string
  scope: PassportLevel | 'section' | 'review'
  sectionId?: string
  tempoPercent: number
  accuracy: number
  timingMs: number
  articulation?: number
  memoryMode: boolean
  completeTake: boolean
  passed: boolean
  at: number
  weakBars?: Array<{ bar: number; accuracy: number; timingMs: number; startBeat: number; endBeat: number }>
}

export type SpeedLadderState = { step: 60 | 70 | 80 | 90 | 100; consecutivePasses: number; consecutiveFailures: number }
export type CoachAction = { kind: 'insufficient-data' | 'weak-bar-loop' | 'next-step' | 'spaced-review'; reason: string; sectionId?: string; loop?: { startBeat: number; endBeat: number; repetitions: 3; thenContextBars: 1 } }

export const defaultPassportThresholds: Record<PassportLevel, PassportThreshold> = {
  riff: { tempoPercent: 75, accuracy: .8, timingMs: 160, requiredTakes: 2 },
  accompaniment: { tempoPercent: 85, accuracy: .82, timingMs: 140, requiredTakes: 1 },
  'full-song': { tempoPercent: 95, accuracy: .85, timingMs: 130, requiredTakes: 1 },
  performance: { tempoPercent: 100, accuracy: .9, timingMs: 110, articulation: .8, requiredTakes: 2, memoryMode: true },
}

const PILOT_IDS = [
  'rage-against-the-machine-bombtrack', 'rage-against-the-machine-killing-in-the-name', 'rage-against-the-machine-bulls-on-parade', 'rage-against-the-machine-know-your-enemy', 'rage-against-the-machine-guerrilla-radio', 'rage-against-the-machine-testify', 'rage-against-the-machine-sleep-now-in-the-fire', 'rage-against-the-machine-wake-up',
  'nirvana-come-as-you-are', 'nirvana-smells-like-teen-spirit', 'nirvana-lithium', 'nirvana-about-a-girl', 'nirvana-in-bloom', 'nirvana-heart-shaped-box', 'nirvana-breed', 'nirvana-school',
  'red-hot-chili-peppers-californication', 'red-hot-chili-peppers-otherside', 'red-hot-chili-peppers-can-t-stop', 'red-hot-chili-peppers-dani-california', 'red-hot-chili-peppers-scar-tissue', 'red-hot-chili-peppers-give-it-away', 'red-hot-chili-peppers-by-the-way', 'red-hot-chili-peppers-snow-hey-oh',
  'black-sabbath-iron-man', 'black-sabbath-paranoid', 'the-white-stripes-seven-nation-army', 'deep-purple-smoke-on-the-water', 'judas-priest-breaking-the-law', 'green-day-brain-stew',
]

const tuningOverrides: Record<string, string> = {
  'rage-against-the-machine-killing-in-the-name': 'Drop D', 'rage-against-the-machine-wake-up': 'Drop D', 'nirvana-heart-shaped-box': 'Drop D', 'nirvana-lithium': 'D standard', 'black-sabbath-iron-man': 'Standard',
}
const extraSkills: Record<string, GuitarSkill[]> = {
  'rage-against-the-machine-bulls-on-parade': ['wah-control', 'whammy-control', 'pickup-control', 'string-muting'],
  'rage-against-the-machine-killing-in-the-name': ['drop-tunings', 'position-shifts', 'accents'],
  'red-hot-chili-peppers-can-t-stop': ['string-muting', 'accents', 'endurance'],
  'red-hot-chili-peppers-snow-hey-oh': ['endurance', 'position-shifts'],
  'nirvana-smells-like-teen-spirit': ['dynamics', 'string-muting'],
  'black-sabbath-paranoid': ['downpicking', 'endurance'],
}

export const repertoireManifests: RepertoireManifest[] = PILOT_IDS.map((id) => {
  const song = songCatalog.find((candidate) => candidate.id === id)
  if (!song) throw new Error(`Manifest pilota senza brano catalogo: ${id}`)
  return createManifest(song)
})

export function createEstimatedManifest(input: { songId: string; artist: string; title: string; difficulty?: number; tuning?: string; techniques?: GuitarSkill[] }): Omit<RepertoireManifest, 'contentStatus'> & { contentStatus: 'estimated'; estimatedConfidence: number } {
  const difficulty = Math.max(1, Math.min(5, Math.round(input.difficulty || 3))) as 1 | 2 | 3 | 4 | 5
  const techniques: GuitarSkill[] = input.techniques?.length ? input.techniques : ['single-notes', 'chords']
  const generated = createManifest({ id: input.songId, artist: input.artist, title: input.title, difficulty, techniques: techniques.filter(isLegacyTechnique), lessonFit: 'Percorso generato dall’analisi', startSpeed: 60, confidence: 'estimated' })
  const { contentStatus: _curated, ...manifest } = generated
  return { ...manifest, tuning: input.tuning || 'Da verificare', techniques, contentStatus: 'estimated', estimatedConfidence: input.techniques?.length ? .62 : .38 }
}

export function evaluatePassport(manifest: RepertoireManifest, attempts: PassportAttempt[]) {
  const achieved: PassportLevel[] = []
  const qualifying = (level: PassportLevel) => attempts.filter((attempt) => qualifies(manifest.thresholds[level], attempt, level))
  if (qualifying('riff').length >= manifest.thresholds.riff.requiredTakes) achieved.push('riff')
  const requiredSections = manifest.sections.filter((section) => section.requiredForAccompaniment)
  if (achieved.includes('riff') && requiredSections.every((section) => qualifying('accompaniment').some((attempt) => attempt.sectionId === section.id))) achieved.push('accompaniment')
  if (achieved.includes('accompaniment') && qualifying('full-song').length >= manifest.thresholds['full-song'].requiredTakes) achieved.push('full-song')
  if (achieved.includes('full-song') && qualifying('performance').length >= manifest.thresholds.performance.requiredTakes) achieved.push('performance')
  const nextLevel = manifest.milestones.find((level) => !achieved.includes(level)) || null
  return { achieved, nextLevel, highest: achieved.at(-1) || null }
}

export function updateSpeedLadder(state: SpeedLadderState, passed: boolean): SpeedLadderState {
  const steps = [60, 70, 80, 90, 100] as const
  let consecutivePasses = passed ? state.consecutivePasses + 1 : 0; let consecutiveFailures = passed ? 0 : state.consecutiveFailures + 1; let step = state.step
  const index = steps.indexOf(step)
  if (consecutivePasses >= 2 && index < steps.length - 1) { step = steps[index + 1]; consecutivePasses = 0 }
  if (consecutiveFailures >= 2 && index > 0) { step = steps[index - 1]; consecutiveFailures = 0 }
  return { step, consecutivePasses, consecutiveFailures }
}

export function coachNextAction(manifest: RepertoireManifest, attempts: PassportAttempt[], now = Date.now()): CoachAction {
  if (!attempts.length) return { kind: 'insufficient-data', reason: 'Serve una prima take per misurare precisione e timing.' }
  const recent = [...attempts].sort((a, b) => b.at - a.at).slice(0, 5)
  const weak = recent.flatMap((attempt) => attempt.weakBars || []).sort((a, b) => (a.accuracy - b.accuracy) || (b.timingMs - a.timingMs))[0]
  if (weak && (weak.accuracy < .78 || weak.timingMs > 160)) return { kind: 'weak-bar-loop', reason: `Battuta ${weak.bar}: ${Math.round(weak.accuracy * 100)}% precisione, errore timing ${Math.round(weak.timingMs)} ms.`, loop: { startBeat: weak.startBeat, endBeat: weak.endBeat, repetitions: 3, thenContextBars: 1 } }
  const passport = evaluatePassport(manifest, attempts)
  if (!passport.nextLevel) {
    const last = Math.max(...attempts.map((attempt) => attempt.at)); if (now - last > 3 * 864e5) return { kind: 'spaced-review', reason: 'Il brano è padroneggiato ma il richiamo è in scadenza.' }
    return { kind: 'next-step', reason: 'Passaporto completo: consolida con una performance libera.' }
  }
  return { kind: 'next-step', reason: `Prossimo requisito misurabile: ${passport.nextLevel}.`, sectionId: passport.nextLevel === 'accompaniment' ? manifest.sections.find((section) => section.requiredForAccompaniment)?.id : undefined }
}

export function awardPracticeXp(input: { newMilestone: boolean; consistency: number; recoveredErrors: number; completedReview: boolean; masteredExerciseRepeats: number }) {
  const repeatMultiplier = 1 / (1 + Math.max(0, input.masteredExerciseRepeats) * .65)
  const base = 20 * repeatMultiplier
  return Math.round(base + (input.newMilestone ? 100 : 0) + Math.min(30, input.consistency * 30) + Math.min(25, input.recoveredErrors * 5) + (input.completedReview ? 35 : 0))
}

export function songLearningFlow(manifest: RepertoireManifest): Array<{ kind: PracticeStepKind; label: string; lessonId?: string }> {
  const firstTechnique = manifest.sections.find((section) => section.techniques.length)?.lessonId
  return [
    { kind: 'setup', label: `Accorda in ${manifest.tuning} e calibra l’ingresso` }, { kind: 'technique', label: 'Tecnica mancante', lessonId: firstTechnique },
    { kind: 'phrase', label: 'Frase isolata' }, { kind: 'riff', label: 'Riff riconoscibile' }, { kind: 'rhythm-sections', label: 'Sezioni ritmiche' },
    { kind: 'full-song', label: 'Brano completo' }, { kind: 'spaced-review', label: 'Ripasso dilazionato' },
  ]
}

function createManifest(song: SongCatalogEntry): RepertoireManifest {
  const techniques = [...new Set<GuitarSkill>([...song.techniques, ...(extraSkills[song.id] || []), ...(song.difficulty >= 4 ? ['endurance'] as GuitarSkill[] : [])])]
  const sections: RepertoireSectionManifest[] = [
    { id: `${song.id}:riff`, label: 'Riff principale', kind: 'riff', requiredForAccompaniment: false, techniques: techniques.slice(0, 3), lessonId: `lesson:${techniques[0] || 'single-notes'}` },
    { id: `${song.id}:verse`, label: 'Strofa', kind: 'verse', requiredForAccompaniment: true, techniques: techniques.slice(0, 2), lessonId: `lesson:${techniques[0] || 'chords'}` },
    { id: `${song.id}:chorus`, label: 'Ritornello', kind: 'chorus', requiredForAccompaniment: true, techniques: techniques.slice(0, 3), lessonId: `lesson:${techniques[1] || techniques[0] || 'chords'}` },
  ]
  if (song.difficulty >= 4 || song.techniques.includes('bends')) sections.push({ id: `${song.id}:lead`, label: 'Parte lead', kind: 'solo', requiredForAccompaniment: false, techniques: techniques.filter((technique) => ['bends', 'slides', 'wah-control', 'whammy-control'].includes(technique)), lessonId: `lesson:${song.techniques.includes('bends') ? 'bends' : techniques[0]}` })
  return { schema: 'riffpath-repertoire/v1', songId: song.id, artist: song.artist, title: song.title, identity: { versionKind: 'studio', confidence: 1 }, difficulty: song.difficulty, tuning: tuningOverrides[song.id] || 'Standard', techniques, prerequisites: techniques.slice(0, Math.min(2, techniques.length)), sections, thresholds: structuredClone(defaultPassportThresholds), milestones: ['riff', 'accompaniment', 'full-song', 'performance'], toneTemplateId: `tone:${song.id}`, contentStatus: 'curated' }
}
function qualifies(threshold: PassportThreshold, attempt: PassportAttempt, level: PassportLevel) {
  const scopeMatches = level === 'accompaniment' ? attempt.scope === 'section' || attempt.scope === 'accompaniment' : attempt.scope === level
  return scopeMatches && attempt.completeTake && attempt.tempoPercent >= threshold.tempoPercent && attempt.accuracy >= threshold.accuracy && attempt.timingMs <= threshold.timingMs && (!threshold.memoryMode || attempt.memoryMode) && (threshold.articulation === undefined || (attempt.articulation || 0) >= threshold.articulation)
}
function isLegacyTechnique(value: GuitarSkill): value is Technique { return ['single-notes', 'string-crossing', 'alternate-picking', 'power-chords', 'palm-muting', 'syncopation', 'chords', 'slides', 'bends'].includes(value) }
