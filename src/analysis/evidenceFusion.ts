import type { TranscribedNote } from './types'

export type DecisionEvidence = {
  source: 'basic-pitch' | 'sensitive-reanalysis' | 'verified-tab' | 'external-consensus' | 'manual-confirmation'
  confidence: number
  sourceId: string
  listened?: boolean
  independentSources?: number
}
export type EvidencedNote = TranscribedNote & { decisionEvidence: DecisionEvidence[]; learnable: boolean }
export type AnalysisWindow = { startSeconds: number; endSeconds: number; reason: 'low-confidence' | 'source-disagreement' | 'timing-gap' }

export function doubtfulWindows(notes: EvidencedNote[], paddingSeconds = .35): AnalysisWindow[] {
  const windows = notes.filter((note) => {
    const confidence = note.confidence || 0
    const positions = new Set(note.decisionEvidence.filter((evidence) => evidence.source === 'verified-tab' || evidence.source === 'external-consensus').map((evidence) => evidence.sourceId))
    return confidence < .68 || note.reviewReasons?.length || (positions.size > 1 && Math.max(...note.decisionEvidence.map((evidence) => evidence.confidence), 0) < .78)
  }).map((note) => ({ startSeconds: Math.max(0, note.startTimeSeconds - paddingSeconds), endSeconds: note.startTimeSeconds + note.durationSeconds + paddingSeconds, reason: (note.confidence || 0) < .68 ? 'low-confidence' as const : 'source-disagreement' as const }))
  return mergeWindows(windows)
}

export function fuseAnalysisEvidence(base: EvidencedNote[], reanalysis: EvidencedNote[], consensus: EvidencedNote[], manual: EvidencedNote[] = []): EvidencedNote[] {
  const result = base.map((note) => ({ ...note, decisionEvidence: [...note.decisionEvidence] }))
  for (const incoming of [...reanalysis, ...consensus, ...manual]) {
    const index = closestNote(result, incoming)
    if (index < 0) { result.push(finalize(incoming)); continue }
    const current = result[index]; const incomingWeight = evidenceWeight(incoming); const currentWeight = evidenceWeight(current)
    if (incomingWeight >= currentWeight || current.pitchMidi !== incoming.pitchMidi) {
      result[index] = finalize({ ...current, ...incoming, decisionEvidence: uniqueEvidence([...current.decisionEvidence, ...incoming.decisionEvidence]) })
    } else result[index] = finalize({ ...current, decisionEvidence: uniqueEvidence([...current.decisionEvidence, ...incoming.decisionEvidence]) })
  }
  return result.map(finalize).sort((left, right) => left.startTimeSeconds - right.startTimeSeconds || left.pitchMidi - right.pitchMidi)
}

export function mayFeedLocalLearning(note: EvidencedNote) {
  return note.decisionEvidence.some((evidence) => evidence.source === 'manual-confirmation' && evidence.listened && evidence.confidence >= .8)
    || note.decisionEvidence.some((evidence) => evidence.source === 'external-consensus' && evidence.confidence >= .82 && (evidence.independentSources || 0) >= 2)
}

function finalize(note: EvidencedNote): EvidencedNote { return { ...note, learnable: mayFeedLocalLearning(note) } }
function evidenceWeight(note: EvidencedNote) { return note.decisionEvidence.reduce((best, evidence) => Math.max(best, evidence.confidence * (evidence.source === 'manual-confirmation' && evidence.listened ? 1.2 : evidence.source === 'external-consensus' ? 1.1 : 1)), note.confidence || 0) }
function closestNote(notes: EvidencedNote[], incoming: EvidencedNote) {
  let best = -1; let bestDistance = .22
  notes.forEach((note, index) => { const pitchPenalty = note.pitchMidi === incoming.pitchMidi ? 0 : .16; const distance = Math.abs(note.startTimeSeconds - incoming.startTimeSeconds) + pitchPenalty; if (distance < bestDistance) { best = index; bestDistance = distance } })
  return best
}
function uniqueEvidence(evidence: DecisionEvidence[]) { const seen = new Set<string>(); return evidence.filter((item) => { const key = `${item.source}:${item.sourceId}`; if (seen.has(key)) return false; seen.add(key); return true }) }
function mergeWindows(windows: AnalysisWindow[]) {
  const sorted = [...windows].sort((a, b) => a.startSeconds - b.startSeconds); const result: AnalysisWindow[] = []
  for (const window of sorted) { const previous = result.at(-1); if (previous && window.startSeconds <= previous.endSeconds + .15) previous.endSeconds = Math.max(previous.endSeconds, window.endSeconds); else result.push({ ...window }) }
  return result
}
