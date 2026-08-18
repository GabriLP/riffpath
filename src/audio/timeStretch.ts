export type TimeStretchOptions = { frameSize?: number; overlap?: number; search?: number }

export function timeStretchChannels(input: readonly Float32Array[], speed: number, options: TimeStretchOptions = {}) {
  if (!input.length || !input[0]?.length) return []
  const length = Math.min(...input.map((channel) => channel.length))
  const safeSpeed = Math.max(.5, Math.min(1.1, speed))
  if (Math.abs(safeSpeed - 1) < .001) return input.map((channel) => channel.slice(0, length))
  const frameSize = Math.min(length, Math.max(256, options.frameSize ?? 2048))
  const overlap = Math.min(frameSize >> 1, Math.max(64, options.overlap ?? 384))
  const search = Math.min(frameSize >> 1, Math.max(0, options.search ?? 192))
  const synthesisHop = frameSize - overlap
  const analysisHop = synthesisHop * safeSpeed
  const outputLength = Math.max(frameSize, Math.ceil(length / safeSpeed))
  const output = input.map(() => new Float32Array(outputLength))
  input.forEach((channel, index) => output[index].set(channel.subarray(0, frameSize)))

  let outputPosition = synthesisHop
  let expectedInput = analysisHop
  while (outputPosition + frameSize < outputLength) {
    const maximumInput = Math.max(0, length - frameSize)
    if (expectedInput > maximumInput + search) break
    const candidate = bestCandidate(input[0], output[0], Math.round(expectedInput), outputPosition, overlap, search, maximumInput)
    input.forEach((channel, channelIndex) => overlapFrame(channel, output[channelIndex], candidate, outputPosition, frameSize, overlap))
    expectedInput = candidate + analysisHop
    outputPosition += synthesisHop
  }
  return output.map((channel) => channel.subarray(0, outputLength))
}

export function crossfadeLoopTail(channels: readonly Float32Array[], loopStart: number, fadeSamples: number) {
  if (!channels.length || fadeSamples <= 0) return 0
  const safeStart = Math.max(0, Math.min(channels[0].length - 1, Math.floor(loopStart)))
  const fade = Math.min(Math.floor(fadeSamples), channels[0].length - safeStart, channels[0].length >> 2)
  if (fade <= 1) return 0
  channels.forEach((channel) => {
    const tail = channel.length - fade
    for (let index = 0; index < fade; index += 1) {
      const mix = (index + 1) / fade
      channel[tail + index] = channel[tail + index] * Math.cos(mix * Math.PI / 2) + channel[safeStart + index] * Math.sin(mix * Math.PI / 2)
    }
  })
  return fade
}

function bestCandidate(input: Float32Array, output: Float32Array, expected: number, outputPosition: number, overlap: number, search: number, maximumInput: number) {
  let winner = Math.max(0, Math.min(maximumInput, expected))
  let best = Number.NEGATIVE_INFINITY
  const start = Math.max(0, winner - search)
  const end = Math.min(maximumInput, winner + search)
  for (let candidate = start; candidate <= end; candidate += 4) {
    let correlation = 0
    let inputEnergy = 1e-9
    let outputEnergy = 1e-9
    for (let index = 0; index < overlap; index += 4) {
      const left = output[outputPosition + index]
      const right = input[candidate + index]
      correlation += left * right
      inputEnergy += right * right
      outputEnergy += left * left
    }
    const score = correlation / Math.sqrt(inputEnergy * outputEnergy)
    if (score > best) { best = score; winner = candidate }
  }
  return winner
}

function overlapFrame(input: Float32Array, output: Float32Array, inputPosition: number, outputPosition: number, frameSize: number, overlap: number) {
  for (let index = 0; index < overlap; index += 1) {
    const mix = (index + 1) / (overlap + 1)
    output[outputPosition + index] = output[outputPosition + index] * (1 - mix) + input[inputPosition + index] * mix
  }
  const available = Math.min(frameSize, input.length - inputPosition, output.length - outputPosition)
  output.set(input.subarray(inputPosition + overlap, inputPosition + available), outputPosition + overlap)
}
