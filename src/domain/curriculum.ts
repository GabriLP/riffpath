import { starterLesson, type Lesson, type LessonNote } from './lesson'
import type { ArticulationTarget } from './articulation'

export type CurriculumUnit = {
  id: string
  chapter: 1 | 2 | 3
  order: number
  title: string
  concept: string
  skill: string
  estimatedMinutes: number
  targetAccuracy: number
  targetTimingMs: number
  coachTip: string
  articulationTarget?: ArticulationTarget
  lesson: Lesson
}

export const curriculumChapters = [
  { id: 1 as const, label: 'CAPITOLO 01', title: 'Costruisci il gesto. Poi costruisci il suono.', description: 'Ogni missione introduce una sola difficoltà. Supera la soglia per aprire la successiva.' },
  { id: 2 as const, label: 'CAPITOLO 02', title: 'Dai gesti alle progressioni.', description: 'Le fondamenta diventano musica: nuovi accordi, bassi su corde diverse e cambi preparati in anticipo.' },
  { id: 3 as const, label: 'CAPITOLO 03', title: 'Trasforma il tempo in un riff.', description: 'Accenti e controtempi portano le forme già conosciute nel linguaggio del rock.' },
]

const notes = (prefix: string, pattern: Array<[number, number, number, number]>): LessonNote[] =>
  pattern.map(([midi, string, fret, beat], index) => ({
    id: `${prefix}-${index}`,
    name: midiName(midi),
    midi,
    string,
    fret,
    beat,
    duration: 1,
  }))

const powerChordNotes = (prefix: string, pattern: Array<[number, number, number, number]>, duration = 1): LessonNote[] =>
  notes(prefix, pattern).map((note) => ({
    ...note,
    duration,
    requiredMidis: [note.midi, note.midi + 7],
    chordPositions: [
      { midi: note.midi, string: note.string, fret: note.fret, role: 'root' },
      { midi: note.midi + 7, string: note.string - 1, fret: note.fret + 2, role: 'fifth' },
    ],
  }))

const openChordShapes = {
  em: {
    chordName: 'Em', midi: 40, string: 6, fret: 0, requiredPitchClasses: [4, 7, 11],
    chordInstruction: 'Corde 6, 3, 2 e 1 libere. Medio sul tasto 2 della quinta, anulare sul tasto 2 della quarta.',
    chordPositions: [
      { midi: 40, string: 6, fret: 0, role: 'root' as const, finger: null },
      { midi: 47, string: 5, fret: 2, role: 'fifth' as const, finger: 2 },
      { midi: 52, string: 4, fret: 2, role: 'octave' as const, finger: 3 },
      { midi: 55, string: 3, fret: 0, role: 'third' as const, finger: null },
      { midi: 59, string: 2, fret: 0, role: 'fifth' as const, finger: null },
      { midi: 64, string: 1, fret: 0, role: 'octave' as const, finger: null },
    ],
  },
  g: {
    chordName: 'G', midi: 43, string: 6, fret: 3, requiredPitchClasses: [7, 11, 2],
    chordInstruction: 'Medio sul tasto 3 della sesta, indice sul tasto 2 della quinta, anulare sul tasto 3 della prima.',
    chordPositions: [
      { midi: 43, string: 6, fret: 3, role: 'root' as const, finger: 2 },
      { midi: 47, string: 5, fret: 2, role: 'third' as const, finger: 1 },
      { midi: 50, string: 4, fret: 0, role: 'fifth' as const, finger: null },
      { midi: 55, string: 3, fret: 0, role: 'octave' as const, finger: null },
      { midi: 59, string: 2, fret: 0, role: 'third' as const, finger: null },
      { midi: 67, string: 1, fret: 3, role: 'octave' as const, finger: 3 },
    ],
  },
  d: {
    chordName: 'D', midi: 50, string: 4, fret: 0, requiredPitchClasses: [2, 6, 9],
    chordInstruction: 'Non suonare sesta e quinta. Prima corda al tasto 2, seconda al tasto 3, terza al tasto 2; quarta libera.',
    chordPositions: [
      { midi: 50, string: 4, fret: 0, role: 'root' as const, finger: null },
      { midi: 57, string: 3, fret: 2, role: 'fifth' as const, finger: 1 },
      { midi: 62, string: 2, fret: 3, role: 'octave' as const, finger: 3 },
      { midi: 66, string: 1, fret: 2, role: 'third' as const, finger: 2 },
    ],
  },
  c: {
    chordName: 'C', midi: 48, string: 5, fret: 3, requiredPitchClasses: [0, 4, 7],
    chordInstruction: 'Non suonare la sesta. Anulare sul tasto 3 della quinta, medio sul tasto 2 della quarta, indice sul tasto 1 della seconda.',
    chordPositions: [
      { midi: 48, string: 5, fret: 3, role: 'root' as const, finger: 3 },
      { midi: 52, string: 4, fret: 2, role: 'third' as const, finger: 2 },
      { midi: 55, string: 3, fret: 0, role: 'fifth' as const, finger: null },
      { midi: 60, string: 2, fret: 1, role: 'octave' as const, finger: 1 },
      { midi: 64, string: 1, fret: 0, role: 'third' as const, finger: null },
    ],
  },
}

