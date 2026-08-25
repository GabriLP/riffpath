export type ToneModuleType = 'gate' | 'compressor' | 'wah' | 'pitch-shifter' | 'octave' | 'boost' | 'overdrive' | 'distortion' | 'fuzz' | 'eq' | 'amp' | 'cabinet-ir' | 'chorus' | 'flanger' | 'phaser' | 'tremolo' | 'delay' | 'reverb' | 'limiter' | 'vst3'
export type ToneRigMode = 'auto' | 'perform'
export type ToneParameterValue = number | boolean | string
export type ToneRigModule = { id: string; type: ToneModuleType; enabled: boolean; parameters: Record<string, ToneParameterValue>; pluginClassId?: string; fallbackModuleId?: string }
export type ToneAutomation = { moduleId: string; parameter: string; sectionId: string; points: Array<{ beat: number; value: number }>; performControl?: { midiCc: number; minimum: number; maximum: number } }
export type ToneRig = {
  schema: 'riffpath-tone-rig/v1'
  id: string
  name: string
  songId: string | null
  version: 1
  confidence: number
  certainty: 'verified-approximation' | 'estimated'
  renderer: 'common'
  input: { pickup: 'bridge' | 'middle' | 'neck' | 'unknown'; nominalLevelDb: number }
  modules: ToneRigModule[]
  automation: ToneAutomation[]
  output: { gainDb: number; limiterCeilingDb: number }
}
export type ToneCalibration = { pickup: ToneRig['input']['pickup']; measuredInputDb: number; eqTiltDb: number; outputCorrectionDb: number }
export type ToneAnalysisFeatures = { gain: number; brightness: number; bass: number; compression: number; modulation: number; ambience: number; wahLikelihood: number; pitchEffectLikelihood: number }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Number.isFinite(value) ? value : min))

export function createToneRig(input: { songId?: string | null; artist?: string; title?: string; confidence?: number; curated?: boolean; tuning?: string }): ToneRig {
  const identity = `${input.artist || ''} ${input.title || ''}`.toLowerCase()
  const rage = identity.includes('rage against the machine')
  const nirvana = identity.includes('nirvana')
  const sabbath = identity.includes('black sabbath')
  const chili = identity.includes('red hot chili peppers')
  const needsWah = /bulls on parade|guerrilla radio|wah/.test(identity)
  const needsWhammy = /bulls on parade|know your enemy|whammy/.test(identity)
  const gain = rage ? .72 : nirvana ? .68 : sabbath ? .64 : chili ? .34 : .52
  const modules: ToneRigModule[] = [
    module('gate', 'gate', { thresholdDb: rage ? -48 : -58, releaseMs: 90 }),
    module('compressor', 'compressor', { thresholdDb: -24, ratio: chili ? 4.2 : 2.8, attackMs: 5, releaseMs: 85, mix: .82 }),
    module('wah', 'wah', { position: .5, minHz: 360, maxHz: 2100, resonance: 7 }, needsWah),
    module('pitch', 'pitch-shifter', { semitones: 0, mix: needsWhammy ? 1 : 0 }, needsWhammy),
    module('drive', gain > .58 ? 'distortion' : gain > .38 ? 'overdrive' : 'boost', { drive: gain, tone: chili ? .62 : .5, level: .72 }),
    module('eq', 'eq', { lowDb: sabbath ? 2.5 : 0, midHz: rage ? 780 : 1100, midDb: rage ? 2.2 : nirvana ? -1.5 : .4, highDb: chili ? 2 : 0 }),
    module('amp', 'amp', { model: rage ? 'tight-american' : nirvana ? 'grunge-british' : sabbath ? 'vintage-british' : chili ? 'clean-california' : 'modern-british', gain, master: .7, presence: rage ? .64 : .48 }),
    module('cabinet', 'cabinet-ir', { model: rage ? '4x12-modern' : chili ? '2x12-open' : '4x12-vintage', mix: 1 }),
    module('chorus', 'chorus', { rateHz: .65, depth: .22, mix: /come as you are|californication/.test(identity) ? .34 : 0 }, /come as you are|californication/.test(identity)),
    module('delay', 'delay', { timeMs: 310, feedback: .22, mix: .08 }, /solo|scar tissue/.test(identity)),
    module('reverb', 'reverb', { decaySeconds: 1.15, preDelayMs: 12, mix: chili ? .12 : .07 }),
    module('limiter', 'limiter', { ceilingDb: -1, releaseMs: 55 }),
  ]
  const automation: ToneAutomation[] = []
  if (needsWah) automation.push({ moduleId: 'wah', parameter: 'position', sectionId: `${input.songId || 'song'}:lead`, points: [{ beat: 0, value: .2 }, { beat: 1, value: .82 }, { beat: 2, value: .38 }, { beat: 3, value: .9 }, { beat: 4, value: .24 }], performControl: { midiCc: 11, minimum: 0, maximum: 1 } })
  if (needsWhammy) automation.push({ moduleId: 'pitch', parameter: 'semitones', sectionId: `${input.songId || 'song'}:lead`, points: [{ beat: 0, value: 0 }, { beat: 1, value: 12 }, { beat: 2, value: 0 }], performControl: { midiCc: 11, minimum: 0, maximum: 12 } })
  return { schema: 'riffpath-tone-rig/v1', id: `tone:${input.songId || slug(identity) || 'estimated'}`, name: `${input.title || 'Rig stimato'} · Tone Match`, songId: input.songId || null, version: 1, confidence: clamp(input.confidence ?? (input.curated ? .88 : .52), 0, 1), certainty: input.curated ? 'verified-approximation' : 'estimated', renderer: 'common', input: { pickup: rage || nirvana ? 'bridge' : chili ? 'neck' : 'unknown', nominalLevelDb: -18 }, modules, automation, output: { gainDb: -4, limiterCeilingDb: -1 } }
}

