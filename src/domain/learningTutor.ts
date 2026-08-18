import type { ArticulationTarget } from './articulation'
import { evaluateArticulation } from './articulation'
import type { ChordRole, Lesson } from './lesson'

export type LearningDiagnosticCode =
  | 'missed-note' | 'nearby-pitch' | 'wrong-pitch' | 'incomplete-chord' | 'extra-attack'
  | 'consistently-early' | 'consistently-late' | 'unstable-timing'
  | 'too-short' | 'too-long' | 'uneven-attack'

export type LearningDiagnostic = {
  code: LearningDiagnosticCode
  severity: 'attention' | 'priority'
  count: number
  affectedNoteIds: string[]
  label: string
  evidence: string
  likelyCause: string
  instruction: string
}

export type PracticePrescription = {
  focus: string
  instruction: string
  speed: number
  mode: 'guide' | 'slow' | 'memory'
  loop?: { start: number; end: number }
  repetitions: number
  successCriterion: string
}

export type TeacherAssessment = {
  primary: LearningDiagnostic | null
  diagnostics: LearningDiagnostic[]
  prescription: PracticePrescription
  message: string
  repeatedPattern: boolean
  trend: 'improving' | 'stable' | 'new'
}

export type TutorAttempt = {
  noteId: string | null
  expectedMidi: number | null
  playedMidi: number
  playedMidis?: number[]
  missingRoles?: ChordRole[]
  deltaMs: number | null
  correctPitch: boolean
  kind?: 'target' | 'extra'
  articulation?: {
    durationMs: number
    peakLevel: number
    sustainRatio: number
    decayDb: number
    midi: number
    id: string
    startedAtPerformanceMs: number
    endedAtPerformanceMs: number
    frameCount: number
  }
}

type PriorAssessment = { lessonId: string; accuracy: number; timingAverageMs: number; teacherAssessment?: TeacherAssessment }

export function buildTeacherAssessment({
  lesson, attempts, speed, targetAccuracy, targetTimingMs, articulationTarget, priorReports = [],
}: {
  lesson: Lesson
  attempts: TutorAttempt[]
  speed: number
  targetAccuracy: number
  targetTimingMs: number
  articulationTarget?: ArticulationTarget
  priorReports?: PriorAssessment[]
}): TeacherAssessment {
  const diagnostics = collectDiagnostics(lesson, attempts, targetTimingMs, articulationTarget)
    .sort((left, right) => diagnosticScore(right) - diagnosticScore(left))
  const primary = diagnostics[0] ?? null
  const recent = priorReports.filter((report) => report.lessonId === lesson.id).slice(-3)
  const repeatedPattern = Boolean(primary && recent.some((report) => report.teacherAssessment?.primary?.code === primary.code))
  const latest = recent.at(-1)
  const currentAccuracy = Math.round(lesson.notes.filter((note) => attempts.some((attempt) => attempt.noteId === note.id && attempt.correctPitch)).length / Math.max(1, lesson.notes.length) * 100)
  const trend = !latest ? 'new' : currentAccuracy >= latest.accuracy + 4 ? 'improving' : 'stable'
  const prescription = prescribe(lesson, primary, speed, targetAccuracy, targetTimingMs)
  const message = primary
    ? repeatedPattern
      ? `Questo schema si ripete: per ora lavoriamo solo su ${primary.label.toLowerCase()}. ${primary.instruction}`
      : `${primary.evidence}. La priorità adesso è ${primary.label.toLowerCase()}: ${primary.instruction}`
    : `Esecuzione stabile. Ripeti una volta al ${prescription.speed}% senza inseguire la velocità.`
  return { primary, diagnostics, prescription, message, repeatedPattern, trend }
}

