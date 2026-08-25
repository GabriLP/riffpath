import type { TranscribedNote } from '../analysis/types'
import type { SongSectionKind } from './songSections'
import { durationToBeats, gridLabel, notesInSection, secondsToBeat, type BeatGrid, type TranscriptionSection } from './transcriptionEditing'
import type { TonePresetId } from './tone'
import type { GuitarTechnique } from './guitarTechnique'

export type ChordRole = 'root' | 'third' | 'fifth' | 'octave'

export type LessonNote = {
  id: string
  sourceNoteId?: string
  name: string
  midi: number
  string: number
  fret: number
  beat: number
  duration: number
  technique?: GuitarTechnique
  requiredMidis?: number[]
  requiredPitchClasses?: number[]
  chordName?: string
  chordInstruction?: string
  chordPositions?: Array<{
    midi: number
    string: number
    fret: number
    role: ChordRole
    finger?: number | null
  }>
}

export type Lesson = {
  id: string
  title: string
  subtitle: string
  bpm: number
  tuning: string[]
  focus: string
  tone?: {
    preset: TonePresetId
    confidence: number
    source: 'estimated' | 'manual'
    rationale: string
  }
  notes: LessonNote[]
  adaptation?: {
    kind: 'weak-spot'
    sourceUnitId: string
    sourceLessonId: string
    weakNoteIds: string[]
    phraseBeats: number
    repeats: number
  }
  sourceSection?: {
    id: string
    name: string
    kind: SongSectionKind
    startSeconds: number
    endSeconds: number
    bars: number
  }
  backingTrack?: {
    audioId: string
    sourceName: string
    kind: 'original' | 'no-guitar'
    startTimeSeconds: number
    endTimeSeconds: number
    /** Full decoded source duration, when known at import time. */
    durationSeconds?: number
  }
}

export const starterLesson: Lesson = {
  id: 'riff-zero',
  title: 'Riff Zero',
  subtitle: 'Prime note sulla sesta corda',
  bpm: 72,
  tuning: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'],
  focus: 'Pressione pulita e tempo costante',
  notes: [
    { id: 'n0', name: 'E2', midi: 40, string: 6, fret: 0, beat: 0, duration: 1 },
    { id: 'n1', name: 'F#2', midi: 42, string: 6, fret: 2, beat: 1, duration: 1 },
    { id: 'n2', name: 'G2', midi: 43, string: 6, fret: 3, beat: 2, duration: 1 },
    { id: 'n3', name: 'A2', midi: 45, string: 6, fret: 5, beat: 3, duration: 1 },
    { id: 'n4', name: 'G2', midi: 43, string: 6, fret: 3, beat: 4, duration: 1 },
    { id: 'n5', name: 'F#2', midi: 42, string: 6, fret: 2, beat: 5, duration: 1 },
    { id: 'n6', name: 'E2', midi: 40, string: 6, fret: 0, beat: 6, duration: 2 },
    { id: 'n7', name: 'E2', midi: 40, string: 6, fret: 0, beat: 8, duration: 1 },
    { id: 'n8', name: 'G2', midi: 43, string: 6, fret: 3, beat: 9, duration: 1 },
    { id: 'n9', name: 'A2', midi: 45, string: 6, fret: 5, beat: 10, duration: 1 },
    { id: 'n10', name: 'G2', midi: 43, string: 6, fret: 3, beat: 11, duration: 1 },
    { id: 'n11', name: 'F#2', midi: 42, string: 6, fret: 2, beat: 12, duration: 1 },
    { id: 'n12', name: 'E2', midi: 40, string: 6, fret: 0, beat: 13, duration: 3 },
  ],
}

/**
 * The transport must follow the audio window, not only the last detected note.
 *
 * A transcription can legitimately finish a few beats before the end of a
 * section (rests, held chords and noisy tails are common).  Previously that
 * made the clock complete early, so a “full song” stopped before its backing
 * track and a section could appear impossible to start again.  The backing
 * window is expressed in seconds and shares the lesson BPM, therefore it is
 * the authoritative lower bound for transport duration.
 */
export const totalBeats = (lesson: Lesson) => {
  const noteBeats = lesson.notes.length
    ? Math.max(...lesson.notes.map((note) => note.beat + note.duration))
    : 0
  const backingBeats = lesson.backingTrack
    ? Math.max(0, lesson.backingTrack.endTimeSeconds - lesson.backingTrack.startTimeSeconds) * Math.max(1, lesson.bpm) / 60
    : 0
  return Math.max(.25, noteBeats, backingBeats)
}

