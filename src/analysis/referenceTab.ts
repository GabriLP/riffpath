import type { TranscribedNote } from './types'

export type ReferenceTabNote = {
  beat: number
  durationBeats: number
  pitchMidi: number
  string: number | null
  fret: number | null
}

export type ReferenceTabSectionKind = 'intro' | 'verse' | 'pre-chorus' | 'chorus' | 'riff' | 'bridge' | 'interlude' | 'breakdown' | 'solo' | 'outro' | 'custom'
export type ReferenceTabSection = {
  name: string
  kind: ReferenceTabSectionKind
  startBeat: number
  endBeat: number
  source: 'marker' | 'rehearsal' | 'inferred'
  confidence: number
}

export type ReferenceTab = { title: string; bpm: number | null; notes: ReferenceTabNote[]; sections?: ReferenceTabSection[] }
export type ReferenceMatch = {
  audioIndex: number
  referenceIndex: number
  exactPitch: boolean
  pitchClassMatch: boolean
  stringMatch: boolean
  fretMatch: boolean
  timingError: number
}
export type ReferenceComparison = {
  matches: ReferenceMatch[]
  exactMatches: number
  pitchClassMatches: number
  fingeringMatches: number
  agreement: number
  coverage: number
  timingAgreement: number
  missingReferenceIndices: number[]
  extraAudioIndices: number[]
}

/** A named, independently exported reference used for consensus validation. */
export type ReferenceTabSource = { name: string; tab: ReferenceTab; qualityWeight?: number; sourceFingerprint?: string }
export type ReferenceConsensusMatch = {
  audioIndex: number
  string: number
  fret: number
  votes: number
  sourceIndices: number[]
  confidence: number
}
export type ReferenceSetComparison = {
  sources: ReferenceTabSource[]
  comparisons: ReferenceComparison[]
  primaryIndex: number
  primary: ReferenceComparison
  consensusMatches: ReferenceConsensusMatch[]
  consensusCoverage: number
  consensusAgreement: number
}

export function parseMusicXml(xml: string): ReferenceTab {
  const source = parseMusicXmlReferences(xml, 'MusicXML')[0]
  if (!source) throw new Error('La parte selezionata non contiene note leggibili.')
  return source.tab
}

export function parseMusicXmlReferences(xml: string, fileName: string): ReferenceTabSource[] {
  if (!/<score-partwise\b/i.test(xml)) throw new Error('Il file non sembra un MusicXML partwise valido.')
  const title = textOf(xml, 'movement-title') || textOf(xml, 'work-title') || 'Tablatura di riferimento'
  const partNames = new Map<string, string>()
  for (const match of xml.matchAll(/<score-part\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/score-part>/gi)) {
    partNames.set(match[1], textOf(match[2], 'part-name'))
  }
  const parts = [...xml.matchAll(/<part\s+id=["']([^"']+)["'][^>]*>([\s\S]*?)<\/part>/gi)]
  if (!parts.length) throw new Error('MusicXML senza parti musicali.')
  const semantic = parts.filter((part) => /guitar|chitarra|bass|basso/i.test(partNames.get(part[1]) ?? '') || /<technical>[\s\S]*?<string>/i.test(part[2]))
  const candidates = semantic.length ? semantic : parts
  return candidates.map((part, index) => {
    const parsed = parsePart(part[2])
    const partName = partNames.get(part[1]) || `Traccia ${index + 1}`
    return {
      source: { name: `${fileName} · ${partName}`, tab: { title, bpm: parsed.bpm, notes: parsed.notes, sections: parseMusicXmlSections(part[2], parsed.notes) } },
      guitarNamed: /guitar|chitarra|lead|rhythm/i.test(partName),
    }
  }).filter(({ source }) => source.tab.notes.length)
    .sort((left, right) => Number(right.guitarNamed) - Number(left.guitarNamed) || right.source.tab.notes.length - left.source.tab.notes.length)
    .map(({ source }) => source)
}