function collectDiagnostics(lesson: Lesson, attempts: TutorAttempt[], targetTimingMs: number, articulationTarget?: ArticulationTarget) {
  const result: LearningDiagnostic[] = []
  const targets = attempts.filter((attempt) => attempt.kind !== 'extra' && attempt.noteId)
  const wrong = targets.filter((attempt) => !attempt.correctPitch)
  const missed = lesson.notes.filter((note) => !targets.some((attempt) => attempt.noteId === note.id && attempt.correctPitch))
  const incomplete = wrong.filter((attempt) => attempt.missingRoles?.length)
  const nearby = wrong.filter((attempt) => attempt.expectedMidi !== null && Math.abs(attempt.playedMidi - attempt.expectedMidi) <= 2)
  const otherWrong = wrong.filter((attempt) => attempt.expectedMidi === null || Math.abs(attempt.playedMidi - attempt.expectedMidi) > 2)
  const extra = attempts.filter((attempt) => attempt.kind === 'extra')
  const timed = targets.filter((attempt): attempt is TutorAttempt & { deltaMs: number } => attempt.correctPitch && attempt.deltaMs !== null)
  const early = timed.filter((attempt) => attempt.deltaMs < -targetTimingMs)
  const late = timed.filter((attempt) => attempt.deltaMs > targetTimingMs)
  const timingSpread = standardDeviation(timed.map((attempt) => attempt.deltaMs))

  if (incomplete.length) result.push(make('incomplete-chord', incomplete.length, ids(incomplete), 'Accordo incompleto', `${incomplete.length} accord${incomplete.length === 1 ? 'o' : 'i'} senza tutte le voci`, 'Una o più dita potrebbero non premere o silenziare bene la corda', `Forma l'accordo lentamente, suona le corde una alla volta e poi esegui il colpo completo.`))
  if (nearby.length) result.push(make('nearby-pitch', nearby.length, ids(nearby), 'Posizione della nota', `${nearby.length} not${nearby.length === 1 ? 'a era' : 'e erano'} a uno o due semitoni dal bersaglio`, 'Probabile tasto adiacente o riferimento visivo perso; dall’audio non si può confermare quale corda hai usato', `Guarda corda e tasto indicati, appoggia il dito vicino al fret e verifica la nota prima di ripartire.`))
  if (otherWrong.length) result.push(make('wrong-pitch', otherWrong.length, ids(otherWrong), 'Note corrette', `${otherWrong.length} attacch${otherWrong.length === 1 ? 'o' : 'i'} con altezza diversa`, 'La posizione non è ancora automatizzata', `Fermati sulla coppia di note coinvolta, nominale ad alta voce e alternale senza tempo.`))
  if (missed.length) result.push(make('missed-note', missed.length, missed.map((note) => note.id), 'Continuità del riff', `${missed.length} not${missed.length === 1 ? 'a non è stata consolidata' : 'e non sono state consolidate'}`, 'Il passaggio può richiedere troppo movimento o non essere ancora memorizzato', `Isola il passaggio e completa tre ripetizioni pulite prima di riattivare il brano.`))
  if (extra.length) result.push(make('extra-attack', extra.length, [], 'Controllo e muting', `${extra.length} attacch${extra.length === 1 ? 'o extra' : 'i extra'}`, 'La pennata può intercettare una corda vicina o una corda può restare libera', `Riduci l'ampiezza della pennata e usa entrambe le mani per silenziare le corde non suonate.`))
  if (timed.length >= 3 && early.length / timed.length >= .55) result.push(make('consistently-early', early.length, ids(early), 'Anticipo costante', `${early.length} di ${timed.length} note arrivano prima del battito`, 'Potresti reagire alla previsione visiva invece di appoggiarti al click', `Conta “uno-e-due-e” e lascia che il click coincida con l'attacco, senza rincorrerlo.`))
  if (timed.length >= 3 && late.length / timed.length >= .55) result.push(make('consistently-late', late.length, ids(late), 'Ritardo costante', `${late.length} di ${timed.length} note arrivano dopo il battito`, 'Il gesto potrebbe partire solo dopo aver sentito il click', `Prepara dito e plettro in anticipo; il click deve essere coperto dal tuo attacco.`))
  if (timed.length >= 4 && timingSpread > Math.max(95, targetTimingMs * .9) && early.length / timed.length < .55 && late.length / timed.length < .55) result.push(make('unstable-timing', timed.length, ids(timed), 'Regolarità ritmica', `Gli attacchi oscillano di circa ${Math.round(timingSpread)} ms`, 'Il movimento della mano destra potrebbe interrompersi tra le note', `Mantieni la mano destra in moto continuo e prova prima il ritmo su corde stoppate.`))

  const articulated = targets.flatMap((attempt) => attempt.articulation ? [attempt] : [])
  if (articulationTarget && articulated.length) {
    const failed = articulated.filter((attempt) => !evaluateArticulation(attempt.articulation!, articulationTarget))
    if (failed.length) {
      const tooShort = failed.filter((attempt) => articulationTarget.minDurationMs !== undefined && attempt.articulation!.durationMs < articulationTarget.minDurationMs)
      const tooLong = failed.filter((attempt) => articulationTarget.maxDurationMs !== undefined && attempt.articulation!.durationMs > articulationTarget.maxDurationMs)
      if (tooShort.length >= tooLong.length && tooShort.length) result.push(make('too-short', tooShort.length, ids(tooShort), 'Sustain della nota', `${tooShort.length} note si spengono troppo presto`, 'La pressione della mano sinistra potrebbe essere rilasciata in anticipo', `Mantieni la pressione fino alla nota successiva e rilassa solo sul cambio.`))
      else if (tooLong.length) result.push(make('too-long', tooLong.length, ids(tooLong), 'Stop della nota', `${tooLong.length} note durano troppo`, 'Il rilascio o il palm muting potrebbe arrivare tardi', `Appoggia il palmo vicino al ponte e interrompi il suono come parte del ritmo.`))
    }
  }
  const peaks = articulated.map((attempt) => attempt.articulation!.peakLevel)
  if (peaks.length >= 4 && coefficientOfVariation(peaks) > 28) result.push(make('uneven-attack', peaks.length, ids(articulated), 'Dinamica uniforme', `Il volume degli attacchi varia del ${Math.round(coefficientOfVariation(peaks))}%`, 'Profondità e forza della pennata non sono ancora costanti', `Lascia sporgere poco il plettro e usa la stessa escursione su ogni colpo.`))
  return result
}

