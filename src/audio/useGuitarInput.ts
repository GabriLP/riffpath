import { useCallback, useEffect, useRef, useState } from 'react'
import { audioTimeToSchedulingPerformanceMs } from './audioTimeline'
import { frequencyToMidi, midiToFrequency, midiToNote, type PitchReading } from './pitch'
import { assessInputQuality, type InputQuality, type InputQualitySample } from './inputQuality'
import type { PolyphonicPitch, PolyphonicReading } from './polyphonicPitch'
import { advancePolyphonicStability, createPolyphonicStability } from './polyphonicStability'
import { advanceArticulation, createArticulationTracker, type ArticulationEvent } from '../domain/articulation'
import { estimateMonitoringLatencyMs, type TonePresetId } from '../domain/tone'
import { createToneEngine, type ToneEngine } from './toneEngine'
import { channelParameter, type InputChannelMode } from './inputChannel'
import { createAsioClockSync, mapAsioTelemetryTime, synchronizeAsioReady } from './asioTimeline'
import type { InputTelemetryFrame, InputTelemetryListener } from './inputTelemetry'
import type { ToneRig, ToneRigMode } from '../domain/toneRig'

export type InputStatus = 'idle' | 'requesting' | 'listening' | 'denied' | 'error'
export type InputSourceMode = 'hardware' | 'virtual'
export type AudioPerformanceProfile = 'low-latency' | 'compatible'
export type AudioBackend = 'asio' | 'wasapi'

export type InputDiagnostics = {
  sampleRate: number
  windowSize: number
  hopSize: number
  cadenceMs: number
  inputSampleRate: number | null
  deviceLatencyMs: number | null
  baseLatencyMs: number
  outputLatencyMs: number
  renderQuantumMs: number
  requestedLatencyMs: number | null
  monitoringLatencyMs: number | null
  audioBackend: 'asio' | 'wasapi-shared' | 'web-audio'
  performanceProfile: AudioPerformanceProfile
  activeInputChannel: 1 | 2
  availableInputChannels: number
  channelLevels: [number, number]
  analysisLatencyMs: number
  droppedWindows: number
  signalQuality: InputQuality
}

const emptyDiagnostics: InputDiagnostics = {
  sampleRate: 0,
  windowSize: 0,
  hopSize: 0,
  cadenceMs: 0,
  inputSampleRate: null,
  deviceLatencyMs: null,
  baseLatencyMs: 0,
  outputLatencyMs: 0,
  renderQuantumMs: 0,
  requestedLatencyMs: null,
  monitoringLatencyMs: null,
  audioBackend: 'web-audio',
  performanceProfile: 'low-latency',
  activeInputChannel: 1,
  availableInputChannels: 1,
  channelLevels: [0, 0],
  analysisLatencyMs: 0,
  droppedWindows: 0,
  signalQuality: assessInputQuality([]),
}

