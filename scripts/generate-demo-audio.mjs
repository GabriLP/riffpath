import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const outputPath = resolve(root, 'public', 'demo', 'riffpath-original-guitar-demo.wav')
const sampleRate = 44_100
const bpm = 120
const beats = 32
const secondsPerBeat = 60 / bpm
const durationSeconds = beats * secondsPerBeat
const frameCount = Math.round(durationSeconds * sampleRate)
const left = new Float32Array(frameCount)
const right = new Float32Array(frameCount)
const riff = [40, 40, 43, 45, 40, 47, 45, 43, 40, 40, 43, 45, 48, 47, 45, 43]

function midiFrequency(midi) {
  return 440 * 2 ** ((midi - 69) / 12)
}

function addGuitar(midi, startSeconds, lengthSeconds, gain = 0.34) {
  const frequency = midiFrequency(midi)
  const start = Math.round(startSeconds * sampleRate)
  const length = Math.round(lengthSeconds * sampleRate)
  for (let index = 0; index < length && start + index < frameCount; index += 1) {
    const time = index / sampleRate
    const attack = Math.min(1, time / 0.008)
    const decay = Math.exp(-time * 1.75)
    const release = Math.min(1, Math.max(0, (lengthSeconds - time) / 0.035))
    const wave = Math.sin(2 * Math.PI * frequency * time)
      + 0.12 * Math.sin(4 * Math.PI * frequency * time + 0.2)
      + 0.045 * Math.sin(6 * Math.PI * frequency * time + 0.35)
    const sample = wave * attack * decay * release * gain
    left[start + index] += sample * 0.94
    right[start + index] += sample * 0.78
  }
}

for (let beat = 0; beat < beats; beat += 1) {
  const midi = riff[beat % riff.length]
  const start = beat * secondsPerBeat
  addGuitar(midi, start, secondsPerBeat * 0.88)
}

const wav = Buffer.alloc(44 + frameCount * 4)
wav.write('RIFF', 0)
wav.writeUInt32LE(36 + frameCount * 4, 4)
wav.write('WAVE', 8)
wav.write('fmt ', 12)
wav.writeUInt32LE(16, 16)
wav.writeUInt16LE(1, 20)
wav.writeUInt16LE(2, 22)
wav.writeUInt32LE(sampleRate, 24)
wav.writeUInt32LE(sampleRate * 4, 28)
wav.writeUInt16LE(4, 32)
wav.writeUInt16LE(16, 34)
wav.write('data', 36)
wav.writeUInt32LE(frameCount * 4, 40)

for (let index = 0; index < frameCount; index += 1) {
  const peak = Math.max(Math.abs(left[index]), Math.abs(right[index]), 1)
  wav.writeInt16LE(Math.round((left[index] / peak) * 30_000), 44 + index * 4)
  wav.writeInt16LE(Math.round((right[index] / peak) * 30_000), 46 + index * 4)
}

await mkdir(dirname(outputPath), { recursive: true })
await writeFile(outputPath, wav)
console.log(`Demo audio generated: ${outputPath}`)
