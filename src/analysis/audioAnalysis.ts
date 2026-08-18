import type { SongMetadata } from './types'

export const ANALYSIS_SAMPLE_RATE = 22_050

export type DecodedSong = {
  metadata: SongMetadata
  monoSamples: Float32Array
}

export async function decodeSong(file: File): Promise<DecodedSong> {
  const bytes = await file.arrayBuffer()
  const audioContext = new AudioContext()
  try {
    const decoded = await audioContext.decodeAudioData(bytes.slice(0))
    const monoSamples = await resampleToMono(decoded, ANALYSIS_SAMPLE_RATE)
    return {
      monoSamples,
      metadata: {
        name: file.name,
        mimeType: file.type || inferMimeType(file.name),
        sizeBytes: file.size,
        durationSeconds: decoded.duration,
        originalSampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        waveform: createWaveform(monoSamples, 240),
        estimatedBpm: estimateTempo(monoSamples, ANALYSIS_SAMPLE_RATE),
      },
    }
  } finally {
    await audioContext.close()
  }
}

async function resampleToMono(buffer: AudioBuffer, sampleRate: number): Promise<Float32Array> {
  const frameCount = Math.max(1, Math.ceil(buffer.duration * sampleRate))
  const offline = new OfflineAudioContext(1, frameCount, sampleRate)
  const monoBuffer = offline.createBuffer(1, buffer.length, buffer.sampleRate)
  const mono = monoBuffer.getChannelData(0)

  for (let channel = 0; channel < buffer.numberOfChannels; channel += 1) {
    const source = buffer.getChannelData(channel)
    const gain = 1 / buffer.numberOfChannels
    for (let index = 0; index < source.length; index += 1) mono[index] += source[index] * gain
  }

  const sourceNode = offline.createBufferSource()
  sourceNode.buffer = monoBuffer
  sourceNode.connect(offline.destination)
  sourceNode.start()
  const rendered = await offline.startRendering()
  return new Float32Array(rendered.getChannelData(0))
}

export function createWaveform(samples: Float32Array, bins: number): number[] {
  if (samples.length === 0 || bins <= 0) return []
  const blockSize = Math.max(1, Math.floor(samples.length / bins))
  return Array.from({ length: bins }, (_, bin) => {
    const start = bin * blockSize
    const end = Math.min(samples.length, start + blockSize)
    let peak = 0
    for (let index = start; index < end; index += 1) peak = Math.max(peak, Math.abs(samples[index]))
    return Math.min(1, peak)
  })
}

export function estimateTempo(samples: Float32Array, sampleRate: number): number | null {
  if (samples.length < sampleRate * 4) return null

  const hop = 512
  const frame = 1024
  const envelopeLength = Math.floor((samples.length - frame) / hop)
  const onsetEnvelope = new Float32Array(envelopeLength)
  let previousEnergy = 0

  for (let frameIndex = 0; frameIndex < envelopeLength; frameIndex += 1) {
    const start = frameIndex * hop
    let energy = 0
    for (let index = 0; index < frame; index += 1) {
      const sample = samples[start + index]
      energy += sample * sample
    }
    energy = Math.sqrt(energy / frame)
    onsetEnvelope[frameIndex] = Math.max(0, energy - previousEnergy)
    previousEnergy = energy
  }

  const envelopeRate = sampleRate / hop
  let bestBpm = 0
  let bestScore = 0
  for (let bpm = 60; bpm <= 200; bpm += 1) {
    const lag = Math.round((60 * envelopeRate) / bpm)
    let score = 0
    for (let index = lag; index < onsetEnvelope.length; index += 1) {
      score += onsetEnvelope[index] * onsetEnvelope[index - lag]
    }
    if (score > bestScore) {
      bestScore = score
      bestBpm = bpm
    }
  }

  if (bestScore <= 0) return null
  while (bestBpm < 80) bestBpm *= 2
  while (bestBpm > 180) bestBpm = Math.round(bestBpm / 2)
  return bestBpm
}

function inferMimeType(name: string) {
  const extension = name.split('.').pop()?.toLowerCase()
  const types: Record<string, string> = {
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    flac: 'audio/flac',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
  }
  return types[extension ?? ''] ?? 'application/octet-stream'
}
