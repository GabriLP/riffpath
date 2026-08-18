class GuitarGateProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'threshold', defaultValue: .006, minValue: 0, maxValue: .08, automationRate: 'k-rate' },
      { name: 'attack', defaultValue: .003, minValue: .0005, maxValue: .05, automationRate: 'k-rate' },
      { name: 'release', defaultValue: .07, minValue: .01, maxValue: .5, automationRate: 'k-rate' },
    ]
  }

  constructor() {
    super()
    this.envelope = 0
    this.gain = 0
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0]
    const output = outputs[0]
    const threshold = parameters.threshold[0]
    const attack = Math.max(.0005, parameters.attack[0])
    const release = Math.max(.01, parameters.release[0])
    const envelopeAttack = Math.exp(-1 / (sampleRate * .0015))
    const envelopeRelease = Math.exp(-1 / (sampleRate * .045))
    const openRate = 1 - Math.exp(-1 / (sampleRate * attack))
    const closeRate = 1 - Math.exp(-1 / (sampleRate * release))

    for (let channelIndex = 0; channelIndex < output.length; channelIndex += 1) {
      const source = input[channelIndex] || input[0]
      const target = output[channelIndex]
      if (!source) { target.fill(0); continue }
      for (let index = 0; index < target.length; index += 1) {
        const level = Math.abs(source[index])
        this.envelope = level > this.envelope
          ? envelopeAttack * this.envelope + (1 - envelopeAttack) * level
          : envelopeRelease * this.envelope + (1 - envelopeRelease) * level
        const desired = this.envelope >= threshold ? 1 : 0
        this.gain += (desired - this.gain) * (desired > this.gain ? openRate : closeRate)
        target[index] = source[index] * this.gain
      }
    }
    return true
  }
}

registerProcessor('guitar-gate-processor', GuitarGateProcessor)