export function lessonFromTranscription({
  title,
  bpm,
  notes,
  section,
  grid = .5,
}: {
  title: string
  bpm: number
  notes: TranscribedNote[]
  section?: TranscriptionSection
  grid?: BeatGrid
}): Lesson {
  const safeBpm = Math.min(220, Math.max(40, Math.round(bpm || 90)))
  const secondsPerBeat = 60 / safeBpm
  const playable = notes
    .filter((note): note is TranscribedNote & { string: number; fret: number } => note.string !== null && note.fret !== null)
    .sort((a, b) => a.startTimeSeconds - b.startTimeSeconds)

  if (playable.length === 0) throw new Error('La trascrizione non contiene note suonabili.')
  const selectedSection = section ?? {
    startSeconds: playable[0].startTimeSeconds,
    endSeconds: playable[0].startTimeSeconds + 32 * secondsPerBeat,
  }
  const sectionBeats = (selectedSection.endSeconds - selectedSection.startSeconds) / secondsPerBeat
  const candidates = notesInSection(playable, selectedSection)
    .map((note, index) => ({
      id: `import-${index}`,
      name: midiName(note.pitchMidi),
      midi: note.pitchMidi,
      string: note.string,
      fret: note.fret,
      beat: secondsToBeat(note.startTimeSeconds, selectedSection.startSeconds, safeBpm, grid),
      duration: durationToBeats(note.durationSeconds, safeBpm, grid),
      amplitude: note.amplitude,
      onsetGroup: note.onsetGroup,
      startTimeSeconds: note.startTimeSeconds,
      technique: note.technique,
    }))
    .filter((note) => note.beat < sectionBeats)
  const onsetGroups = new Map<string, (typeof candidates)>()
  candidates.forEach((note) => {
    const key = note.onsetGroup === undefined
      ? `time-${Math.round(note.startTimeSeconds / 0.055)}`
      : `group-${note.onsetGroup}`
    onsetGroups.set(key, [...(onsetGroups.get(key) ?? []), note])
  })
  const lessonNotes = [...onsetGroups.values()]
    .sort((a, b) => a[0].startTimeSeconds - b[0].startTimeSeconds)
    .slice(0, 64)
    .map(buildImportedEvent)

  return {
    id: `imported-${Date.now()}`,
    title: title.trim() || 'Riff importato',
    subtitle: `Estratto ${formatTime(selectedSection.startSeconds)}–${formatTime(selectedSection.endSeconds)} · griglia ${gridLabel(grid)}`,
    bpm: safeBpm,
    tuning: ['E4', 'B3', 'G3', 'D3', 'A2', 'E2'],
    focus: 'Timing, diteggiatura e pulizia del riff',
    notes: lessonNotes,
  }
}

function buildImportedEvent(group: Array<{
  id: string
  name: string
  midi: number
  string: number
  fret: number
  beat: number
  duration: number
  amplitude: number
  onsetGroup?: number
  startTimeSeconds: number
  technique?: GuitarTechnique
}>): LessonNote {
  const notes = [...group].sort((a, b) => a.midi - b.midi || b.string - a.string)
  const root = notes[0]
  if (notes.length === 1) {
    const { id, name, midi, string, fret, beat, duration, technique } = root
    return { id, name, midi, string, fret, beat, duration, technique }
  }

  const uniqueNotes = notes.filter((note, index) => notes.findIndex((candidate) => candidate.midi === note.midi) === index)
  const requiredMidis = uniqueNotes.map((note) => note.midi)
  return {
    id: root.id,
    name: root.name,
    midi: root.midi,
    string: root.string,
    fret: root.fret,
    beat: Math.min(...notes.map((note) => note.beat)),
    duration: Math.max(...notes.map((note) => note.duration)),
    technique: notes.every((note) => note.technique === root.technique) ? root.technique : undefined,
    requiredMidis,
    chordName: identifyChord(requiredMidis),
    chordPositions: uniqueNotes.map((note) => ({
      midi: note.midi,
      string: note.string,
      fret: note.fret,
      role: chordRole(note.midi, root.midi),
    })),
  }
}

function identifyChord(midis: number[]) {
  const pitchClasses = [...new Set(midis.map((midi) => midi % 12))]
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const patterns: Array<[number[], string]> = [
    [[0, 4, 7], ''], [[0, 3, 7], 'm'], [[0, 7], '5'], [[0, 3, 6], '°'],
    [[0, 2, 7], 'sus2'], [[0, 5, 7], 'sus4'], [[0, 4, 7, 10], '7'], [[0, 4, 7, 11], 'maj7'], [[0, 3, 7, 10], 'm7'],
  ]
  for (const root of pitchClasses) {
    const intervals = pitchClasses.map((pitchClass) => (pitchClass - root + 12) % 12).sort((a, b) => a - b)
    const match = patterns.find(([pattern]) => pattern.length === intervals.length && pattern.every((value, index) => value === intervals[index]))
    if (match) return `${names[root]}${match[1]}`
  }
  return pitchClasses.map((pitchClass) => names[pitchClass]).join('–')
}

function chordRole(midi: number, rootMidi: number): ChordRole {
  const interval = (midi - rootMidi + 120) % 12
  if (interval === 0) return midi === rootMidi ? 'root' : 'octave'
  if (interval === 3 || interval === 4) return 'third'
  if (interval === 6 || interval === 7 || interval === 8) return 'fifth'
  return 'octave'
}

function midiName(midi: number) {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  return `${names[midi % 12]}${Math.floor(midi / 12) - 1}`
}

function formatTime(seconds: number) {
  const minutes = Math.floor(Math.max(0, seconds) / 60)
  const remainder = Math.floor(Math.max(0, seconds) % 60)
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`
}
