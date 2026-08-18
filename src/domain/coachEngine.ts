import { curriculum, isUnitUnlocked, type CurriculumUnit } from './curriculum'
import type { SessionReportData } from './sessionAnalytics'
import { songCatalog, type SongCatalogEntry, type Technique } from './songCatalog'
import { buildWeakSpotDrill, type WeakSpotDrill } from './remediation'

export type CoachDecisionKind = 'learn' | 'repair-accuracy' | 'repair-timing' | 'repair-articulation' | 'consolidate' | 'review'

export type CoachEvidence = {
  attempts: number
  accuracy: number | null
  timingMs: number | null
  articulation: number | null
  confidence: 'new' | 'emerging' | 'measured'
  trend: 'up' | 'down' | 'steady' | 'new'
}

export type CoachPlan = {
  dateKey: string
  level: number
  lessonId: string
  lessonTitle: string
  song: SongCatalogEntry
  focus: Technique
  targetSpeed: number
  targetAccuracy: number
  minutes: number
  reason: string
  decision: { kind: CoachDecisionKind; label: string; evidence: string }
  skillEvidence: CoachEvidence
  drill: WeakSpotDrill | null
  blocks: Array<{ kind: 'warmup' | 'skill' | 'song'; minutes: number; title: string; detail: string }>
}

const unitTechnique: Technique[] = [
  'single-notes', 'single-notes', 'string-crossing', 'alternate-picking',
  'power-chords', 'palm-muting', 'chords', 'chords',
  'chords', 'alternate-picking', 'string-crossing', 'syncopation',
]

export function buildCoachPlan(completedIds: Set<string>, reports: SessionReportData[], dateKey = new Date().toISOString().slice(0, 10)): CoachPlan {
  const chronological = [...reports].sort((left, right) => Date.parse(left.completedAt) - Date.parse(right.completedAt))
  const activeIndex = firstUnlockedIncomplete(completedIds)
  const activeUnit = curriculum[activeIndex]
  const activeReports = reportsForUnit(activeUnit, chronological)
  const lastActiveReport = activeReports.at(-1)
  const dueReview = selectDueReview(completedIds, chronological, dateKey)

  const selection = lastActiveReport && lastActiveReport.recommendation !== 'advance'
    ? { unit: activeUnit, unitIndex: activeIndex, decision: decisionFromReport(activeUnit, lastActiveReport) }
    : dueReview
      ? { unit: dueReview.unit, unitIndex: dueReview.index, decision: dueReview.latest.recommendation === 'advance' ? reviewDecision(dueReview.daysSince) : decisionFromReport(dueReview.unit, dueReview.latest) }
      : { unit: activeUnit, unitIndex: activeIndex, decision: learnDecision(activeReports.length) }

  const unitReports = reportsForUnit(selection.unit, chronological)
  const latest = unitReports.at(-1)
  const evidence = buildCoachEvidence(unitReports)
  const focus = unitTechnique[selection.unitIndex] ?? 'single-notes'
  const level = Math.min(5, 1 + Math.floor(completedIds.size / 2))
  const song = selectSong(level, focus, dateKey, selection.unit.id)
  const targetSpeed = targetSpeedFor(selection.decision.kind, latest, song.startSpeed)
  const minutes = sessionMinutes(selection.unit, selection.decision.kind)
  const drill = selection.decision.kind.startsWith('repair') && latest?.weakNoteIds.length
    ? buildWeakSpotDrill(selection.unit.lesson, selection.unit.id, latest.weakNoteIds)
    : null

  return {
    dateKey,
    level,
    lessonId: selection.unit.lesson.id,
    lessonTitle: selection.unit.title,
    song,
    focus,
    targetSpeed,
    targetAccuracy: selection.unit.targetAccuracy,
    minutes,
    reason: reasonFor(selection.unit, selection.decision.kind, latest, targetSpeed),
    decision: selection.decision,
    skillEvidence: evidence,
    drill,
    blocks: sessionBlocks(selection.unit, song, selection.decision.kind, targetSpeed, drill),
  }
}

