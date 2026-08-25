import { describe, expect, it } from 'vitest'
import { automationValue, calibrateToneRig, createToneRig, validateToneRig } from './toneRig'

describe('ToneRig v1', () => {
  it('creates a RATM chain with wah/whammy automation and common renderer', () => {
    const rig = createToneRig({ songId: 'ratm-bulls', artist: 'Rage Against the Machine', title: 'Bulls on Parade', curated: true })
    expect(rig.modules.map((module) => module.type)).toEqual(expect.arrayContaining(['gate', 'compressor', 'wah', 'pitch-shifter', 'distortion', 'eq', 'amp', 'cabinet-ir', 'reverb', 'limiter']))
    expect(rig.certainty).toBe('verified-approximation')
    expect(validateToneRig(rig)).toEqual({ valid: true, errors: [] })
    expect(automationValue(rig, 'wah', 'position', 'ratm-bulls:lead', 1, 'auto')).toBeCloseTo(.82)
    expect(automationValue(rig, 'wah', 'position', 'ratm-bulls:lead', 0, 'perform', 127)).toBe(1)
  })

  it('applies personal calibration without changing the rig character', () => {
    const rig = createToneRig({ artist: 'Nirvana', title: 'Come as You Are' }); const calibrated = calibrateToneRig(rig, { pickup: 'neck', measuredInputDb: -28, eqTiltDb: 2, outputCorrectionDb: -1 })
    expect(calibrated.input.pickup).toBe('neck')
    expect(calibrated.modules.map((module) => module.type)).toEqual(rig.modules.map((module) => module.type))
    expect(calibrated.output.gainDb).toBe(rig.output.gainDb - 1)
  })
})
