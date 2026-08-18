import type { TranscribedNote } from './types'
import type { FingeringPreference } from '../domain/transcriptionLearning'

// MIDI pitches for strings 1 → 6 in standard tuning: E4 B3 G3 D3 A2 E2.
export const STANDARD_TUNING = [64, 59, 55, 50, 45, 40]

export type FretPosition = { string: number; fret: number }
type InputNote = Omit<TranscribedNote, 'string' | 'fret'>
type OnsetGroup = { notes: InputNote[]; assignments: GroupAssignment[] }
type GroupAssignment = { positions: FretPosition[]; localCost: number; centerFret: number; centerString: number }

const MAX_ASSIGNMENTS_PER_GROUP = 48

export function fretCandidates(pitchMidi: number, maxFret = 24): FretPosition[] {
  return STANDARD_TUNING.flatMap((openPitch, index) => {
    const fret = pitchMidi - openPitch
    return fret >= 0 && fret <= maxFret ? [{ string: index + 1, fret }] : []
  })
}

export function mapNotesToFretboard(notes: InputNote[], preferences: FingeringPreference[] = []): TranscribedNote[] {
  if (notes.length === 0) return []
  const groups = buildGroups(notes, preferences)
  const playableGroups = groups.filter((group) => group.assignments.length > 0)
  const chosen = chooseGlobalPath(playableGroups)
  const positionByNote = new Map<InputNote, FretPosition>()

  playableGroups.forEach((group, groupIndex) => {
    const assignment = chosen[groupIndex]
    group.notes.forEach((note, noteIndex) => positionByNote.set(note, assignment.positions[noteIndex]))
  })

  return notes.map((note) => {
    const position = positionByNote.get(note)
    return position
      ? { ...note, ...position }
      : { ...note, string: null, fret: null, reviewReasons: unique([...(note.reviewReasons ?? []), 'unplayable']) }
  })
}

function buildGroups(notes: InputNote[], preferences: FingeringPreference[]): OnsetGroup[] {
  const grouped = new Map<number, InputNote[]>()
  let fallbackGroup = 1_000_000
  for (const note of notes) {
    const key = note.onsetGroup ?? fallbackGroup++
    const bucket = grouped.get(key) ?? []
    bucket.push(note)
    grouped.set(key, bucket)
  }
  return [...grouped.values()].map((groupNotes) => ({
    notes: groupNotes,
    assignments: buildAssignments(groupNotes, preferences),
  }))
}

function buildAssignments(notes: InputNote[], preferences: FingeringPreference[]): GroupAssignment[] {
  if (notes.length > 6) return []
  const candidates = notes.map((note) => fretCandidates(note.pitchMidi))
  if (candidates.some((positions) => positions.length === 0)) return []
  const assignments: GroupAssignment[] = []

  const visit = (index: number, positions: FretPosition[], usedStrings: Set<number>) => {
    if (index === candidates.length) {
      assignments.push(describeAssignment(notes, positions, preferences))
      return
    }
    for (const position of candidates[index]) {
      if (usedStrings.has(position.string)) continue
      usedStrings.add(position.string)
      positions.push(position)
      visit(index + 1, positions, usedStrings)
      positions.pop()
      usedStrings.delete(position.string)
    }
  }
  visit(0, [], new Set())
  return assignments.sort((a, b) => a.localCost - b.localCost).slice(0, MAX_ASSIGNMENTS_PER_GROUP)
}

function describeAssignment(notes: InputNote[], positions: FretPosition[], preferences: FingeringPreference[]): GroupAssignment {
  const fretted = positions.filter((position) => position.fret > 0).map((position) => position.fret)
  const minFret = fretted.length ? Math.min(...fretted) : 0
  const maxFret = fretted.length ? Math.max(...fretted) : 0
  const span = maxFret - minFret
  const centerFret = fretted.length ? fretted.reduce((sum, fret) => sum + fret, 0) / fretted.length : 0
  const centerString = positions.reduce((sum, position) => sum + position.string, 0) / positions.length
  const highFretPenalty = positions.reduce((sum, position) => sum + Math.max(0, position.fret - 12) * 0.3, 0)
  const openBonus = positions.filter((position) => position.fret === 0).length * -0.18
  const stretchPenalty = span <= 4 ? span * 0.35 : 1.4 + (span - 4) * 3
  const crossingPenalty = positions.reduce((sum, position, index) => {
    const previous = positions[index - 1]
    return previous && position.string >= previous.string ? sum + 2.5 : sum
  }, 0)
  const learnedBonus = positions.reduce((sum, position, index) => {
    const preference = preferences.find((item) => item.pitchMidi === notes[index].pitchMidi && item.string === position.string && item.fret === position.fret)
    return sum + Math.min(2.5, (preference?.weight ?? 0) * .4)
  }, 0)
  return { positions: positions.map((position) => ({ ...position })), localCost: stretchPenalty + highFretPenalty + openBonus + crossingPenalty - learnedBonus, centerFret, centerString }
}

function chooseGlobalPath(groups: OnsetGroup[]): GroupAssignment[] {
  if (groups.length === 0) return []
  const costs = groups.map((group) => group.assignments.map(() => Infinity))
  const previous = groups.map((group) => group.assignments.map(() => -1))
  groups[0].assignments.forEach((assignment, index) => { costs[0][index] = assignment.localCost })

  for (let groupIndex = 1; groupIndex < groups.length; groupIndex += 1) {
    groups[groupIndex].assignments.forEach((assignment, assignmentIndex) => {
      groups[groupIndex - 1].assignments.forEach((before, beforeIndex) => {
        const cost = costs[groupIndex - 1][beforeIndex] + assignment.localCost + transitionCost(before, assignment)
        if (cost < costs[groupIndex][assignmentIndex]) {
          costs[groupIndex][assignmentIndex] = cost
          previous[groupIndex][assignmentIndex] = beforeIndex
        }
      })
    })
  }

  let cursor = indexOfMinimum(costs[costs.length - 1])
  const result = Array<GroupAssignment>(groups.length)
  for (let groupIndex = groups.length - 1; groupIndex >= 0; groupIndex -= 1) {
    result[groupIndex] = groups[groupIndex].assignments[cursor]
    cursor = previous[groupIndex][cursor]
  }
  return result
}

function transitionCost(before: GroupAssignment, after: GroupAssignment) {
  const fretMove = Math.abs(before.centerFret - after.centerFret)
  const stringMove = Math.abs(before.centerString - after.centerString)
  const largeShift = fretMove > 5 ? (fretMove - 5) * 1.8 : 0
  return fretMove * 0.72 + stringMove * 0.16 + largeShift
}

function indexOfMinimum(values: number[]) {
  let best = 0
  for (let index = 1; index < values.length; index += 1) if (values[index] < values[best]) best = index
  return best
}

function unique<T>(values: T[]) {
  return [...new Set(values)]
}