export function buildCoachEvidence(reports: SessionReportData[]): CoachEvidence {
  const latest = reports.at(-1)
  const previous = reports.at(-2)
  const trendDelta = latest && previous
    ? (latest.accuracy - previous.accuracy) + (previous.timingAverageMs - latest.timingAverageMs) / 8
    : 0
  return {
    attempts: reports.length,
    accuracy: latest?.accuracy ?? null,
    timingMs: latest?.timingAverageMs ?? null,
    articulation: latest?.articulationAccuracy ?? null,
    confidence: reports.length === 0 ? 'new' : reports.length < 3 ? 'emerging' : 'measured',
    trend: reports.length < 2 ? reports.length ? 'steady' : 'new' : trendDelta > 2 ? 'up' : trendDelta < -2 ? 'down' : 'steady',
  }
}

function firstUnlockedIncomplete(completedIds: Set<string>) {
  const index = curriculum.findIndex((_, candidateIndex) => isUnitUnlocked(candidateIndex, completedIds) && !completedIds.has(curriculum[candidateIndex].id))
  return index >= 0 ? index : curriculum.length - 1
}

function reportsForUnit(unit: CurriculumUnit, reports: SessionReportData[]) {
  return reports.filter((report) => report.lessonId === unit.lesson.id)
}

function decisionFromReport(unit: CurriculumUnit, report: SessionReportData): CoachPlan['decision'] {
  const tutorEvidence = report.teacherAssessment?.primary?.evidence
  const accuracyGap = unit.targetAccuracy - report.accuracy
  const timingGap = report.timingAverageMs - unit.targetTimingMs
  const articulationGap = unit.articulationTarget && report.articulationAccuracy !== null
    ? unit.articulationTarget.targetAccuracy - report.articulationAccuracy
    : 0
  if (accuracyGap > 10) return { kind: 'repair-accuracy', label: 'RECUPERO NOTE', evidence: tutorEvidence ?? `precisione ${report.accuracy}% · obiettivo ${unit.targetAccuracy}%` }
  if (timingGap > 25) return { kind: 'repair-timing', label: 'RECUPERO TIMING', evidence: tutorEvidence ?? `${report.timingAverageMs} ms · obiettivo ≤ ${unit.targetTimingMs} ms` }
  if (articulationGap > 0) return { kind: 'repair-articulation', label: 'RECUPERO SUONO', evidence: `${report.articulationAccuracy ?? 0}% ${unit.articulationTarget?.label ?? 'articolazione'}` }
  return { kind: 'consolidate', label: 'CONSOLIDAMENTO', evidence: 'soglia vicina · serve una seconda esecuzione stabile' }
}

function learnDecision(attempts: number): CoachPlan['decision'] {
  return attempts
    ? { kind: 'consolidate', label: 'CONSOLIDAMENTO', evidence: `${attempts} tentativ${attempts === 1 ? 'o' : 'i'} registrati · abilità non ancora padroneggiata` }
    : { kind: 'learn', label: 'NUOVA ABILITÀ', evidence: 'prerequisiti completati · nessun tentativo registrato' }
}

function reviewDecision(daysSince: number): CoachPlan['decision'] {
  return { kind: 'review', label: 'RIPASSO INTELLIGENTE', evidence: `ultima prova ${daysSince} giorni fa · memoria da riattivare` }
}

function selectDueReview(completedIds: Set<string>, reports: SessionReportData[], dateKey: string) {
  const today = Date.parse(`${dateKey}T00:00:00Z`)
  if (!Number.isFinite(today)) return null
  const candidates = curriculum.flatMap((unit, index) => {
    if (!completedIds.has(unit.id)) return []
    const latest = reportsForUnit(unit, reports).at(-1)
    if (!latest) return []
    const completedAt = Date.parse(latest.completedAt)
    if (!Number.isFinite(completedAt)) return []
    const daysSince = Math.max(0, Math.floor((today - completedAt) / 86_400_000))
    if (latest.recommendation !== 'advance') return [{ unit, index, latest, daysSince, priority: 1_000 + daysSince }]
    const narrowMargin = latest.accuracy < unit.targetAccuracy + 6 || latest.timingAverageMs > unit.targetTimingMs - 20
    const dueAfter = narrowMargin ? 4 : 7
    if (daysSince < dueAfter) return []
    return [{ unit, index, latest, daysSince, priority: daysSince - dueAfter + (narrowMargin ? 3 : 0) }]
  })
  return candidates.sort((left, right) => right.priority - left.priority || left.index - right.index)[0] ?? null
}