/** Pick one arrangement/track from a file without counting sibling tracks as independent evidence. */
export function selectBestReferenceSource(audio: TranscribedNote[], sources: ReferenceTabSource[]) {
  if (!sources.length) return null
  if (!audio.length) return [...sources].sort((left, right) => right.tab.notes.length - left.tab.notes.length)[0]
  return [...sources].sort((left, right) => referenceQuality(audio, right.tab) - referenceQuality(audio, left.tab))[0]
}

function referenceQuality(audio: TranscribedNote[], tab: ReferenceTab) {
  const comparison = compareWithReference(audio, tab)
  const fingeringCoverage = tab.notes.filter((note) => note.string !== null && note.fret !== null).length / Math.max(1, tab.notes.length)
  return comparison.agreement * .38 + comparison.coverage * .3 + comparison.timingAgreement * .22 + fingeringCoverage * .07 + Math.min(1, tab.notes.length / Math.max(1, audio.length)) * .03
}

export function compareWithReference(audio: TranscribedNote[], reference: ReferenceTab): ReferenceComparison {
  if (!audio.length || !reference.notes.length) return {
    matches: [], exactMatches: 0, pitchClassMatches: 0, fingeringMatches: 0,
    agreement: 0, coverage: 0, timingAgreement: 0, missingReferenceIndices: reference.notes.map((_, index) => index),
    extraAudioIndices: audio.map((_, index) => index),
  }
  const audioOrder = audio.map((note, index) => ({ note, index })).sort((a, b) => a.note.startTimeSeconds - b.note.startTimeSeconds)
  const referenceOrder = reference.notes.map((note, index) => ({ note, index })).sort((a, b) => a.note.beat - b.note.beat)
  const audioDuration = Math.max(.001, audioOrder.at(-1)!.note.startTimeSeconds - audioOrder[0].note.startTimeSeconds)
  const referenceDuration = Math.max(.001, referenceOrder.at(-1)!.note.beat - referenceOrder[0].note.beat)
  const audioTimes = audioOrder.map(({ note }) => (note.startTimeSeconds - audioOrder[0].note.startTimeSeconds) / audioDuration)
  const referenceTimes = referenceOrder.map(({ note }) => (note.beat - referenceOrder[0].note.beat) / referenceDuration)

  // Monotonic dynamic alignment is deliberately used instead of a greedy
  // nearest-note match.  Repeated notes and chords otherwise make the
  // nearest candidate jump backwards, inflating the apparent agreement.
  const n = audioOrder.length
  const m = referenceOrder.length
  const gapOpenCost = .46
  const gapExtendCost = .16
  const dp = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Number.POSITIVE_INFINITY))
  const op = Array.from({ length: n + 1 }, () => Array<'match' | 'audio-gap' | 'reference-gap' | null>(m + 1).fill(null))
  dp[0][0] = 0
  for (let i = 1; i <= n; i++) { dp[i][0] = gapOpenCost + (i - 1) * gapExtendCost; op[i][0] = 'audio-gap' }
  for (let j = 1; j <= m; j++) { dp[0][j] = gapOpenCost + (j - 1) * gapExtendCost; op[0][j] = 'reference-gap' }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const candidateAudio = audioOrder[i - 1].note
      const candidateReference = referenceOrder[j - 1].note
      const exact = candidateAudio.pitchMidi === candidateReference.pitchMidi
      const pitchClass = modulo(candidateAudio.pitchMidi, 12) === modulo(candidateReference.pitchMidi, 12)
      const timingError = Math.abs(audioTimes[i - 1] - referenceTimes[j - 1])
      const pitchCost = exact ? 0 : pitchClass ? .18 : Number.POSITIVE_INFINITY
      const fingeringCost = exact && candidateAudio.string !== null && candidateAudio.fret !== null
        && candidateReference.string !== null && candidateReference.fret !== null
        && (candidateAudio.string !== candidateReference.string || candidateAudio.fret !== candidateReference.fret) ? .08 : 0
      const matchCost = pitchCost + timingError * 1.35 + fingeringCost
      const candidates = [
        { cost: dp[i - 1][j - 1] + matchCost, action: 'match' as const },
        { cost: dp[i - 1][j] + (op[i - 1][j] === 'audio-gap' ? gapExtendCost : gapOpenCost), action: 'audio-gap' as const },
        { cost: dp[i][j - 1] + (op[i][j - 1] === 'reference-gap' ? gapExtendCost : gapOpenCost), action: 'reference-gap' as const },
      ].filter((candidate) => Number.isFinite(candidate.cost))
      const best = candidates.sort((left, right) => left.cost - right.cost)[0]
      if (best) { dp[i][j] = best.cost; op[i][j] = best.action }
    }
  }
  const matches: ReferenceMatch[] = []
  const missing = new Set(referenceOrder.map(({ index }) => index))
  const extra = new Set(audioOrder.map(({ index }) => index))
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    const action = op[i][j]
    if (action === 'match') {
      const candidateAudio = audioOrder[i - 1].note
      const candidateReference = referenceOrder[j - 1].note
      const exact = candidateAudio.pitchMidi === candidateReference.pitchMidi
      const pitchClass = modulo(candidateAudio.pitchMidi, 12) === modulo(candidateReference.pitchMidi, 12)
      const timingError = Math.abs(audioTimes[i - 1] - referenceTimes[j - 1])
      // Do not turn a very distant pitch-class coincidence into a match. The
      // dynamic program can still represent it as two gaps.
      if ((exact || pitchClass) && timingError <= .35) {
        matches.push({
          audioIndex: audioOrder[i - 1].index,
          referenceIndex: referenceOrder[j - 1].index,
          exactPitch: exact,
          pitchClassMatch: pitchClass,
          stringMatch: candidateAudio.string !== null && candidateReference.string !== null && candidateAudio.string === candidateReference.string,
          fretMatch: candidateAudio.fret !== null && candidateReference.fret !== null && candidateAudio.fret === candidateReference.fret,
          timingError,
        })
        missing.delete(referenceOrder[j - 1].index)
        extra.delete(audioOrder[i - 1].index)
      }
      i -= 1; j -= 1
    } else if (action === 'audio-gap') i -= 1
    else if (action === 'reference-gap') j -= 1
    else break
  }
  matches.reverse()

  const exactMatches = matches.filter((match) => match.exactPitch).length
  const pitchClassMatches = matches.filter((match) => match.pitchClassMatch).length
  const fingeringMatches = matches.filter((match) => match.exactPitch && match.stringMatch && match.fretMatch).length
  const denominator = Math.max(audio.length, reference.notes.length)
  const timingAgreement = matches.length ? matches.reduce((sum, match) => sum + Math.max(0, 1 - match.timingError * 2), 0) / matches.length : 0
  return {
    matches, exactMatches, pitchClassMatches, fingeringMatches,
    agreement: round3((exactMatches + (pitchClassMatches - exactMatches) * .5) / denominator),
    coverage: round3(matches.length / Math.max(1, reference.notes.length)),
    timingAgreement: round3(timingAgreement),
    missingReferenceIndices: [...missing],
    extraAudioIndices: [...extra],
  }
}

