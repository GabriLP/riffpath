import type { FingeringPreference } from '../domain/transcriptionLearning'
import type { TranscribedNote } from './types'

type UnmappedNote = Omit<TranscribedNote, 'string' | 'fret'>

export async function optimizeTabWithNativeCore(
  notes: UnmappedNote[],
  preferences: FingeringPreference[],
  evidence: NativeTabOptimizationRequest['evidence'] = [],
  options: { tuning?: number[]; capo?: number; maxFret?: number } = {},
): Promise<TranscribedNote[] | null> {
  if (!globalThis.window?.riffPath?.optimizeTab || notes.length === 0) return null
  try {
    const result = await globalThis.window.riffPath.optimizeTab({
      notes: notes.map(({ pitchMidi, startTimeSeconds, durationSeconds, onsetGroup, confidence, technique, pitchBends }, index) => {
        const linked = ['hammer-on', 'pull-off', 'slide'].includes(technique || '')
        const nextLinked = ['hammer-on', 'pull-off', 'slide'].includes(notes[index + 1]?.technique || '')
        return { pitchMidi, startTimeSeconds, durationSeconds, onsetGroup, confidence, technique: technique === 'normal' ? undefined : technique, linkId: linked ? index - 1 : nextLinked ? index : undefined, bendSemitones: technique === 'bend' ? Math.max(.5, ...pitchBends.map((value) => Math.abs(value))) : undefined }
      }),
      tuning: options.tuning,
      capo: options.capo,
      maxFret: options.maxFret,
      preferences,
      evidence,
    } as NativeTabOptimizationRequest)
    if (result.version !== '1' || result.notes.length !== notes.length) return null
    const assignmentByIndex = new Map(result.notes.map((assignment) => [assignment.noteIndex, assignment]))
    return notes.map((note, index) => {
      const assignment = assignmentByIndex.get(index)
      if (!assignment) return { ...note, string: null, fret: null }
      const reviewReasons = assignment.reviewReason === 'unplayable'
        ? [...new Set([...(note.reviewReasons ?? []), 'unplayable' as const])]
        : note.reviewReasons
      return { ...note, string: assignment.string, fret: assignment.fret, reviewReasons }
    })
  } catch {
    return null
  }
}