function selectSong(level: number, focus: Technique, dateKey: string, unitId: string) {
  const candidates = songCatalog.filter((song) => song.difficulty <= level && song.techniques.includes(focus))
  const pool = candidates.length ? candidates : songCatalog.filter((song) => song.difficulty <= level)
  const seed = [...`${dateKey}:${unitId}`].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 17)
  return pool[seed % pool.length]
}

function targetSpeedFor(kind: CoachDecisionKind, latest: SessionReportData | undefined, songSpeed: number) {
  if (kind.startsWith('repair')) return Math.max(50, Math.min(songSpeed, latest?.recommendedSpeed ?? songSpeed) - (kind === 'repair-timing' ? 5 : 0))
  if (kind === 'consolidate') return Math.max(50, Math.min(songSpeed, latest?.recommendedSpeed ?? songSpeed))
  if (kind === 'review') return Math.min(85, Math.max(songSpeed, latest?.recommendedSpeed ?? songSpeed))
  return songSpeed
}

function sessionMinutes(unit: CurriculumUnit, kind: CoachDecisionKind) {
  if (kind === 'review') return unit.estimatedMinutes + 6
  if (kind.startsWith('repair')) return unit.estimatedMinutes + 8
  return unit.estimatedMinutes + 10
}

function reasonFor(unit: CurriculumUnit, kind: CoachDecisionKind, report: SessionReportData | undefined, targetSpeed: number) {
  if (kind === 'repair-accuracy') return `Le note non sono ancora affidabili: riduco il carico al ${targetSpeed}% e isolo le posizioni deboli di ${unit.concept.toLowerCase()}.`
  if (kind === 'repair-timing') return `Le note ci sono, ma arrivano fuori griglia: imposto il ${targetSpeed}% e rendo il battito il riferimento principale.`
  if (kind === 'repair-articulation') return `Pitch e tempo sono vicini alla soglia: oggi il giudizio dipende soprattutto da ${unit.articulationTarget?.label ?? 'durata e pulizia del suono'}.`
  if (kind === 'review') return `Questa abilità era acquisita, ma è il momento giusto per richiamarla prima che perda stabilità.`
  if (kind === 'consolidate') return `Sei vicino alla padronanza di ${unit.concept.toLowerCase()}: una prova coerente vale più di un aumento prematuro della velocità.`
  return report
    ? `Ripartiamo da ${unit.concept.toLowerCase()} usando l'ultima prova come riferimento.`
    : `I prerequisiti sono pronti: introduco ${unit.concept.toLowerCase()} con teoria animata, gesto isolato e riff didattico.`
}

function sessionBlocks(unit: CurriculumUnit, song: SongCatalogEntry, kind: CoachDecisionKind, targetSpeed: number, drill: WeakSpotDrill | null): CoachPlan['blocks'] {
  const repair = kind.startsWith('repair')
  const warmupDetail = kind === 'repair-timing'
    ? 'Corde stoppate sul click: quattro colpi perfettamente regolari'
    : kind === 'repair-articulation'
      ? 'Attacco leggero, ascolto della coda e rilascio controllato'
      : repair
        ? 'Posizioni difficili senza tempo, una nota pulita alla volta'
        : kind === 'review'
          ? 'Richiamo lento della forma senza aiuti visivi'
          : 'Corde pulite e pulsazione rilassata'
  return [
    { kind: 'warmup', minutes: 3, title: repair ? 'Ripara il gesto' : kind === 'review' ? 'Riattiva' : 'Accensione', detail: warmupDetail },
    { kind: 'skill', minutes: unit.estimatedMinutes, title: drill?.lesson.title ?? unit.title, detail: drill ? `${drill.summary} · ${drill.lesson.adaptation?.repeats ?? 3} ripetizioni` : unit.skill },
    { kind: 'song', minutes: kind === 'review' ? 3 : 7, title: song.title, detail: `${song.artist} · applicazione iniziale al ${targetSpeed}%` },
  ]
}
