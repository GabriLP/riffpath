class GuitarInputProcessor extends AudioWorkletProcessor {
  constructor() {
    super()
    this.windowSize = 2048
    this.hopSize = 512
    this.ring = new Float32Array(this.windowSize)
    this.writeIndex = 0
    this.filled = 0
    this.sinceLastPost = 0
  }

  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true

    for (let index = 0; index < channel.length; index += 1) {
      this.ring[this.writeIndex] = channel[index]
      this.writeIndex = (this.writeIndex + 1) % this.windowSize
      this.filled = Math.min(this.windowSize, this.filled + 1)
    }
    this.sinceLastPost += channel.length

    if (this.filled === this.windowSize && this.sinceLastPost >= this.hopSize) {
      const samples = new Float32Array(this.windowSize)
      const tail = this.windowSize - this.writeIndex
      samples.set(this.ring.subarray(this.writeIndex), 0)
      samples.set(this.ring.subarray(0, this.writeIndex), tail)
      this.sinceLastPost %= this.hopSize
      this.port.postMessage({
        samples,
        capturedAtAudioSeconds: (currentFrame + channel.length) / sampleRate,
        sampleRate,
        windowSize: this.windowSize,
        hopSize: this.hopSize,
      }, [samples.buffer])
    }
    return true
  }
}

registerProcessor('guitar-input-processor', GuitarInputProcessor)