export function suggestToneRig(songId: string | null, features: ToneAnalysisFeatures): ToneRig {
  const rig = createToneRig({ songId, confidence: .45 + clamp(features.gain + features.modulation + features.ambience, 0, 3) / 12 })
  const drive = rig.modules.find((item) => item.id === 'drive')!; drive.type = features.gain > .72 ? 'fuzz' : features.gain > .5 ? 'distortion' : features.gain > .25 ? 'overdrive' : 'boost'; drive.parameters.drive = clamp(features.gain, 0, 1)
  const eq = rig.modules.find((item) => item.id === 'eq')!; eq.parameters.lowDb = (clamp(features.bass, 0, 1) - .5) * 6; eq.parameters.highDb = (clamp(features.brightness, 0, 1) - .5) * 6
  const compressor = rig.modules.find((item) => item.id === 'compressor')!; compressor.parameters.ratio = 1.5 + clamp(features.compression, 0, 1) * 5
  toggleAndMix(rig, 'chorus', features.modulation); toggleAndMix(rig, 'reverb', features.ambience); toggleAndMix(rig, 'wah', features.wahLikelihood); toggleAndMix(rig, 'pitch', features.pitchEffectLikelihood)
  return rig
}

export function calibrateToneRig(rig: ToneRig, calibration: ToneCalibration): ToneRig {
  const clone = structuredClone(rig); clone.input.pickup = calibration.pickup
  const inputDelta = clamp(clone.input.nominalLevelDb - calibration.measuredInputDb, -12, 12)
  const firstGain = clone.modules.find((item) => ['boost', 'overdrive', 'distortion', 'fuzz', 'amp'].includes(item.type)); if (firstGain) firstGain.parameters.inputCorrectionDb = inputDelta
  const eq = clone.modules.find((item) => item.type === 'eq'); if (eq) eq.parameters.calibrationTiltDb = clamp(calibration.eqTiltDb, -6, 6)
  clone.output.gainDb = clamp(clone.output.gainDb + calibration.outputCorrectionDb, -24, 6)
  return clone
}

export function validateToneRig(rig: ToneRig) {
  const errors: string[] = []; const ids = new Set<string>(); const vst = rig.modules.filter((item) => item.type === 'vst3')
  if (rig.schema !== 'riffpath-tone-rig/v1' || rig.version !== 1) errors.push('Schema ToneRig non supportato.')
  for (const item of rig.modules) { if (!item.id || ids.has(item.id)) errors.push(`ID modulo duplicato: ${item.id || '(vuoto)'}`); ids.add(item.id); if (item.type === 'vst3' && !item.pluginClassId) errors.push(`VST3 senza class ID: ${item.id}`) }
  if (vst.length > 4) errors.push('La catena live supporta al massimo quattro VST3.')
  for (const automation of rig.automation) if (!ids.has(automation.moduleId)) errors.push(`Automazione verso modulo assente: ${automation.moduleId}`)
  return { valid: !errors.length, errors }
}

export function automationValue(rig: ToneRig, moduleId: string, parameter: string, sectionId: string, beat: number, mode: ToneRigMode, midiValue?: number) {
  const automation = rig.automation.find((item) => item.moduleId === moduleId && item.parameter === parameter && item.sectionId === sectionId)
  if (!automation) return null
  if (mode === 'perform' && automation.performControl && midiValue !== undefined) return automation.performControl.minimum + clamp(midiValue / 127, 0, 1) * (automation.performControl.maximum - automation.performControl.minimum)
  const points = [...automation.points].sort((a, b) => a.beat - b.beat); if (!points.length) return null; if (beat <= points[0].beat) return points[0].value
  for (let index = 1; index < points.length; index += 1) if (beat <= points[index].beat) { const left = points[index - 1]; const right = points[index]; const progress = (beat - left.beat) / Math.max(.0001, right.beat - left.beat); return left.value + (right.value - left.value) * progress }
  return points.at(-1)!.value
}

function module(id: string, type: ToneModuleType, parameters: Record<string, ToneParameterValue>, enabled = true): ToneRigModule { return { id, type, enabled, parameters } }
function toggleAndMix(rig: ToneRig, id: string, amount: number) { const item = rig.modules.find((candidate) => candidate.id === id); if (!item) return; item.enabled = amount >= .35; if ('mix' in item.parameters) item.parameters.mix = clamp(amount * .5, 0, .65) }
function slug(value: string) { return value.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') }