export function applyReferenceFingering(audio: TranscribedNote[], reference: ReferenceTab, comparison: ReferenceComparison) {
  const result = audio.map((note) => ({ ...note }))
  comparison.matches.forEach((match) => {
    if (!match.exactPitch) return
    const source = reference.notes[match.referenceIndex]
    if (source.string === null || source.fret === null) return
    result[match.audioIndex] = {
      ...result[match.audioIndex], string: source.string, fret: source.fret,
      confidence: Math.max(result[match.audioIndex].confidence ?? 0, .92),
      reviewReasons: (result[match.audioIndex].reviewReasons ?? []).filter((reason) => reason !== 'unplayable'),
    }
  })
  return result
}

/**
 * Compare the same extraction with several independently sourced tabs.
 * A source is evidence, not truth: only an exact-pitch fingering supported by
 * a majority of the imported references becomes consensus.
 */
export function compareWithReferences(audio: TranscribedNote[], sources: ReferenceTabSource[]): ReferenceSetComparison | null {
  if (!sources.length) return null
  const unique = new Map<string, ReferenceTabSource>()
  sources.forEach((source) => { const key = source.sourceFingerprint || `name:${source.name}`; const previous = unique.get(key); if (!previous || (source.qualityWeight ?? 1) > (previous.qualityWeight ?? 1)) unique.set(key, source) })
  const independentSources = [...unique.values()]
  const comparisons = independentSources.map(({ tab }) => compareWithReference(audio, tab))
  const quality = (comparison: ReferenceComparison) => comparison.agreement * .45 + comparison.coverage * .35 + comparison.timingAgreement * .2
  const sourceWeights = comparisons.map((comparison, index) => Math.max(.05, Math.min(1, quality(comparison) * (independentSources[index].qualityWeight ?? 1))))
  const primaryIndex = comparisons.reduce((best, comparison, index) => quality(comparison) > quality(comparisons[best]) ? index : best, 0)
  const voteMap = new Map<number, Map<string, { string: number; fret: number; sourceIndices: number[]; weight: number }>>()
  comparisons.forEach((comparison, sourceIndex) => {
    comparison.matches.forEach((match) => {
      if (!match.exactPitch) return
      const source = independentSources[sourceIndex].tab.notes[match.referenceIndex]
      if (source.string === null || source.fret === null) return
      const byPosition = voteMap.get(match.audioIndex) ?? new Map()
      const key = `${source.string}:${source.fret}`
      const vote = byPosition.get(key) ?? { string: source.string, fret: source.fret, sourceIndices: [], weight: 0 }
      if (!vote.sourceIndices.includes(sourceIndex)) { vote.sourceIndices.push(sourceIndex); vote.weight += sourceWeights[sourceIndex] }
      byPosition.set(key, vote)
      voteMap.set(match.audioIndex, byPosition)
    })
  })
  const totalWeight = sourceWeights.reduce((sum, weight) => sum + weight, 0)
  const threshold = totalWeight / 2
  const consensusMatches: ReferenceConsensusMatch[] = []
  voteMap.forEach((positions, audioIndex) => {
    const winner = [...positions.values()].sort((left, right) => right.weight - left.weight)[0]
    if (!winner || winner.weight <= threshold) return
    consensusMatches.push({ audioIndex, string: winner.string, fret: winner.fret, votes: winner.sourceIndices.length, sourceIndices: winner.sourceIndices, confidence: round3(winner.weight / Math.max(.01, totalWeight)) })
  })
  consensusMatches.sort((left, right) => left.audioIndex - right.audioIndex)
  const consensusCoverage = round3(consensusMatches.length / Math.max(1, audio.length))
  const consensusAgreement = consensusMatches.length
    ? round3(consensusMatches.reduce((sum, match) => sum + match.confidence, 0) / consensusMatches.length)
    : 0
  return {
    sources: independentSources, comparisons, primaryIndex, primary: comparisons[primaryIndex], consensusMatches,
    consensusCoverage, consensusAgreement,
  }
}