export function useGuitarInput() {
  const [status, setStatus] = useState<InputStatus>('idle')
  const [reading, setReading] = useState<PitchReading | null>(null)
  const [tunerReading, setTunerReading] = useState<PitchReading | null>(null)
  const [articulation, setArticulation] = useState<ArticulationEvent | null>(null)
  const [chordReading, setChordReading] = useState<PolyphonicReading | null>(null)
  const [diagnostics, setDiagnostics] = useState<InputDiagnostics>(emptyDiagnostics)
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [outputDevices, setOutputDevices] = useState<MediaDeviceInfo[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [selectedOutputDeviceId, setSelectedOutputDeviceId] = useState(() => localStorage.getItem('riffpath-output-device') ?? '')
  const [monitoringEnabled, setMonitoringEnabledState] = useState(false)
  const [tonePreset, setTonePresetState] = useState<TonePresetId>(() => (localStorage.getItem('riffpath-tone-preset') as TonePresetId) || 'clean')
  const [monitoringVolume, setMonitoringVolumeState] = useState(() => Number(localStorage.getItem('riffpath-monitor-volume') ?? .35))
  const [noiseReduction, setNoiseReductionState] = useState(() => Number(localStorage.getItem('riffpath-noise-reduction') ?? .85))
  const [inputChannelMode, setInputChannelModeState] = useState<InputChannelMode>(() => (localStorage.getItem('riffpath-input-channel') as InputChannelMode) || 'auto')
  const [inputSourceMode, setInputSourceMode] = useState<InputSourceMode>('hardware')
  const [performanceProfile, setPerformanceProfileState] = useState<AudioPerformanceProfile>(() => (localStorage.getItem('riffpath-audio-profile') as AudioPerformanceProfile) || 'low-latency')
  const [audioBackend, setAudioBackendState] = useState<AudioBackend>(() => {
    const nativeDesktop = window.riffPath?.desktop && ['win32', 'linux'].includes(window.riffPath.platform)
    return nativeDesktop ? ((localStorage.getItem('riffpath-audio-backend') as AudioBackend) || 'asio') : 'wasapi'
  })
  const [asioDrivers, setAsioDrivers] = useState<string[]>([])
  const [selectedAsioDriver, setSelectedAsioDriverState] = useState(() => localStorage.getItem('riffpath-asio-driver') || 'Focusrite USB ASIO')
  const [asioError, setAsioError] = useState<string | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const contextRef = useRef<AudioContext | null>(null)
  const workletRef = useRef<AudioWorkletNode | null>(null)
  const toneEngineRef = useRef<ToneEngine | null>(null)
  const toneRigRef = useRef<ToneRig | null>(readStoredToneRig())
  const channelNodeRef = useRef<AudioWorkletNode | null>(null)
  const virtualContextRef = useRef<AudioContext | null>(null)
  const virtualSourceRef = useRef<AudioBufferSourceNode | null>(null)
  const workerRef = useRef<Worker | null>(null)
  const busyRef = useRef(false)
  const droppedRef = useRef(0)
  const requestIdRef = useRef(0)
  const tunerEnabledRef = useRef(false)
  const toneStateRef = useRef({ enabled: false, preset: tonePreset, volume: monitoringVolume, noiseReduction, outputDeviceId: selectedOutputDeviceId })
  const inputChannelRef = useRef<InputChannelMode>(inputChannelMode)
  const performanceProfileRef = useRef<AudioPerformanceProfile>(performanceProfile)
  const audioBackendRef = useRef<AudioBackend>(audioBackend)
  const asioClockSyncRef = useRef(createAsioClockSync())
  const telemetryListenersRef = useRef(new Set<InputTelemetryListener>())

  const publishTelemetry = useCallback((frame: InputTelemetryFrame) => {
    telemetryListenersRef.current.forEach((listener) => {
      try { listener(frame) } catch { /* telemetry must never interrupt audio */ }
    })
  }, [])

  const stop = useCallback(() => {
    toneStateRef.current.enabled = false
    setMonitoringEnabledState(false)
    toneEngineRef.current?.setEnabled(false)
    toneEngineRef.current?.dispose()
    channelNodeRef.current?.disconnect()
    try { virtualSourceRef.current?.stop() } catch { /* already stopped */ }
    virtualSourceRef.current?.disconnect()
    workletRef.current?.disconnect()
    workerRef.current?.terminate()
    streamRef.current?.getTracks().forEach((track) => track.stop())
    void contextRef.current?.close()
    void virtualContextRef.current?.close()
    void window.riffPath?.stopAsio()
    workletRef.current = null
    toneEngineRef.current = null
    channelNodeRef.current = null
    virtualSourceRef.current = null
    virtualContextRef.current = null
    workerRef.current = null
    streamRef.current = null
    contextRef.current = null
    busyRef.current = false
    droppedRef.current = 0
    asioClockSyncRef.current = createAsioClockSync()
    setReading(null)
    setTunerReading(null)
    setArticulation(null)
    setChordReading(null)
    setDiagnostics({ ...emptyDiagnostics, performanceProfile: performanceProfileRef.current })
    setInputSourceMode('hardware')
    setStatus('idle')
  }, [])

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices) return
    const available = await navigator.mediaDevices.enumerateDevices()
    setDevices(available.filter((device) => device.kind === 'audioinput'))
    setOutputDevices(available.filter((device) => device.kind === 'audiooutput'))
  }, [])

  const start = useCallback(async (deviceId?: string, virtual = false) => {
    if (!virtual && !navigator.mediaDevices?.getUserMedia) {
      setStatus('error')
      return
    }

    stop()
    setStatus('requesting')

    try {
      const requestedLatencySeconds = performanceProfileRef.current === 'low-latency' ? .005 : null
      let stream: MediaStream
      if (virtual) {
        const generatorContext = new AudioContext({ latencyHint: requestedLatencySeconds ?? 'interactive', sampleRate: 48_000 })
        const response = await fetch(new URL('demo/riffpath-original-guitar-demo.wav', document.baseURI))
        if (!response.ok) throw new Error('Segnale virtuale non disponibile')
        const buffer = await generatorContext.decodeAudioData(await response.arrayBuffer())
        const generator = generatorContext.createBufferSource()
        const destination = generatorContext.createMediaStreamDestination()
        generator.buffer = buffer
        generator.loop = true
        generator.connect(destination)
        generator.start()
        await generatorContext.resume()
        virtualContextRef.current = generatorContext
        virtualSourceRef.current = generator
        stream = destination.stream
        setInputSourceMode('virtual')
      } else {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            deviceId: deviceId ? { exact: deviceId } : undefined,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: { ideal: 2 },
            sampleRate: 48_000,
            latency: requestedLatencySeconds === null ? undefined : { ideal: requestedLatencySeconds },
          } as MediaTrackConstraints & { latency?: ConstrainDouble },
        })
        setInputSourceMode('hardware')
      }
      const context = new AudioContext({ latencyHint: requestedLatencySeconds ?? 'interactive', sampleRate: 48_000 })
      await Promise.all([
        context.audioWorklet.addModule(new URL('audio-worklets/guitar-input-processor.js', document.baseURI).href),
        context.audioWorklet.addModule(new URL('audio-worklets/guitar-gate-processor.js', document.baseURI).href),
        context.audioWorklet.addModule(new URL('audio-worklets/guitar-channel-processor.js', document.baseURI).href),
      ])
      const routedContext = context as AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }
      if (toneStateRef.current.outputDeviceId && routedContext.setSinkId) {
        try {
          await routedContext.setSinkId(toneStateRef.current.outputDeviceId)
        } catch {
          toneStateRef.current.outputDeviceId = ''
          localStorage.removeItem('riffpath-output-device')
          setSelectedOutputDeviceId('')
        }
      }
      const source = context.createMediaStreamSource(stream)
      const channelNode = new AudioWorkletNode(context, 'guitar-channel-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        channelCount: 2,
        channelCountMode: 'explicit',
        parameterData: { channel: channelParameter(inputChannelRef.current) },
      })
      const worklet = new AudioWorkletNode(context, 'guitar-input-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      })
      const silentOutput = context.createGain()
      silentOutput.gain.value = 0
      source.connect(channelNode)
      channelNode.connect(worklet).connect(silentOutput).connect(context.destination)
      const gate = new AudioWorkletNode(context, 'guitar-gate-processor', {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [1],
        parameterData: { threshold: .004, attack: .004, release: .065 },
      })
      const toneEngine = createToneEngine(context, gate, context.destination)
      channelNode.connect(toneEngine.input)
      toneEngine.setPreset(toneStateRef.current.preset)
      if (toneRigRef.current) toneEngine.setRig(toneRigRef.current)
      toneEngine.setVolume(toneStateRef.current.volume)
      toneEngine.setEnabled(toneStateRef.current.enabled)

      const worker = new Worker(new URL('./pitch.worker.ts', import.meta.url), { type: 'module' })
      worker.postMessage({ type: 'tuner', enabled: tunerEnabledRef.current })
      let previousMidi: number | null = null
      let lastVoicedAt = Number.NEGATIVE_INFINITY
      let lastDiagnosticPublish = 0
      let articulationTracker = createArticulationTracker()
      let qualitySamples: InputQualitySample[] = []
      let polyphonicStability = createPolyphonicStability()
      let smoothedLevel = 0
      let lastEnergyOnsetAt = Number.NEGATIVE_INFINITY

      worker.onmessage = (event: MessageEvent<{
        id: number
        reading: PitchReading | null
        tunerReading?: PitchReading | null
        capturedAtAudioSeconds: number
        capturedAtPerformanceMs: number
        analysisLatencyMs: number
        frameLevel: number
        polyphonic: PolyphonicPitch[] | null
      }>) => {
        busyRef.current = false
        const capturedAt = event.data.capturedAtPerformanceMs
        const detected = event.data.reading
        if (event.data.tunerReading !== undefined) {
          setTunerReading(event.data.tunerReading ? {
            ...event.data.tunerReading,
            detectedAtMs: capturedAt,
            capturedAtPerformanceMs: capturedAt,
            capturedAtAudioSeconds: event.data.capturedAtAudioSeconds,
            analysisLatencyMs: event.data.analysisLatencyMs,
          } : null)
        }
        const energyOnset = event.data.frameLevel >= .018
          && event.data.frameLevel > Math.max(smoothedLevel * 1.65, smoothedLevel + .01)
        if (energyOnset) lastEnergyOnsetAt = capturedAt
        smoothedLevel = smoothedLevel * .82 + event.data.frameLevel * .18
        qualitySamples = [...qualitySamples.slice(-47), {
          level: event.data.frameLevel,
          confidence: detected?.confidence ?? null,
        }]
        const articulationResult = advanceArticulation(articulationTracker, {
          capturedAtPerformanceMs: capturedAt,
          midi: detected && detected.confidence > .72 ? detected.midi : null,
          level: event.data.frameLevel,
        })
        articulationTracker = articulationResult.state
        if (articulationResult.event) setArticulation(articulationResult.event)
        if (event.data.polyphonic !== null) {
          const stability = advancePolyphonicStability(
            polyphonicStability,
            event.data.polyphonic.map((pitch) => pitch.midi),
            capturedAt,
            lastEnergyOnsetAt,
          )
          polyphonicStability = stability.state
          if (stability.publish) {
            setChordReading({
              pitches: event.data.polyphonic,
              capturedAtPerformanceMs: stability.onsetAtPerformanceMs,
              onset: stability.onset,
            })
          } else if (!polyphonicStability.confirmed.length) {
            setChordReading(null)
          }
        }
        publishTelemetry({
          source: 'wasapi',
          capturedAtPerformanceMs: capturedAt,
          capturedAtAudioSeconds: event.data.capturedAtAudioSeconds,
          level: event.data.frameLevel,
          pitchMidi: detected?.midi ?? null,
          frequencyHz: detected?.frequency ?? null,
          cents: detected?.cents ?? null,
          confidence: detected?.confidence ?? null,
          onset: Boolean(detected && (previousMidi !== detected.midi || capturedAt - lastVoicedAt > 120)),
          analysisLatencyMs: event.data.analysisLatencyMs,
          polyphonicMidis: event.data.polyphonic?.map((pitch) => pitch.midi) ?? [],
        })
        if (!detected) {
          if (capturedAt - lastVoicedAt > 120) {
            previousMidi = null
            setReading(null)
          }
        } else {
          const onset = previousMidi !== detected.midi || capturedAt - lastVoicedAt > 120
          previousMidi = detected.midi
          lastVoicedAt = capturedAt
          setReading({
            ...detected,
            onset,
            detectedAtMs: capturedAt,
            capturedAtPerformanceMs: capturedAt,
            capturedAtAudioSeconds: event.data.capturedAtAudioSeconds,
            analysisLatencyMs: event.data.analysisLatencyMs,
          })
        }

        if (performance.now() - lastDiagnosticPublish >= 250) {
          lastDiagnosticPublish = performance.now()
          setDiagnostics((previous) => ({
            ...previous,
            analysisLatencyMs: Math.round(event.data.analysisLatencyMs * 10) / 10,
            droppedWindows: droppedRef.current,
            signalQuality: assessInputQuality(qualitySamples),
          }))
        }
      }

      worklet.port.onmessage = (event: MessageEvent<{
        samples: Float32Array
        capturedAtAudioSeconds: number
        sampleRate: number
        windowSize: number
        hopSize: number
      }>) => {
        if (busyRef.current) {
          droppedRef.current += 1
          return
        }
        busyRef.current = true
        const id = ++requestIdRef.current
        const capturedAtPerformanceMs = audioTimeToSchedulingPerformanceMs(context, event.data.capturedAtAudioSeconds)
        worker.postMessage({ ...event.data, id, capturedAtPerformanceMs }, [event.data.samples.buffer])
      }

      channelNode.port.onmessage = (event: MessageEvent<{ activeChannel: 1 | 2; levels: [number, number]; availableChannels: number }>) => {
        setDiagnostics((previous) => ({
          ...previous,
          activeInputChannel: event.data.activeChannel,
          availableInputChannels: event.data.availableChannels,
          channelLevels: event.data.levels,
        }))
      }

      const settings = stream.getAudioTracks()[0]?.getSettings() as MediaTrackSettings & { latency?: number }
      streamRef.current = stream
      contextRef.current = context
      workletRef.current = worklet
      toneEngineRef.current = toneEngine
      channelNodeRef.current = channelNode
      workerRef.current = worker
      setDiagnostics({
        sampleRate: context.sampleRate,
        windowSize: 2048,
        hopSize: 512,
        cadenceMs: Math.round((512 / context.sampleRate) * 10_000) / 10,
        inputSampleRate: settings?.sampleRate ?? null,
        deviceLatencyMs: settings?.latency ? Math.round(settings.latency * 1_000) : null,
        baseLatencyMs: Math.round((context.baseLatency ?? 0) * 10_000) / 10,
        outputLatencyMs: Math.round((context.outputLatency ?? 0) * 10_000) / 10,
        renderQuantumMs: Math.round((128 / context.sampleRate) * 10_000) / 10,
        requestedLatencyMs: requestedLatencySeconds === null ? null : requestedLatencySeconds * 1_000,
        monitoringLatencyMs: estimateMonitoringLatencyMs({
          deviceLatencyMs: settings?.latency ? settings.latency * 1_000 : null,
          baseLatencySeconds: context.baseLatency ?? 0,
          outputLatencySeconds: context.outputLatency ?? 0,
          sampleRate: context.sampleRate,
        }),
        audioBackend: window.riffPath?.platform === 'win32' ? 'wasapi-shared' : 'web-audio',
        performanceProfile: performanceProfileRef.current,
        activeInputChannel: inputChannelRef.current === '2' ? 2 : 1,
        availableInputChannels: Math.max(1, settings?.channelCount ?? source.channelCount ?? 1),
        channelLevels: [0, 0],
        analysisLatencyMs: 0,
        droppedWindows: 0,
        signalQuality: assessInputQuality([]),
      })
      setStatus('listening')
      await context.resume()
      await refreshDevices()
    } catch (error) {
      const denied = error instanceof DOMException && error.name === 'NotAllowedError'
      setStatus(denied ? 'denied' : 'error')
    }
  }, [publishTelemetry, refreshDevices, stop])

  const startAsio = useCallback(async () => {
    if (!window.riffPath || !asioDrivers.length) { setAsioError('Nessun backend audio nativo disponibile.'); setStatus('error'); return }
    stop()
    setStatus('requesting')
    setAsioError(null)
    try {
      const inputChannel = inputChannelRef.current === '1' ? 1 : 2
      const ready = await window.riffPath.startAsio({ driver: selectedAsioDriver, inputChannel, preset: toneStateRef.current.preset, volume: toneStateRef.current.volume, noiseReduction: toneStateRef.current.noiseReduction })
      asioClockSyncRef.current = synchronizeAsioReady(ready.hostTimeMs, performance.now())
      setInputSourceMode('hardware')
      setDiagnostics({
        ...emptyDiagnostics,
        sampleRate: ready.sampleRate,
        inputSampleRate: ready.sampleRate,
        windowSize: ready.analysisWindowFrames,
        hopSize: Math.round(ready.sampleRate / ready.telemetryHz),
        cadenceMs: Math.round(1_000 / ready.telemetryHz),
        deviceLatencyMs: ready.bufferMs,
        baseLatencyMs: 0,
        outputLatencyMs: ready.playbackLatencyMs,
        renderQuantumMs: ready.bufferMs,
        requestedLatencyMs: null,
        monitoringLatencyMs: Math.round((ready.bufferMs + ready.playbackLatencyMs) * 10) / 10,
        audioBackend: 'asio',
        performanceProfile: 'low-latency',
        activeInputChannel: inputChannel,
        availableInputChannels: ready.inputChannels,
      })
      setStatus('listening')
    } catch (error) {
      setAsioError(error instanceof Error ? error.message : 'Impossibile avviare il backend audio nativo.')
      setStatus('error')
    }
  }, [asioDrivers.length, publishTelemetry, selectedAsioDriver, stop])

  useEffect(() => {
    void refreshDevices()
    void window.riffPath?.getAsioStatus().then((result) => {
      setAsioDrivers(result.drivers)
      setSelectedAsioDriverState((current) => result.drivers.includes(current) ? current : (result.drivers[0] || current))
    })
    let polyphonicStability = createPolyphonicStability()
    let articulationTracker = createArticulationTracker()
    let qualitySamples: InputQualitySample[] = []
    const removeAsio = window.riffPath?.onAsioEvent((event) => {
      if (event.type === 'telemetry') {
        const receivedAt = performance.now()
        const mapped = mapAsioTelemetryTime(asioClockSyncRef.current, event, receivedAt)
        asioClockSyncRef.current = mapped.sync
        const capturedAt = mapped.capturedAtPerformanceMs
        const analyzedAt = event.analyzedAtMs + (mapped.sync.offsetMs ?? 0)
        const onsetAt = event.onsetAtMs + (mapped.sync.offsetMs ?? 0)
        const frequency = event.pitchHz
        const midi = frequency > 0 && event.confidence >= .62 ? frequencyToMidi(frequency) : null
        publishTelemetry({
          source: 'asio',
          capturedAtPerformanceMs: capturedAt,
          level: event.level,
          pitchMidi: midi,
          frequencyHz: frequency > 0 ? frequency : null,
          cents: midi === null ? null : Math.round(1200 * Math.log2(frequency / midiToFrequency(midi))),
          confidence: event.confidence,
          onset: event.onset,
          analysisLatencyMs: event.analysisLatencyMs,
          polyphonicMidis: event.pitches.map((pitch) => pitch.midi),
        })
        if (midi !== null) {
          const next: PitchReading = { frequency, midi, note: midiToNote(midi), cents: Math.round(1200 * Math.log2(frequency / midiToFrequency(midi))), confidence: event.confidence, level: event.level, onset: event.onset, detectedAtMs: receivedAt, capturedAtPerformanceMs: capturedAt, analysisLatencyMs: event.analysisLatencyMs }
          setReading(next)
          if (tunerEnabledRef.current) setTunerReading(next)
        } else {
          setReading(null)
          if (tunerEnabledRef.current) setTunerReading(null)
        }

        const articulationResult = advanceArticulation(articulationTracker, {
          capturedAtPerformanceMs: capturedAt,
          midi: frequency > 0 && event.confidence > .72 ? frequencyToMidi(frequency) : null,
          level: event.level,
        })
        articulationTracker = articulationResult.state
        if (articulationResult.event) setArticulation(articulationResult.event)

        const stability = advancePolyphonicStability(
          polyphonicStability,
          event.pitches.map((pitch) => pitch.midi),
          analyzedAt,
          onsetAt,
        )
        polyphonicStability = stability.state
        if (stability.publish) {
          setChordReading({ pitches: event.pitches, capturedAtPerformanceMs: stability.onsetAtPerformanceMs, onset: stability.onset })
        } else if (!polyphonicStability.confirmed.length) setChordReading(null)

        qualitySamples = [...qualitySamples.slice(-47), { level: event.level, confidence: event.confidence || null }]
        setDiagnostics((previous) => ({
          ...previous,
          channelLevels: previous.activeInputChannel === 2 ? [0, event.level] : [event.level, 0],
          analysisLatencyMs: event.analysisLatencyMs,
          signalQuality: assessInputQuality(qualitySamples),
        }))
      }
      if (event.type === 'error') setAsioError(event.message)
      if (event.type === 'stopped' && audioBackendRef.current === 'asio') setStatus('idle')
    })
    return () => { removeAsio?.(); stop() }
  }, [publishTelemetry, refreshDevices, stop])

  const selectDevice = useCallback((deviceId: string) => {
    setSelectedDeviceId(deviceId)
    if (status === 'listening' && audioBackendRef.current === 'wasapi') void start(deviceId)
  }, [start, status])

  const setTunerEnabled = useCallback((enabled: boolean) => {
    tunerEnabledRef.current = enabled
    workerRef.current?.postMessage({ type: 'tuner', enabled })
    if (!enabled) setTunerReading(null)
  }, [])

  const setMonitoringEnabled = useCallback((enabled: boolean) => {
    toneStateRef.current.enabled = enabled
    setMonitoringEnabledState(enabled)
    toneEngineRef.current?.setEnabled(enabled)
    if (audioBackendRef.current === 'asio') void window.riffPath?.sendAsioCommand({ command: 'monitor', enabled })
  }, [])

  const setTonePreset = useCallback((preset: TonePresetId) => {
    toneStateRef.current.preset = preset
    localStorage.setItem('riffpath-tone-preset', preset)
    setTonePresetState(preset)
    toneEngineRef.current?.setPreset(preset)
    if (audioBackendRef.current === 'asio') void window.riffPath?.sendAsioCommand({ command: 'preset', value: preset })
  }, [])

  const setToneRig = useCallback((rig: ToneRig, mode: ToneRigMode) => {
    toneRigRef.current = rig
    localStorage.setItem('riffpath-tone-rig-v1', JSON.stringify({ rig, mode }))
    toneEngineRef.current?.setRig(rig)
    if (audioBackendRef.current === 'asio') void window.riffPath?.sendAsioCommand({ command: 'tone-rig', rig, mode })
  }, [])

  const setMonitoringVolume = useCallback((volume: number) => {
    const safeVolume = Math.max(0, Math.min(.85, volume))
    toneStateRef.current.volume = safeVolume
    localStorage.setItem('riffpath-monitor-volume', String(safeVolume))
    setMonitoringVolumeState(safeVolume)
    toneEngineRef.current?.setVolume(safeVolume)
    if (audioBackendRef.current === 'asio') void window.riffPath?.sendAsioCommand({ command: 'volume', value: safeVolume })
  }, [])

  const setNoiseReduction = useCallback((value: number) => {
    const safeValue = Math.max(0, Math.min(1, value))
    toneStateRef.current.noiseReduction = safeValue
    localStorage.setItem('riffpath-noise-reduction', String(safeValue))
    setNoiseReductionState(safeValue)
    if (audioBackendRef.current === 'asio') void window.riffPath?.sendAsioCommand({ command: 'noise', value: safeValue })
  }, [])

  const selectOutputDevice = useCallback(async (deviceId: string) => {
    const routedContext = contextRef.current as (AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }) | null
    try {
      if (routedContext?.setSinkId) await routedContext.setSinkId(deviceId)
      toneStateRef.current.outputDeviceId = deviceId
      localStorage.setItem('riffpath-output-device', deviceId)
      setSelectedOutputDeviceId(deviceId)
    } catch {
      toneStateRef.current.outputDeviceId = ''
      localStorage.removeItem('riffpath-output-device')
      setSelectedOutputDeviceId('')
    }
  }, [])

  const setInputChannelMode = useCallback((mode: InputChannelMode) => {
    inputChannelRef.current = mode
    localStorage.setItem('riffpath-input-channel', mode)
    setInputChannelModeState(mode)
    channelNodeRef.current?.parameters.get('channel')?.setValueAtTime(channelParameter(mode), contextRef.current?.currentTime ?? 0)
    if (status === 'listening' && audioBackendRef.current === 'asio') void startAsio()
  }, [startAsio, status])

  const setPerformanceProfile = useCallback((profile: AudioPerformanceProfile) => {
    performanceProfileRef.current = profile
    localStorage.setItem('riffpath-audio-profile', profile)
    setPerformanceProfileState(profile)
    if (status === 'listening') void start(selectedDeviceId, inputSourceMode === 'virtual')
  }, [inputSourceMode, selectedDeviceId, start, status])

  const setAudioBackend = useCallback((backend: AudioBackend) => {
    stop()
    audioBackendRef.current = backend
    localStorage.setItem('riffpath-audio-backend', backend)
    setAudioBackendState(backend)
    setAsioError(null)
  }, [stop])

  const setSelectedAsioDriver = useCallback((driver: string) => {
    if (!asioDrivers.includes(driver)) return
    if (status === 'listening' && audioBackendRef.current === 'asio') stop()
    localStorage.setItem('riffpath-asio-driver', driver)
    setSelectedAsioDriverState(driver)
  }, [asioDrivers, status, stop])

  const showAsioControlPanel = useCallback(() => window.riffPath?.sendAsioCommand({ command: 'control-panel' }), [])

  const subscribeTelemetry = useCallback((listener: InputTelemetryListener) => {
    telemetryListenersRef.current.add(listener)
    return () => { telemetryListenersRef.current.delete(listener) }
  }, [])

  const testOutput = useCallback(async () => {
    const ownsContext = !contextRef.current || contextRef.current.state === 'closed'
    const context = ownsContext ? new AudioContext({ latencyHint: performanceProfileRef.current === 'low-latency' ? .005 : 'interactive' }) : contextRef.current!
    const routed = context as AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }
    if (toneStateRef.current.outputDeviceId && routed.setSinkId) await routed.setSinkId(toneStateRef.current.outputDeviceId)
    await context.resume()
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = 440
    gain.gain.setValueAtTime(.0001, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(.08, context.currentTime + .02)
    gain.gain.exponentialRampToValueAtTime(.0001, context.currentTime + .42)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start()
    oscillator.stop(context.currentTime + .45)
    if (ownsContext) oscillator.onended = () => void context.close()
  }, [])

  return {
    status,
    reading,
    tunerReading,
    articulation,
    chordReading,
    diagnostics,
    devices,
    outputDevices,
    selectedDeviceId,
    selectedOutputDeviceId,
    monitoringEnabled,
    tonePreset,
    monitoringVolume,
    noiseReduction,
    inputChannelMode,
    inputSourceMode,
    audioBackend,
    asioDrivers,
    selectedAsioDriver,
    asioError,
    performanceProfile,
    selectDevice,
    start: () => audioBackend === 'asio' ? startAsio() : start(selectedDeviceId),
    startVirtual: () => { audioBackendRef.current = 'wasapi'; setAudioBackendState('wasapi'); void start(undefined, true) },
    stop,
    setTunerEnabled,
    setMonitoringEnabled,
    setTonePreset,
    setToneRig,
    setMonitoringVolume,
    setNoiseReduction,
    selectOutputDevice,
    setInputChannelMode,
    setPerformanceProfile,
    setAudioBackend,
    setSelectedAsioDriver,
    subscribeTelemetry,
    showAsioControlPanel,
    testOutput,
  }
}

function readStoredToneRig(): ToneRig | null {
  try { const value = JSON.parse(localStorage.getItem('riffpath-tone-rig-v1') || 'null'); return value?.rig?.schema === 'riffpath-tone-rig/v1' ? value.rig : null } catch { return null }
}
