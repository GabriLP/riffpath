import { useCallback, useEffect, useRef, useState } from 'react'
import { audioTimeToPerformanceMs, audioTimeToSchedulingPerformanceMs, performanceMsToBeat } from './audioTimeline'
import { beatFromElapsed, type ClockPhase } from './practiceClock'
import { midiToFrequency } from './pitch'
import { backingPlaybackWindow, countInDelaySeconds } from './backingTimeline'
import { crossfadeLoopTail, timeStretchChannels } from './timeStretch'

export type FrameRateMode = 'native' | '120' | '60'

export type PracticeClockSnapshot = {
  phase: ClockPhase
  beat: number
  countInRemaining: number
  fps: number
  outputLatencyMs: number
  clockDriftMs: number
  backingMode: 'native' | 'pitch-locked'
}

export type BackingPlaybackStatus = 'idle' | 'preparing' | 'scheduled' | 'playing' | 'missing' | 'error'

type LoopRange = { enabled: boolean; start: number; end: number }
type Listener = (snapshot: PracticeClockSnapshot) => void

export function usePracticeClock({
  bpm,
  speed,
  durationBeats,
  loop,
  countInBeats = 4,
  frameRate = 'native',
  metronome = true,
  referenceEnabled = false,
  referenceNotes = [],
  backingTrack,
  backingAudioBytes = null,
  backingEnabled = true,
  backingVolume = .55,
  outputDeviceId = '',
  performanceProfile = 'low-latency',
}: {
  bpm: number
  speed: number
  durationBeats: number
  loop: LoopRange
  countInBeats?: number
  frameRate?: FrameRateMode
  metronome?: boolean
  referenceEnabled?: boolean
  referenceNotes?: { id: string; midi: number; beat: number; duration: number }[]
  backingTrack?: { startTimeSeconds: number; endTimeSeconds: number }
  backingAudioBytes?: ArrayBuffer | null
  backingEnabled?: boolean
  backingVolume?: number
  outputDeviceId?: string
  performanceProfile?: 'low-latency' | 'compatible'
}) {
  const initial: PracticeClockSnapshot = { phase: 'idle', beat: 0, countInRemaining: 0, fps: 0, outputLatencyMs: 0, clockDriftMs: 0, backingMode: speed === 1 ? 'native' : 'pitch-locked' }
  const [snapshot, setSnapshot] = useState(initial)
  const [backingStatus, setBackingStatus] = useState<BackingPlaybackStatus>('idle')
  const [backingError, setBackingError] = useState<string | null>(null)
  const liveRef = useRef(initial)
  const contextRef = useRef<AudioContext | null>(null)
  const contextProfileRef = useRef(performanceProfile)
  const frameRef = useRef<number | null>(null)
  const anchorTimeRef = useRef(0)
  const anchorPerformanceRef = useRef(0)
  const anchorBeatRef = useRef(0)
  const clockBaselineRef = useRef<number | null>(null)
  const listenersRef = useRef(new Set<Listener>())
  const configRef = useRef({ bpm, speed, durationBeats, loop, countInBeats, frameRate, metronome, referenceEnabled, referenceNotes, backingTrack, backingAudioBytes, backingEnabled, backingVolume, outputDeviceId })
  const renderTimeRef = useRef(0)
  const reactTimeRef = useRef(0)
  const fpsRef = useRef({ startedAt: performance.now(), frames: 0, value: 0 })
  const lastClickRef = useRef(Number.NEGATIVE_INFINITY)
  const scheduledReferencesRef = useRef(new Set<string>())
  const backingSourceRef = useRef<AudioBufferSourceNode | null>(null)
  const backingGainRef = useRef<GainNode | null>(null)
  const decodedBackingRef = useRef<{ bytes: ArrayBuffer; buffer: AudioBuffer } | null>(null)
  const stretchedBackingRef = useRef(new Map<string, AudioBuffer>())

  configRef.current = { bpm, speed, durationBeats, loop, countInBeats, frameRate, metronome, referenceEnabled, referenceNotes, backingTrack, backingAudioBytes, backingEnabled, backingVolume, outputDeviceId }

  const stopBacking = useCallback(() => {
    const source = backingSourceRef.current
    backingSourceRef.current = null
    const gain = backingGainRef.current
    backingGainRef.current = null
    if (!source) { gain?.disconnect(); return }
    source.onended = null
    try { source.stop() } catch { /* source may already be stopped */ }
    source.disconnect()
    gain?.disconnect()
  }, [])

  const decodeBacking = useCallback(async (context: AudioContext) => {
    const bytes = configRef.current.backingAudioBytes
    if (!bytes) return null
    if (decodedBackingRef.current?.bytes === bytes) return decodedBackingRef.current.buffer
    const buffer = await context.decodeAudioData(bytes.slice(0))
    decodedBackingRef.current = { bytes, buffer }
    stretchedBackingRef.current.clear()
    return buffer
  }, [])

  const prepareBackingSegment = useCallback((context: AudioContext, buffer: AudioBuffer, beat: number) => {
    const config = configRef.current
    if (!config.backingTrack) return null
    const baseBeat = config.loop.enabled ? Math.min(Math.max(0, beat), config.loop.start) : Math.max(0, beat)
    const window = backingPlaybackWindow(config.backingTrack, baseBeat, config.bpm, buffer.duration)
    if (!window) return null
    const loopEndSeconds = config.loop.enabled
      ? config.backingTrack.startTimeSeconds + config.loop.end * 60 / Math.max(1, config.bpm)
      : config.backingTrack.endTimeSeconds
    const durationSeconds = Math.max(0, Math.min(window.offsetSeconds + window.durationSeconds, loopEndSeconds, buffer.duration) - window.offsetSeconds)
    if (durationSeconds <= 0) return null
    const key = `${window.offsetSeconds.toFixed(4)}:${durationSeconds.toFixed(4)}:${config.speed.toFixed(3)}:${config.loop.enabled ? config.loop.start.toFixed(3) : 'off'}`
    const cached = stretchedBackingRef.current.get(key)
    const secondsPerBeat = 60 / Math.max(1, config.bpm) / config.speed
    const playOffsetSeconds = Math.max(0, beat - baseBeat) * secondsPerBeat
    const rawLoopStartSeconds = Math.max(0, config.loop.start - baseBeat) * secondsPerBeat
    if (cached) return { buffer: cached, playOffsetSeconds, loopStartSeconds: rawLoopStartSeconds + (config.loop.enabled ? Math.min(.01, cached.duration / 8) : 0) }
    const start = Math.floor(window.offsetSeconds * buffer.sampleRate)
    const end = Math.min(buffer.length, Math.ceil((window.offsetSeconds + durationSeconds) * buffer.sampleRate))
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel).slice(start, end))
    const stretched = timeStretchChannels(channels, config.speed)
    const fadeSamples = config.loop.enabled ? crossfadeLoopTail(stretched, Math.round(rawLoopStartSeconds * buffer.sampleRate), Math.round(Math.min(.01, stretched[0].length / buffer.sampleRate / 8) * buffer.sampleRate)) : 0
    const segment = context.createBuffer(stretched.length, stretched[0].length, buffer.sampleRate)
    stretched.forEach((samples, channel) => segment.copyToChannel(samples, channel))
    stretchedBackingRef.current.set(key, segment)
    if (stretchedBackingRef.current.size > 8) stretchedBackingRef.current.delete(stretchedBackingRef.current.keys().next().value!)
    return { buffer: segment, playOffsetSeconds, loopStartSeconds: rawLoopStartSeconds + fadeSamples / buffer.sampleRate }
  }, [])

  const scheduleBacking = useCallback((context: AudioContext, buffer: AudioBuffer | null, beat: number, startAtAudioTime: number) => {
    stopBacking()
    const config = configRef.current
    if (!config.backingTrack || !config.backingEnabled) return false
    if (!buffer) { setBackingStatus('missing'); return false }
    const prepared = prepareBackingSegment(context, buffer, beat)
    if (!prepared) { setBackingStatus('error'); setBackingError('Il tratto audio collegato a questa sezione non è riproducibile.'); return false }
    const segment = prepared.buffer
    const source = context.createBufferSource()
    const gain = context.createGain()
    source.buffer = segment
    const startTime = Math.max(context.currentTime, startAtAudioTime)
    const volume = Math.max(.0001, Math.min(1, config.backingVolume))
    const fade = Math.min(.012, segment.duration / 4)
    gain.gain.setValueAtTime(.0001, startTime)
    gain.gain.exponentialRampToValueAtTime(volume, startTime + fade)
    if (!config.loop.enabled) {
      gain.gain.setValueAtTime(volume, Math.max(startTime + fade, startTime + segment.duration - fade))
      gain.gain.exponentialRampToValueAtTime(.0001, startTime + segment.duration)
    }
    source.connect(gain).connect(context.destination)
    source.onended = () => {
      if (backingSourceRef.current === source) {
        backingSourceRef.current = null
        setBackingStatus('idle')
      }
    }
    backingSourceRef.current = source
    backingGainRef.current = gain
    if (config.loop.enabled) {
      source.loop = true
      source.loopStart = Math.min(segment.duration - .001, prepared.loopStartSeconds)
      source.loopEnd = segment.duration
    }
    source.start(startTime, Math.min(segment.duration - .001, prepared.playOffsetSeconds))
    setBackingStatus(startTime > context.currentTime + .02 ? 'scheduled' : 'playing')
    setBackingError(null)
    return true
  }, [prepareBackingSegment, stopBacking])

  const publish = useCallback((next: PracticeClockSnapshot, timestamp: number) => {
    liveRef.current = next
    const cap = configRef.current.frameRate === 'native' ? 0 : 1000 / Number(configRef.current.frameRate)
    if (!cap || timestamp - renderTimeRef.current >= cap - 1) {
      renderTimeRef.current = timestamp
      listenersRef.current.forEach((listener) => listener(next))
    }
    if (timestamp - reactTimeRef.current >= 33 || next.phase === 'complete') {
      reactTimeRef.current = timestamp
      setSnapshot(next)
    }
  }, [])

  const click = useCallback((accent: boolean, atTime?: number) => {
    const context = contextRef.current
    if (!context || !configRef.current.metronome) return
    const startTime = Math.max(context.currentTime, atTime ?? context.currentTime)
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.frequency.value = accent ? 1_240 : 880
    gain.gain.setValueAtTime(0.0001, startTime)
    gain.gain.exponentialRampToValueAtTime(accent ? 0.14 : 0.08, startTime + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.045)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(startTime)
    oscillator.stop(startTime + 0.05)
  }, [])

  const referenceTone = useCallback((midi: number, beats: number, atTime?: number) => {
    const context = contextRef.current
    if (!context) return
    const startTime = Math.max(context.currentTime, atTime ?? context.currentTime)
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'triangle'
    oscillator.frequency.value = midiToFrequency(midi)
    const duration = Math.min(0.65, Math.max(0.12, beats * 60 / (configRef.current.bpm * configRef.current.speed)))
    gain.gain.setValueAtTime(0.0001, startTime)
    gain.gain.exponentialRampToValueAtTime(0.11, startTime + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(startTime)
    oscillator.stop(startTime + duration + 0.01)
  }, [])

  const animate = useCallback((timestamp: number) => {
    const context = contextRef.current
    const current = liveRef.current
    const config = configRef.current
    if (!context || !['count-in', 'playing'].includes(current.phase)) {
      frameRef.current = null
      return
    }

    const meter = fpsRef.current
    meter.frames += 1
    if (timestamp - meter.startedAt >= 1_000) {
      meter.value = Math.round((meter.frames * 1_000) / (timestamp - meter.startedAt))
      meter.frames = 0
      meter.startedAt = timestamp
    }

    let beat = anchorBeatRef.current + beatFromElapsed(context.currentTime - anchorTimeRef.current, config.bpm, config.speed)
    let phase: ClockPhase = beat < 0 ? 'count-in' : 'playing'
    if (phase === 'playing' && current.phase === 'count-in' && backingSourceRef.current) setBackingStatus('playing')

    if (phase === 'playing' && config.loop.enabled && config.loop.end > config.loop.start && beat >= config.loop.end) {
      const overflow = (beat - config.loop.start) % (config.loop.end - config.loop.start)
      beat = config.loop.start + overflow
      anchorBeatRef.current = beat
      anchorTimeRef.current = context.currentTime
      anchorPerformanceRef.current = audioTimeToSchedulingPerformanceMs(context, context.currentTime)
      clockBaselineRef.current = null
      lastClickRef.current = Math.floor(beat) - 1
      scheduledReferencesRef.current.clear()
      if (!config.backingEnabled || !config.backingTrack || !backingSourceRef.current) scheduleBacking(context, decodedBackingRef.current?.buffer ?? null, beat, context.currentTime)
    } else if (phase === 'playing' && beat >= config.durationBeats) {
      beat = config.durationBeats
      phase = 'complete'
      stopBacking()
    }

    // Schedule audio ahead on the AudioContext clock. requestAnimationFrame is
    // only responsible for the visual state and can jitter by a full frame.
    const secondsPerBeat = 60 / Math.max(1, config.bpm) / Math.max(.01, config.speed)
    const lookAheadSeconds = .1
    const lookAheadBeat = beat + lookAheadSeconds / secondsPerBeat
    const lastDueInteger = Math.floor(lookAheadBeat)
    while (lastClickRef.current < lastDueInteger) {
      const dueBeat = lastClickRef.current + 1
      lastClickRef.current = dueBeat
      if (dueBeat < -config.countInBeats || dueBeat > config.durationBeats) continue
      click(dueBeat % 4 === 0, context.currentTime + Math.max(0, dueBeat - beat) * secondsPerBeat)
    }
    if (config.referenceEnabled && phase === 'playing') {
      config.referenceNotes.forEach((note) => {
        if (scheduledReferencesRef.current.has(note.id) || note.beat < beat - .02 || note.beat > lookAheadBeat) return
        scheduledReferencesRef.current.add(note.id)
        referenceTone(note.midi, note.duration, context.currentTime + Math.max(0, note.beat - beat) * secondsPerBeat)
      })
    }

    const audioContext = context as AudioContext & { outputLatency?: number }
    const rawClockOffsetMs = timestamp - audioTimeToPerformanceMs(context, context.currentTime)
    if (clockBaselineRef.current === null) clockBaselineRef.current = rawClockOffsetMs
    const next = {
      phase,
      beat,
      countInRemaining: phase === 'count-in' ? Math.max(1, Math.ceil(-beat)) : 0,
      fps: meter.value,
      outputLatencyMs: Math.round(((audioContext.baseLatency || 0) + (audioContext.outputLatency || 0)) * 1_000),
      clockDriftMs: Math.round((rawClockOffsetMs - clockBaselineRef.current) * 10) / 10,
      backingMode: config.speed === 1 ? 'native' as const : 'pitch-locked' as const,
    }
    publish(next, timestamp)
    if (phase === 'complete') {
      frameRef.current = null
      return
    }
    frameRef.current = requestAnimationFrame(animate)
  }, [click, publish, referenceTone, scheduleBacking, stopBacking])

  const ensureContext = useCallback(async () => {
    if (contextRef.current && contextProfileRef.current !== performanceProfile) {
      stopBacking()
      await contextRef.current.close()
      contextRef.current = null
    }
    if (!contextRef.current || contextRef.current.state === 'closed') {
      contextRef.current = new AudioContext({ latencyHint: performanceProfile === 'low-latency' ? .005 : 'interactive' })
      contextProfileRef.current = performanceProfile
    }
    const routed = contextRef.current as AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }
    if (outputDeviceId && routed.setSinkId) {
      try { await routed.setSinkId(outputDeviceId) } catch { await routed.setSinkId('') }
    }
    await contextRef.current.resume()
    return contextRef.current
  }, [outputDeviceId, performanceProfile, stopBacking])

  const play = useCallback(async () => {
    setBackingError(null)
    if (configRef.current.backingTrack && configRef.current.backingEnabled) setBackingStatus('preparing')
    let context: AudioContext
    let backingBuffer: AudioBuffer | null = null
    let decodeError: string | null = null
    try {
      context = await ensureContext()
    } catch (error) {
      setBackingStatus('error')
      setBackingError(error instanceof Error ? error.message : 'Il motore audio non è disponibile.')
      return
    }
    try {
      backingBuffer = await decodeBacking(context)
    } catch (error) {
      // A broken/unsupported backing file must not lock the transport.  The
      // visual lesson, metronome and input scoring are still useful and give
      // the user a precise error while they replace the audio file.
      decodeError = error instanceof Error ? error.message : 'Non riesco a decodificare il brano.'
    }
    const current = liveRef.current
    const restart = current.phase === 'idle' || current.phase === 'complete' || current.beat >= configRef.current.durationBeats
    const startBeat = restart ? 0 : Math.max(0, current.beat)
    const shouldCountIn = restart
    anchorBeatRef.current = shouldCountIn ? -configRef.current.countInBeats : startBeat
    anchorTimeRef.current = context.currentTime
    anchorPerformanceRef.current = audioTimeToSchedulingPerformanceMs(context, context.currentTime)
    clockBaselineRef.current = null
    lastClickRef.current = Math.floor(anchorBeatRef.current) - 1
    scheduledReferencesRef.current.clear()
    liveRef.current = { ...current, phase: shouldCountIn ? 'count-in' : 'playing', beat: anchorBeatRef.current, countInRemaining: shouldCountIn ? configRef.current.countInBeats : 0 }
    const backingStartTime = shouldCountIn
      ? context.currentTime + countInDelaySeconds(configRef.current.countInBeats, configRef.current.bpm, configRef.current.speed)
      : context.currentTime
    if (decodeError) {
      setBackingStatus('error')
      setBackingError(decodeError)
    } else {
      scheduleBacking(context, backingBuffer, startBeat, backingStartTime)
    }
    setSnapshot(liveRef.current)
    if (frameRef.current === null) frameRef.current = requestAnimationFrame(animate)
  }, [animate, decodeBacking, ensureContext, scheduleBacking])

  const previewNote = useCallback(async (midi: number) => {
    try {
      await ensureContext()
      referenceTone(midi, .55)
    } catch { /* the visual interaction remains available without audio output */ }
  }, [ensureContext, referenceTone])

  const pause = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    frameRef.current = null
    stopBacking()
    setBackingStatus('idle')
    const next = { ...liveRef.current, phase: 'paused' as const, countInRemaining: 0 }
    liveRef.current = next
    setSnapshot(next)
    listenersRef.current.forEach((listener) => listener(next))
  }, [stopBacking])

  const reset = useCallback(() => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    frameRef.current = null
    stopBacking()
    setBackingStatus('idle')
    const next = { ...liveRef.current, phase: 'idle' as const, beat: 0, countInRemaining: 0 }
    liveRef.current = next
    setSnapshot(next)
    listenersRef.current.forEach((listener) => listener(next))
  }, [stopBacking])

  const toggle = useCallback(() => {
    if (['playing', 'count-in'].includes(liveRef.current.phase)) pause()
    else void play()
  }, [pause, play])

  const seek = useCallback((requestedBeat: number) => {
    const beat = Math.max(0, Math.min(configRef.current.durationBeats, requestedBeat))
    const context = contextRef.current
    const running = liveRef.current.phase === 'playing'
    if (context) {
      anchorBeatRef.current = beat
      anchorTimeRef.current = context.currentTime
      anchorPerformanceRef.current = audioTimeToSchedulingPerformanceMs(context, context.currentTime)
      clockBaselineRef.current = null
      if (running) scheduleBacking(context, decodedBackingRef.current?.buffer ?? null, beat, context.currentTime)
    }
    const next = { ...liveRef.current, beat, phase: running ? 'playing' as const : 'paused' as const, countInRemaining: 0 }
    liveRef.current = next
    setSnapshot(next)
    listenersRef.current.forEach((listener) => listener(next))
  }, [scheduleBacking])

  useEffect(() => {
    const context = contextRef.current
    const gain = backingGainRef.current
    if (context && gain) gain.gain.setTargetAtTime(Math.max(0, Math.min(1, backingVolume)), context.currentTime, .015)
  }, [backingVolume])

  useEffect(() => {
    const routed = contextRef.current as (AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }) | null
    if (routed?.setSinkId) void routed.setSinkId(outputDeviceId).catch(() => routed.setSinkId?.(''))
  }, [outputDeviceId])

  useEffect(() => {
    if (!backingEnabled) {
      stopBacking()
      return
    }
    const context = contextRef.current
    if (context && liveRef.current.phase === 'playing') {
      scheduleBacking(context, decodedBackingRef.current?.buffer ?? null, liveRef.current.beat, context.currentTime)
    }
  }, [backingEnabled, scheduleBacking, stopBacking])

  useEffect(() => {
    const context = contextRef.current
    if (!context || liveRef.current.phase !== 'playing') return
    const beat = liveRef.current.beat
    anchorBeatRef.current = beat
    anchorTimeRef.current = context.currentTime
    anchorPerformanceRef.current = audioTimeToSchedulingPerformanceMs(context, context.currentTime)
    clockBaselineRef.current = null
    scheduleBacking(context, decodedBackingRef.current?.buffer ?? null, beat, context.currentTime)
  }, [loop.enabled, loop.end, loop.start, scheduleBacking, speed])

  const subscribe = useCallback((listener: Listener) => {
    listenersRef.current.add(listener)
    return () => { listenersRef.current.delete(listener) }
  }, [])

  const getBeatAtPerformanceTime = useCallback((performanceTimeMs: number) => {
    const config = configRef.current
    let beat = performanceMsToBeat(
      performanceTimeMs,
      anchorPerformanceRef.current,
      anchorBeatRef.current,
      config.bpm,
      config.speed,
    )
    if (config.loop.enabled && config.loop.end > config.loop.start && beat >= config.loop.end) {
      beat = config.loop.start + ((beat - config.loop.start) % (config.loop.end - config.loop.start))
    }
    return Math.min(config.durationBeats, beat)
  }, [])

  useEffect(() => () => {
    if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
    stopBacking()
    void contextRef.current?.close()
  }, [stopBacking])

  return { snapshot, backingStatus, backingError, getSnapshot: () => liveRef.current, getBeatAtPerformanceTime, play, pause, reset, toggle, seek, subscribe, previewNote }
}
