import { starterLesson, type Lesson, type LessonNote } from './lesson'
import type { ArticulationTarget } from './articulation'

export type CurriculumUnit = {
  id: string
  chapter: 1 | 2 | 3 | 4 | 5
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
  { id: 4 as const, label: 'CAPITOLO 04', title: 'Fai parlare una nota.', description: 'Slide, legati e pentatonica trasformano la precisione di base in fraseggio musicale.' },
  { id: 5 as const, label: 'CAPITOLO 05', title: 'Controlla il suono. Costruisci un riff.', description: 'Intonazione, vibrato, silenzi e tecniche miste preparano a studiare sezioni complete.' },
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

const techniqueNotes = (
  prefix: string,
  pattern: Array<[midi: number, string: number, fret: number, beat: number, technique?: LessonNote['technique'], duration?: number]>,
): LessonNote[] => pattern.map(([midi, string, fret, beat, technique, duration = 1], index) => ({
  id: `${prefix}-${index}`,
  name: midiName(midi),
  midi,
  string,
  fret,
  beat,
  duration,
  technique,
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
  {
    id: 'slide-control', chapter: 4, order: 13, title: 'Binari sul manico', concept: 'Slide intonato',
    skill: 'Mantieni pressione e volume durante lo spostamento', estimatedMinutes: 14, targetAccuracy: 80, targetTimingMs: 155,
    coachTip: 'Plettra la prima nota soltanto: il dito resta a contatto e si ferma esattamente sul tasto di arrivo.',
    lesson: makeLesson('slide-control', 'Binari sul manico', 'Slide brevi sulla sesta corda, con arrivo sul battito', 68, techniqueNotes('sl', [
      [40, 6, 0, 0], [43, 6, 3, 1, 'slide'], [45, 6, 5, 2, 'slide'], [43, 6, 3, 3, 'slide'],
      [40, 6, 0, 4, 'slide'], [43, 6, 3, 5, 'slide'], [45, 6, 5, 6, 'slide'], [40, 6, 0, 7, 'slide'],
    ])),
  },
  {
    id: 'hammer-on-control', chapter: 4, order: 14, title: 'La seconda nota', concept: 'Hammer-on',
    skill: 'Produci una nota chiara senza una seconda pennata', estimatedMinutes: 14, targetAccuracy: 81, targetTimingMs: 150,
    coachTip: 'Il dito cade vicino al fret con un gesto rapido; non serve stringere piÃ¹ forte dopo lâ€™attacco.',
    lesson: makeLesson('hammer-on-control', 'La seconda nota', 'Coppie plettrataâ€“hammer-on sulle corde basse', 66, techniqueNotes('ho', [
      [40, 6, 0, 0], [42, 6, 2, 1, 'hammer-on'], [43, 6, 3, 2], [45, 6, 5, 3, 'hammer-on'],
      [45, 5, 0, 4], [47, 5, 2, 5, 'hammer-on'], [48, 5, 3, 6], [50, 5, 5, 7, 'hammer-on'],
    ])),
  },
  {
    id: 'pull-off-control', chapter: 4, order: 15, title: 'Ritorno elastico', concept: 'Pull-off',
    skill: 'Mantieni viva la corda mentre liberi il dito', estimatedMinutes: 15, targetAccuracy: 81, targetTimingMs: 150,
    coachTip: 'Prepara entrambe le note e sfila il dito verso il pavimento: sollevarlo soltanto produce poco volume.',
    lesson: makeLesson('pull-off-control', 'Ritorno elastico', 'Coppie plettrataâ€“pull-off su due corde', 66, techniqueNotes('po', [
      [43, 6, 3, 0], [40, 6, 0, 1, 'pull-off'], [45, 6, 5, 2], [43, 6, 3, 3, 'pull-off'],
      [48, 5, 3, 4], [45, 5, 0, 5, 'pull-off'], [50, 5, 5, 6], [47, 5, 2, 7, 'pull-off'],
    ])),
  },
  {
    id: 'minor-pentatonic-box', chapter: 4, order: 16, title: 'La mappa del rock', concept: 'Pentatonica minore di Mi',
    skill: 'Attraversa sei corde mantenendo posizione e diteggiatura', estimatedMinutes: 18, targetAccuracy: 83, targetTimingMs: 145,
    coachTip: 'Non cercare velocitÃ : anticipa con lo sguardo la corda successiva e lascia le dita vicine ai tasti.',
    lesson: makeLesson('minor-pentatonic-box', 'La mappa del rock', 'Prima posizione della pentatonica di Mi, salita e discesa', 72, notes('mp', [
      [40, 6, 0, 0], [43, 6, 3, .5], [45, 5, 0, 1], [47, 5, 2, 1.5],
      [50, 4, 0, 2], [52, 4, 2, 2.5], [55, 3, 0, 3], [57, 3, 2, 3.5],
      [59, 2, 0, 4], [62, 2, 3, 4.5], [64, 1, 0, 5], [67, 1, 3, 5.5],
      [64, 1, 0, 6], [62, 2, 3, 6.5], [59, 2, 0, 7], [57, 3, 2, 7.5],
      [55, 3, 0, 8], [52, 4, 2, 8.5], [50, 4, 0, 9], [47, 5, 2, 9.5],
      [45, 5, 0, 10], [43, 6, 3, 10.5], [40, 6, 0, 11],
    ]).map((note) => ({ ...note, duration: .5 }))),
  },
  {
    id: 'bend-target', chapter: 5, order: 17, title: 'Tira fino alla nota', concept: 'Bend di un semitono',
    skill: 'Raggiungi unâ€™intonazione precisa, non una deformazione casuale', estimatedMinutes: 16, targetAccuracy: 80, targetTimingMs: 170,
    coachTip: 'Ascolta prima la nota bersaglio al tasto 3, poi torna al tasto 2 e piega finchÃ© coincide.',
    lesson: makeLesson('bend-target', 'Tira fino alla nota', 'Confronta il riferimento e raggiungilo con un bend al tasto 2', 58, techniqueNotes('bd', [
      [58, 3, 3, 0, 'normal', 2], [57, 3, 2, 2], [58, 3, 2, 3, 'bend', 2],
      [58, 3, 3, 6, 'normal', 2], [57, 3, 2, 8], [58, 3, 2, 9, 'bend', 2],
    ])),
  },
  {
    id: 'vibrato-control', chapter: 5, order: 18, title: 'Una nota che respira', concept: 'Vibrato controllato',
    skill: 'Oscilla attorno al centro senza perdere intonazione', estimatedMinutes: 16, targetAccuracy: 82, targetTimingMs: 180,
    coachTip: 'Prima stabilizza la nota; poi aggiungi oscillazioni lente e regolari usando polso e avambraccio.',
    lesson: makeLesson('vibrato-control', 'Una nota che respira', 'Note lunghe con centro stabile e vibrato graduale', 56, techniqueNotes('vb', [
      [57, 3, 2, 0, 'normal', 2], [57, 3, 2, 2, 'vibrato', 3],
      [62, 2, 3, 6, 'normal', 2], [62, 2, 3, 8, 'vibrato', 3],
    ])),
  },
  {
    id: 'rests-and-muting', chapter: 5, order: 19, title: 'Il peso del silenzio', concept: 'Pause e muting',
    skill: 'Ferma la corda nel punto previsto senza perdere la pulsazione', estimatedMinutes: 16, targetAccuracy: 84, targetTimingMs: 140,
    coachTip: 'Il silenzio Ã¨ un evento ritmico: continua a muovere la mano anche quando la corda deve restare muta.',
    articulationTarget: { mode: 'muted', label: 'stop controllati', targetAccuracy: 72, maxDurationMs: 310, maxSustainRatio: .4 },
    lesson: makeLesson('rests-and-muting', 'Il peso del silenzio', 'Colpi corti, pause esplicite e ripartenze sul battito', 78, techniqueNotes('rm', [
      [40, 6, 0, 0, 'palm-mute', .5], [40, 6, 0, .5, 'palm-mute', .5],
      [43, 6, 3, 2, 'palm-mute', .5], [43, 6, 3, 2.5, 'palm-mute', .5],
      [45, 6, 5, 4, 'palm-mute', .5], [40, 6, 0, 5.5, 'palm-mute', .5],
      [43, 6, 3, 7, 'palm-mute', .5], [40, 6, 0, 7.5, 'palm-mute', .5],
    ])),
  },
  {
    id: 'mixed-technique-riff', chapter: 5, order: 20, title: 'Il tuo primo riff completo', concept: 'Tecniche combinate',
    skill: 'Unisci legati, slide, cambi corda e pause in una frase coerente', estimatedMinutes: 20, targetAccuracy: 85, targetTimingMs: 135,
    coachTip: 'Studia due battute alla volta; collega le frasi solo quando gli attacchi restano stabili per tre ripetizioni.',
    lesson: makeLesson('mixed-technique-riff', 'Il tuo primo riff completo', 'Un micro-riff musicale che combina le competenze acquisite', 74, techniqueNotes('mx', [
      [40, 6, 0, 0, 'palm-mute', .5], [43, 6, 3, .5, 'hammer-on', .5],
      [45, 5, 0, 1], [47, 5, 2, 1.5, 'hammer-on', .5], [45, 5, 0, 2, 'pull-off'],
      [43, 6, 3, 3], [45, 6, 5, 3.5, 'slide', .5], [40, 6, 0, 4, 'slide'],
      [40, 6, 0, 5, 'palm-mute', .5], [43, 6, 3, 6], [45, 6, 5, 6.5, 'slide', 1.5],
    ])),
  },
]

export function isUnitUnlocked(index: number, completedIds: Set<string>) {
  return index === 0 || completedIds.has(curriculum[index - 1].id)
}

export function nextUnit(currentId: string) {
  const index = curriculum.findIndex((unit) => unit.id === currentId)
  return index >= 0 ? curriculum[index + 1] ?? null : null
}

export type MasteryChecks = {
  accuracy: boolean
  timing: boolean
  articulation: boolean
  mastered: boolean
}

export function masteryChecks(unit: CurriculumUnit, report: { accuracy: number; timingAverageMs: number; articulationAccuracy?: number | null }): MasteryChecks {
  const accuracy = report.accuracy >= unit.targetAccuracy
  const timing = report.timingAverageMs <= unit.targetTimingMs
  const articulation = !unit.articulationTarget
    || (report.articulationAccuracy !== null
      && report.articulationAccuracy !== undefined
      && report.articulationAccuracy >= unit.articulationTarget.targetAccuracy)
  return { accuracy, timing, articulation, mastered: accuracy && timing && articulation }
}

export function hasMasteredUnit(unit: CurriculumUnit, report: { accuracy: number; timingAverageMs: number; articulationAccuracy?: number | null }) {
  return masteryChecks(unit, report).mastered
}

function makeLesson(id: string, title: string, subtitle: string, bpm: number, lessonNotes: LessonNote[]): Lesson {
  return { id, title, subtitle, bpm, tuning: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'], focus: subtitle, notes: lessonNotes }
}

function midiName(midi: number) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  return `${names[midi % 12]}${Math.floor(midi / 12) - 1}`
}