const openChordNotes = (prefix: string, pattern: Array<[keyof typeof openChordShapes, number]>, duration = 1): LessonNote[] =>
  pattern.map(([shapeId, beat], index) => {
    const shape = openChordShapes[shapeId]
    return { id: `${prefix}-${index}`, name: midiName(shape.midi), beat, duration, ...shape }
  })

export const curriculum: CurriculumUnit[] = [
  {
    id: 'open-string-pulse', chapter: 1, order: 1, title: 'Il primo impulso', concept: 'Corde e pulsazione',
    skill: 'Plettro rilassato sulla sesta corda', estimatedMinutes: 6, targetAccuracy: 65, targetTimingMs: 220,
    coachTip: 'Conta 1–2–3–4 e lascia che il plettro attraversi appena la corda.',
    articulationTarget: { mode: 'sustain', label: 'corda aperta', targetAccuracy: 60, minDurationMs: 180, minSustainRatio: .3 },
    lesson: starterLesson,
  },
  {
    id: 'left-hand-steps', chapter: 1, order: 2, title: 'Primi passi', concept: 'Dita 1–2–3',
    skill: 'Premere appena dietro il tasto', estimatedMinutes: 8, targetAccuracy: 70, targetTimingMs: 210,
    coachTip: 'Avvicina il polpastrello al fret finché la nota suona pulita con poca forza.',
    lesson: makeLesson('left-hand-steps', 'Primi passi', 'Dita 1–2–3 sulla sesta corda', 68, notes('lh', [
      [41, 6, 1, 0], [42, 6, 2, 1], [43, 6, 3, 2], [42, 6, 2, 3],
      [41, 6, 1, 4], [43, 6, 3, 5], [42, 6, 2, 6], [40, 6, 0, 7],
    ])),
  },
  {
    id: 'string-crossing', chapter: 1, order: 3, title: 'Cambio corsia', concept: 'Cambio di corda',
    skill: 'Sesta e quinta corda senza rumori', estimatedMinutes: 9, targetAccuracy: 72, targetTimingMs: 195,
    coachTip: 'Muovi il polso di pochi millimetri e spegni la corda che hai appena lasciato.',
    lesson: makeLesson('string-crossing', 'Cambio corsia', 'Alterna Mi e La mantenendo il tempo', 72, notes('sc', [
      [40, 6, 0, 0], [45, 5, 0, 1], [43, 6, 3, 2], [47, 5, 2, 3],
      [40, 6, 0, 4], [45, 5, 0, 5], [43, 6, 3, 6], [47, 5, 2, 7],
    ])),
  },
  {
    id: 'alternate-picking', chapter: 1, order: 4, title: 'Motore alternato', concept: 'Pennata alternata',
    skill: 'Giù e su con movimento minimo', estimatedMinutes: 10, targetAccuracy: 75, targetTimingMs: 180,
    coachTip: 'Pensa a giù e su come alle due metà di un unico ciclo continuo.',
    lesson: makeLesson('alternate-picking', 'Motore alternato', 'Ottavi regolari in stile rock', 82, notes('ap', [
      [40, 6, 0, 0], [40, 6, 0, .5], [43, 6, 3, 1], [43, 6, 3, 1.5],
      [45, 5, 0, 2], [45, 5, 0, 2.5], [47, 5, 2, 3], [47, 5, 2, 3.5],
      [40, 6, 0, 4], [40, 6, 0, 4.5], [43, 6, 3, 5], [43, 6, 3, 5.5],
    ])),
  },
  {
    id: 'power-chord-roots', chapter: 1, order: 5, title: 'Fondamenta pesanti', concept: 'Radici dei power chord',
    skill: 'Sposta la forma lungo la sesta corda', estimatedMinutes: 12, targetAccuracy: 78, targetTimingMs: 175,
    coachTip: 'Prepara la forma intera prima del colpo e rilassa la pressione durante lo spostamento.',
    articulationTarget: { mode: 'sustain', label: 'power chord aperto', targetAccuracy: 65, minDurationMs: 160, minSustainRatio: .28 },
    lesson: makeLesson('power-chord-roots', 'Fondamenta pesanti', 'Prepara E5, G5 e A5: radice e quinta devono suonare insieme', 76, powerChordNotes('pc', [
      [40, 6, 0, 0], [40, 6, 0, 1], [43, 6, 3, 2], [43, 6, 3, 3],
      [45, 6, 5, 4], [45, 6, 5, 5], [43, 6, 3, 6], [40, 6, 0, 7],
    ])),
  },
  {
    id: 'palm-mute-grid', chapter: 1, order: 6, title: 'Macchina ritmica', concept: 'Palm muting',
    skill: 'Controlla sustain e silenzi', estimatedMinutes: 12, targetAccuracy: 80, targetTimingMs: 160,
    coachTip: 'Appoggia il bordo del palmo vicino al ponte: accorcia il suono senza cancellarlo.',
    articulationTarget: { mode: 'muted', label: 'palm muting corto', targetAccuracy: 70, maxDurationMs: 330, maxSustainRatio: .42 },
    lesson: makeLesson('palm-mute-grid', 'Macchina ritmica', 'Impulsi corti e controllati sulla sesta corda', 88, notes('pm', [
      [40, 6, 0, 0], [40, 6, 0, .5], [40, 6, 0, 1], [43, 6, 3, 2],
      [40, 6, 0, 3], [40, 6, 0, 3.5], [45, 6, 5, 4], [43, 6, 3, 6],
    ])),
  },
  {
    id: 'open-chord-change', chapter: 1, order: 7, title: 'Due mondi aperti', concept: 'Accordi aperti Em e G',
    skill: 'Fai suonare sei corde e cambia forma senza fermare il tempo', estimatedMinutes: 14, targetAccuracy: 76, targetTimingMs: 190,
    coachTip: 'Lascia le dita vicine al manico: le corde libere ti regalano il tempo necessario per preparare il cambio.',
    articulationTarget: { mode: 'sustain', label: 'accordo aperto pulito', targetAccuracy: 65, minDurationMs: 220, minSustainRatio: .32 },
    lesson: makeLesson('open-chord-change', 'Due mondi aperti', 'Alterna Em e G: radice, terza e quinta devono emergere insieme', 68, openChordNotes('oc', [
      ['em', 0], ['em', 1], ['g', 2], ['g', 3], ['em', 4], ['em', 5], ['g', 6], ['em', 7],
    ])),
  },
  {
    id: 'four-chord-loop', chapter: 2, order: 8, title: 'Quattro accordi', concept: 'Progressione G–D–Em–C',
    skill: 'Cambia forma e corda di basso senza interrompere la pulsazione', estimatedMinutes: 16, targetAccuracy: 78, targetTimingMs: 185,
    coachTip: 'Guarda una forma in anticipo e lascia che l’ultima parte del movimento cada sulle corde libere.',
    articulationTarget: { mode: 'sustain', label: 'progressione pulita', targetAccuracy: 68, minDurationMs: 260, minSustainRatio: .34 },
    lesson: makeLesson('four-chord-loop', 'Quattro accordi', 'G–D–Em–C: una progressione completa con bassi su corde diverse', 64, openChordNotes('fc', [
      ['g', 0], ['d', 2], ['em', 4], ['c', 6],
      ['g', 8], ['d', 10], ['em', 12], ['c', 14],
    ], 2)),
  },
  {
    id: 'steady-strumming', chapter: 2, order: 9, title: 'Mano in marcia', concept: 'Pennata in quarti',
    skill: 'Mantieni quattro colpi uguali mentre la mano sinistra cambia accordo', estimatedMinutes: 14, targetAccuracy: 80, targetTimingMs: 170,
    coachTip: 'La mano destra non aspetta il cambio: continua a disegnare il tempo e lascia alla sinistra il compito di arrivare.',
    articulationTarget: { mode: 'sustain', label: 'accordi uniformi', targetAccuracy: 70, minDurationMs: 210, minSustainRatio: .3 },
    lesson: makeLesson('steady-strumming', 'Mano in marcia', 'Quattro pennate in giù per ogni accordo: G–D–Em–C', 70, openChordNotes('ss', [
      ['g', 0], ['g', 1], ['g', 2], ['g', 3],
      ['d', 4], ['d', 5], ['d', 6], ['d', 7],
      ['em', 8], ['em', 9], ['em', 10], ['em', 11],
      ['c', 12], ['c', 13], ['c', 14], ['c', 15],
    ])),
  },
  {
    id: 'eighth-note-strumming', chapter: 2, order: 10, title: 'Otto cilindri', concept: 'Pennata in ottavi',
    skill: 'Alterna giù e su senza deformare gli accordi', estimatedMinutes: 16, targetAccuracy: 82, targetTimingMs: 150,
    coachTip: 'La mano oscilla sempre: giù sui numeri, su sulle congiunzioni, anche durante il cambio di forma.',
    articulationTarget: { mode: 'sustain', label: 'ottavi leggibili', targetAccuracy: 72, minDurationMs: 150, minSustainRatio: .24 },
    lesson: makeLesson('eighth-note-strumming', 'Otto cilindri', 'Ottavi continui su Em–C–G–D', 72, openChordNotes('es', [
      ['em', 0], ['em', .5], ['em', 1], ['em', 1.5],
      ['c', 2], ['c', 2.5], ['c', 3], ['c', 3.5],
      ['g', 4], ['g', 4.5], ['g', 5], ['g', 5.5],
      ['d', 6], ['d', 6.5], ['d', 7], ['d', 7.5],
    ], .5)),
  },
  {
    id: 'open-chord-arpeggio', chapter: 2, order: 11, title: 'Accordi in filigrana', concept: 'Primo arpeggio',
    skill: 'Attraversa le corde dell’accordo una nota alla volta', estimatedMinutes: 17, targetAccuracy: 82, targetTimingMs: 155,
    coachTip: 'Mantieni la forma completa e lascia che sia la mano destra a scegliere una corda per volta.',
    articulationTarget: { mode: 'sustain', label: 'note collegate', targetAccuracy: 72, minDurationMs: 240, minSustainRatio: .34 },
    lesson: makeLesson('open-chord-arpeggio', 'Accordi in filigrana', 'Em–C–G–D scomposti in quattro corde', 66, notes('oa', [
      [40, 6, 0, 0], [47, 5, 2, 1], [52, 4, 2, 2], [55, 3, 0, 3],
      [48, 5, 3, 4], [52, 4, 2, 5], [55, 3, 0, 6], [60, 2, 1, 7],
      [43, 6, 3, 8], [47, 5, 2, 9], [50, 4, 0, 10], [55, 3, 0, 11],
      [50, 4, 0, 12], [57, 3, 2, 13], [62, 2, 3, 14], [66, 1, 2, 15],
    ])),
  },
  {
    id: 'syncopated-power-groove', chapter: 3, order: 12, title: 'Controtempo pesante', concept: 'Primo groove rock',
    skill: 'Fai cadere i power chord anche tra gli impulsi principali', estimatedMinutes: 18, targetAccuracy: 84, targetTimingMs: 140,
    coachTip: 'Continua a contare gli ottavi: il controtempo è uno spazio preciso, non un colpo anticipato a caso.',
    articulationTarget: { mode: 'muted', label: 'groove stoppato', targetAccuracy: 74, maxDurationMs: 360, maxSustainRatio: .46 },
    lesson: makeLesson('syncopated-power-groove', 'Controtempo pesante', 'E5–G5–A5 tra battiti e levare', 78, powerChordNotes('sg', [
      [40, 6, 0, 0], [40, 6, 0, .5], [43, 6, 3, 1.5], [43, 6, 3, 2],
      [45, 6, 5, 3], [40, 6, 0, 3.5], [43, 6, 3, 4.5], [45, 6, 5, 5.5],
      [40, 6, 0, 6], [40, 6, 0, 6.5], [43, 6, 3, 7.5],
    ], .5)),
  },
]

export function isUnitUnlocked(index: number, completedIds: Set<string>) {
  return index === 0 || completedIds.has(curriculum[index - 1].id)
}

export function nextUnit(currentId: string) {
  const index = curriculum.findIndex((unit) => unit.id === currentId)
  return index >= 0 ? curriculum[index + 1] ?? null : curriculum[0]
}

export function hasMasteredUnit(unit: CurriculumUnit, report: { accuracy: number; timingAverageMs: number; articulationAccuracy?: number | null }) {
  const articulationReady = !unit.articulationTarget
    || (report.articulationAccuracy !== null
      && report.articulationAccuracy !== undefined
      && report.articulationAccuracy >= unit.articulationTarget.targetAccuracy)
  return report.accuracy >= unit.targetAccuracy && report.timingAverageMs <= unit.targetTimingMs && articulationReady
}

function makeLesson(id: string, title: string, subtitle: string, bpm: number, lessonNotes: LessonNote[]): Lesson {
  return { id, title, subtitle, bpm, tuning: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'], focus: subtitle, notes: lessonNotes }
}

function midiName(midi: number) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  return `${names[midi % 12]}${Math.floor(midi / 12) - 1}`
}