export function applyReferenceConsensus(audio: TranscribedNote[], comparison: ReferenceSetComparison) {
  const result = audio.map((note) => ({ ...note }))
  comparison.consensusMatches.forEach((match) => {
    const note = result[match.audioIndex]
    if (!note) return
    result[match.audioIndex] = {
      ...note,
      string: match.string,
      fret: match.fret,
      confidence: Math.max(note.confidence ?? 0, .92),
      reviewReasons: (note.reviewReasons ?? []).filter((reason) => reason !== 'unplayable'),
    }
  })
  return result
}

function parsePart(part: string) {
  let divisions = 1
  let cursor = 0
  let previousOnset = 0
  let bpm: number | null = null
  const notes: ReferenceTabNote[] = []
  const tokens = part.match(/<(?:attributes|direction|sound|backup|forward|note)\b[\s\S]*?<\/(?:attributes|direction|backup|forward|note)>|<sound\b[^>]*\/?\s*>/gi) ?? []
  tokens.forEach((token) => {
    if (/^<attributes/i.test(token)) divisions = numberOf(token, 'divisions') ?? divisions
    if (/^<(?:direction|sound)/i.test(token)) bpm = tempoOf(token) ?? bpm
    if (/^<backup/i.test(token)) cursor -= (numberOf(token, 'duration') ?? 0) / divisions
    if (/^<forward/i.test(token)) cursor += (numberOf(token, 'duration') ?? 0) / divisions
    if (!/^<note/i.test(token)) return
    const durationBeats = (numberOf(token, 'duration') ?? 0) / divisions
    const chord = /<chord\s*\/>/i.test(token)
    const onset = chord ? previousOnset : cursor
    if (!/<rest\b/i.test(token)) {
      const pitchMidi = midiOf(token)
      if (pitchMidi !== null) notes.push({
        beat: Math.max(0, onset), durationBeats: Math.max(.0625, durationBeats), pitchMidi,
        string: numberOf(token, 'string'), fret: numberOf(token, 'fret'),
      })
    }
    previousOnset = onset
    if (!chord) cursor += durationBeats
  })
  return { bpm, notes }
}