function prescribe(lesson: Lesson, primary: LearningDiagnostic | null, speed: number, targetAccuracy: number, targetTimingMs: number): PracticePrescription {
  const accuracyCodes: LearningDiagnosticCode[] = ['missed-note', 'nearby-pitch', 'wrong-pitch', 'incomplete-chord', 'extra-attack']
  const timingCodes: LearningDiagnosticCode[] = ['consistently-early', 'consistently-late', 'unstable-timing']
  const reduction = primary && accuracyCodes.includes(primary.code) ? 10 : primary && timingCodes.includes(primary.code) ? 5 : 0
  const nextSpeed = primary ? Math.max(50, speed - reduction) : Math.min(110, speed + 5)
  return {
    focus: primary?.label ?? 'Consolidamento',
    instruction: primary?.instruction ?? 'Ripeti mantenendo rilassate entrambe le mani.',
    speed: nextSpeed,
    mode: primary ? (accuracyCodes.includes(primary.code) ? 'guide' : 'slow') : 'memory',
    loop: primary?.affectedNoteIds.length ? loopFor(lesson, primary.affectedNoteIds) : undefined,
    repetitions: primary ? 3 : 1,
    successCriterion: primary && timingCodes.includes(primary.code)
      ? `3 esecuzioni con errore medio ≤ ${targetTimingMs} ms`
      : `3 esecuzioni con almeno ${targetAccuracy}% di note corrette`,
  }
}

function loopFor(lesson: Lesson, noteIds: string[]) {
  const notes = lesson.notes.filter((note) => noteIds.includes(note.id) || (note.sourceNoteId && noteIds.includes(note.sourceNoteId)))
  if (!notes.length) return undefined
  const first = Math.max(0, Math.floor(Math.min(...notes.map((note) => note.beat))) - 1)
  const last = Math.max(...notes.map((note) => note.beat + note.duration))
  return { start: first, end: Math.min(Math.max(...lesson.notes.map((note) => note.beat + note.duration)), Math.max(first + 2, Math.ceil(last) + 1)) }
}

function make(code: LearningDiagnosticCode, count: number, affectedNoteIds: string[], label: string, evidence: string, likelyCause: string, instruction: string): LearningDiagnostic {
  return { code, count, affectedNoteIds, label, evidence, likelyCause, instruction, severity: count >= 3 ? 'priority' : 'attention' }
}

function diagnosticScore(diagnostic: LearningDiagnostic) {
  const weight: Record<LearningDiagnosticCode, number> = { 'incomplete-chord': 8, 'nearby-pitch': 7, 'wrong-pitch': 7, 'missed-note': 6, 'extra-attack': 6, 'consistently-early': 5, 'consistently-late': 5, 'unstable-timing': 5, 'too-short': 4, 'too-long': 4, 'uneven-attack': 3 }
  return weight[diagnostic.code] + Math.min(5, diagnostic.count)
}

function ids(attempts: TutorAttempt[]) { return [...new Set(attempts.flatMap((attempt) => attempt.noteId ? [attempt.noteId] : []))] }
function average(values: number[]) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : 0 }
function standardDeviation(values: number[]) { const mean = average(values); return Math.sqrt(average(values.map((value) => (value - mean) ** 2))) }
function coefficientOfVariation(values: number[]) { const mean = average(values); return mean > 0 ? standardDeviation(values) / mean * 100 : 0 }
