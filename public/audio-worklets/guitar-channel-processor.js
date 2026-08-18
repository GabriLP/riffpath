class GuitarChannelProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'channel', defaultValue: 0, minValue: 0, maxValue: 2, automationRate: 'k-rate' }]
  }

  constructor() {
    super()
    this.activeChannel = 0
    this.levels = [0, 0]
    this.framesSincePost = 0
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0]
    const output = outputs[0]?.[0]
    if (!output) return true
    const first = input?.[0]
    const second = input?.[1]
    if (!first) { output.fill(0); return true }

    const blockLevels = [rms(first), second ? rms(second) : 0]
    this.levels[0] = this.levels[0] * .82 + blockLevels[0] * .18
    this.levels[1] = this.levels[1] * .82 + blockLevels[1] * .18
    const preference = Math.round(parameters.channel[0] || 0)
    if (preference === 1 || !second) this.activeChannel = 0
    else if (preference === 2) this.activeChannel = 1
    else {
      const other = this.activeChannel === 0 ? 1 : 0
      const currentLevel = this.levels[this.activeChannel]
      const otherLevel = this.levels[other]
      if (otherLevel > .0015 && otherLevel > currentLevel * 1.35) this.activeChannel = other
    }

    output.set(this.activeChannel === 1 && second ? second : first)
    this.framesSincePost += output.length
    if (this.framesSincePost >= 4096) {
      this.framesSincePost %= 4096
      this.port.postMessage({ activeChannel: this.activeChannel + 1, levels: this.levels, availableChannels: second ? 2 : 1 })
    }
    return true
  }
}

function rms(samples) {
  let energy = 0
  for (let index = 0; index < samples.length; index += 1) energy += samples[index] * samples[index]
  return Math.sqrt(energy / Math.max(1, samples.length))
}

registerProcessor('guitar-channel-processor', GuitarChannelProcessor)