function parseMusicXmlSections(part: string, notes: ReferenceTabNote[]): ReferenceTabSection[] {
  let divisions = 1
  let numerator = 4
  let denominator = 4
  let measureStart = 0
  const markers: Array<Omit<ReferenceTabSection, 'endBeat'>> = []
  const measures = [...part.matchAll(/<measure\b([^>]*)>([\s\S]*?)<\/measure>/gi)]
  for (const measureMatch of measures) {
    const attributes = measureMatch[1]
    const measure = measureMatch[2]
    divisions = numberOf(measure, 'divisions') ?? divisions
    numerator = numberOf(measure, 'beats') ?? numerator
    denominator = numberOf(measure, 'beat-type') ?? denominator
    const directionBlocks = [...measure.matchAll(/<direction\b[^>]*>([\s\S]*?)<\/direction>/gi)]
    for (const [, direction] of directionBlocks) {
      const rehearsal = decodedTextOf(direction, 'rehearsal')
      const words = decodedTextOf(direction, 'words')
      const rawName = rehearsal || (isStructuralLabel(words) ? words : '')
      if (!rawName) continue
      const offset = Math.max(0, (numberOf(direction, 'offset') ?? 0) / Math.max(1, divisions))
      const name = normalizeSectionName(rawName)
      markers.push({ name, kind: classifySectionName(name), startBeat: measureStart + offset, source: rehearsal ? 'rehearsal' : 'marker', confidence: rehearsal ? .98 : .9 })
    }
    if (!directionBlocks.length) {
      const rehearsal = decodedTextOf(measure, 'rehearsal')
      if (rehearsal) {
        const name = normalizeSectionName(rehearsal)
        markers.push({ name, kind: classifySectionName(name), startBeat: measureStart, source: 'rehearsal', confidence: .95 })
      }
    }
    const nominalDuration = numerator * 4 / Math.max(1, denominator)
    const explicitDuration = measureDurationBeats(measure, divisions)
    const isPickup = /\bimplicit=["']yes["']/i.test(attributes)
    measureStart += isPickup && explicitDuration > 0 ? explicitDuration : nominalDuration
  }
  const songEnd = Math.max(measureStart, ...notes.map((note) => note.beat + note.durationBeats), 0)
  const unique = markers
    .sort((left, right) => left.startBeat - right.startBeat || right.confidence - left.confidence)
    .filter((marker, index, values) => index === 0 || marker.startBeat - values[index - 1].startBeat > .01)
  return unique.map((marker, index) => ({ ...marker, endBeat: Math.max(marker.startBeat + .25, unique[index + 1]?.startBeat ?? songEnd) }))
}

function measureDurationBeats(measure: string, divisions: number) {
  let cursor = 0
  let previousOnset = 0
  let furthest = 0
  const tokens = measure.match(/<(?:backup|forward|note)\b[\s\S]*?<\/(?:backup|forward|note)>/gi) ?? []
  for (const token of tokens) {
    const duration = (numberOf(token, 'duration') ?? 0) / Math.max(1, divisions)
    if (/^<backup/i.test(token)) { cursor -= duration; continue }
    if (/^<forward/i.test(token)) { cursor += duration; furthest = Math.max(furthest, cursor); continue }
    const chord = /<chord\s*\/>/i.test(token)
    const onset = chord ? previousOnset : cursor
    previousOnset = onset
    furthest = Math.max(furthest, onset + duration)
    if (!chord) cursor += duration
  }
  return furthest
}

export function classifySectionName(value: string): ReferenceTabSectionKind {
  const name = value.toLocaleLowerCase('it').replace(/[._-]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (/\b(intro|introduction|apertura)\b/.test(name)) return 'intro'
  if (/\b(pre ?chorus|pre ?ritornello|build ?up)\b/.test(name)) return 'pre-chorus'
  if (/\b(chorus|ritornello|refrain|hook)\b/.test(name)) return 'chorus'
  if (/\b(verse|strofa|couplet)\b/.test(name)) return 'verse'
  if (/\b(riff|tema|theme|motif)\b/.test(name)) return 'riff'
  if (/\b(breakdown|mosh)\b/.test(name)) return 'breakdown'
  if (/\b(interlude|interludio|instrumental)\b/.test(name)) return 'interlude'
  if (/\b(bridge|ponte|middle ?8|special)\b/.test(name)) return 'bridge'
  if (/\b(solo|assolo|lead)\b/.test(name)) return 'solo'
  if (/\b(outro|coda|ending|finale|fine)\b/.test(name)) return 'outro'
  return 'custom'
}

function isStructuralLabel(value: string) {
  if (!value) return false
  return classifySectionName(value) !== 'custom' || /^(?:section|sezione|part|parte)\s+[\w\d]+$/i.test(value.trim())
}

function normalizeSectionName(value: string) {
  const cleaned = decodeXml(value).replace(/^\s*[\[(]+|[\])]+\s*$/g, '').replace(/\s+/g, ' ').trim()
  return cleaned.slice(0, 40) || 'Sezione'
}

function decodedTextOf(xml: string, tag: string) {
  return decodeXml(textOf(xml, tag))
}

function decodeXml(value: string) {
  return value.replace(/&(#x?[\da-f]+|amp|lt|gt|quot|apos);/gi, (_, entity: string) => {
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
    if (named[entity.toLowerCase()]) return named[entity.toLowerCase()]
    const numeric = entity.toLowerCase().startsWith('#x') ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10)
    return Number.isFinite(numeric) ? String.fromCodePoint(numeric) : _
  })
}

function midiOf(note: string) {
  const step = textOf(note, 'step').toUpperCase()
  const octave = numberOf(note, 'octave')
  if (!(step in STEP) || octave === null) return null
  return (octave + 1) * 12 + STEP[step] + (numberOf(note, 'alter') ?? 0)
}

function tempoOf(xml: string) {
  const attribute = xml.match(/tempo=["']([\d.]+)["']/i)?.[1]
  return attribute ? Number(attribute) : numberOf(xml, 'per-minute')
}

function textOf(xml: string, tag: string) { return decodeXml(xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i'))?.[1]?.replace(/<[^>]+>/g, '').trim() ?? '') }
function numberOf(xml: string, tag: string) { const value = textOf(xml, tag); return value !== '' && Number.isFinite(Number(value)) ? Number(value) : null }
function modulo(value: number, divisor: number) { return ((value % divisor) + divisor) % divisor }
function round3(value: number) { return Math.round(value * 1_000) / 1_000 }
const STEP: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }
