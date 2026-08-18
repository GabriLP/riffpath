import { makeDriveCurve, tonePresets, type TonePresetId } from '../domain/tone'

export type ToneEngine = {
  input: AudioNode
  setEnabled: (enabled: boolean) => void
  setPreset: (preset: TonePresetId) => void
  setVolume: (volume: number) => void
  dispose: () => void
}

export function createToneEngine(context: AudioContext, gate: AudioWorkletNode, destination: AudioNode): ToneEngine {
  const input = context.createGain()
  const preamp = context.createGain()
  const compressor = context.createDynamicsCompressor()
  const drive = context.createWaveShaper()
  const lowCut = context.createBiquadFilter()
  const bass = context.createBiquadFilter()
  const mid = context.createBiquadFilter()
  const treble = context.createBiquadFilter()
  const presence = context.createBiquadFilter()
  const highCut = context.createBiquadFilter()
  const cabinet = context.createConvolver()
  const cabinetDry = context.createGain()
  const cabinetWet = context.createGain()
  const cabinetBus = context.createGain()
  const direct = context.createGain()
  const delay = context.createDelay(1)
  const delayWet = context.createGain()
  const delayFeedback = context.createGain()
  const room = context.createConvolver()
  const roomWet = context.createGain()
  const master = context.createGain()
  const limiter = context.createDynamicsCompressor()
  const output = context.createGain()

  compressor.threshold.value = -24
  compressor.knee.value = 16
  compressor.ratio.value = 3
  compressor.attack.value = .004
  compressor.release.value = .09
  drive.oversample = '4x'
  lowCut.type = 'highpass'
  bass.type = 'lowshelf'; bass.frequency.value = 145
  mid.type = 'peaking'; mid.Q.value = .8
  treble.type = 'highshelf'; treble.frequency.value = 3_200
  presence.type = 'peaking'; presence.frequency.value = 4_200; presence.Q.value = .72
  highCut.type = 'lowpass'; highCut.Q.value = .72
  cabinet.buffer = createCabinetImpulse(context)
  room.buffer = createRoomImpulse(context)
  limiter.threshold.value = -5
  limiter.knee.value = 4
  limiter.ratio.value = 14
  limiter.attack.value = .001
  limiter.release.value = .055
  master.gain.value = 0
  output.gain.value = .35

  input.connect(gate).connect(lowCut).connect(compressor).connect(preamp).connect(drive)
  drive.connect(bass).connect(mid).connect(treble).connect(presence).connect(highCut)
  highCut.connect(cabinetDry).connect(cabinetBus)
  highCut.connect(cabinet).connect(cabinetWet).connect(cabinetBus)
  cabinetBus.connect(direct).connect(master)
  cabinetBus.connect(delay).connect(delayWet).connect(master)
  delay.connect(delayFeedback).connect(delay)
  cabinetBus.connect(room).connect(roomWet).connect(master)
  master.connect(limiter).connect(output).connect(destination)

  const nodes: AudioNode[] = [input, gate, lowCut, compressor, preamp, drive, bass, mid, treble, presence, highCut, cabinetDry, cabinet, cabinetWet, cabinetBus, direct, delay, delayWet, delayFeedback, room, roomWet, master, limiter, output]

  const setPreset = (presetId: TonePresetId) => {
    const preset = tonePresets[presetId]
    const now = context.currentTime
    gate.parameters.get('threshold')?.setTargetAtTime(preset.gateThreshold, now, .02)
    preamp.gain.setTargetAtTime(preset.inputGain, now, .018)
    drive.curve = makeDriveCurve(preset.drive)
    lowCut.frequency.setTargetAtTime(preset.lowCutHz, now, .025)
    bass.gain.setTargetAtTime(preset.bassDb, now, .025)
    mid.frequency.setTargetAtTime(preset.midFrequency, now, .025)
    mid.gain.setTargetAtTime(preset.midDb, now, .025)
    treble.gain.setTargetAtTime(preset.trebleDb, now, .025)
    presence.gain.setTargetAtTime(preset.presenceDb, now, .025)
    highCut.frequency.setTargetAtTime(preset.highCutHz, now, .025)
    cabinetDry.gain.setTargetAtTime(1 - preset.cabinetMix, now, .025)
    cabinetWet.gain.setTargetAtTime(preset.cabinetMix, now, .025)
    direct.gain.setTargetAtTime(preset.outputGain, now, .025)
    delay.delayTime.setTargetAtTime(preset.delaySeconds, now, .025)
    delayWet.gain.setTargetAtTime(preset.delayMix * preset.outputGain, now, .025)
    delayFeedback.gain.setTargetAtTime(preset.feedback, now, .025)
    roomWet.gain.setTargetAtTime(preset.roomMix * preset.outputGain, now, .025)
  }

  setPreset('clean')
  return {
    input,
    setEnabled(enabled) { master.gain.setTargetAtTime(enabled ? 1 : 0, context.currentTime, enabled ? .012 : .006) },
    setPreset,
    setVolume(volume) { output.gain.setTargetAtTime(Math.max(0, Math.min(.85, volume)), context.currentTime, .018) },
    dispose() { nodes.forEach((node) => { try { node.disconnect() } catch { /* already disconnected */ } }) },
  }
}

function createCabinetImpulse(context: AudioContext) {
  const length = Math.max(256, Math.round(context.sampleRate * .045))
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let index = 0; index < length; index += 1) {
    const time = index / context.sampleRate
    const body = Math.sin(2 * Math.PI * 115 * time) * .32 + Math.sin(2 * Math.PI * 720 * time) * .18 + Math.sin(2 * Math.PI * 2_600 * time) * .065
    const pseudoNoise = (((index * 1103515245 + 12345) >>> 8) % 65536) / 32768 - 1
    data[index] = (body + pseudoNoise * .06) * Math.exp(-time * 82)
  }
  data[0] += .72
  return buffer
}

function createRoomImpulse(context: AudioContext) {
  const length = Math.max(512, Math.round(context.sampleRate * .38))
  const buffer = context.createBuffer(1, length, context.sampleRate)
  const data = buffer.getChannelData(0)
  for (let index = 0; index < length; index += 1) {
    const time = index / context.sampleRate
    const pseudoNoise = (((index * 1664525 + 1013904223) >>> 9) % 65536) / 32768 - 1
    data[index] = pseudoNoise * Math.exp(-time * 10.5) * .32
  }
  data[0] = .55
  return buffer
}
