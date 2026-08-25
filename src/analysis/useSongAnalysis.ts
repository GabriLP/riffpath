import { useCallback, useEffect, useRef, useState } from 'react'
import { ANALYSIS_SAMPLE_RATE, decodeSong } from './audioAnalysis'
import { mapNotesToFretboard } from './fretMapping'
import { refineTranscription } from './transcriptionPostProcess'
import type { SongAnalysisState, TranscribedNote } from './types'
import { saveBackingAudio } from '../audio/backingAudioStore'
import { analyzeToneProfile } from '../domain/tone'
import { buildFingeringPreferences, readTranscriptionCorrections } from '../domain/transcriptionLearning'
import { optimizeTabWithNativeCore } from './nativeTabOptimizer'
import { songCatalog } from '../domain/songCatalog'

const initialState: SongAnalysisState = {
  phase: 'idle',
  progress: 0,
  metadata: null,
  identity: null,
  previewUrl: null,
  notes: [],
  source: 'mix',
  backingSource: 'original',
  toneSuggestion: null,
  demucs: { status: 'checking', message: 'Controllo il motore locale…', progress: 0 },
  error: null,
}

export function useSongAnalysis() {
  const [state, setState] = useState<SongAnalysisState>(initialState)
  const samplesRef = useRef<Float32Array | null>(null)
  const fileRef = useRef<File | null>(null)
  const backingFileRef = useRef<{ file: File; kind: 'original' | 'no-guitar' } | null>(null)
  const previewUrlRef = useRef<string | null>(null)
  const workerRef = useRef<Worker | null>(null)

  const reset = useCallback(() => {
    workerRef.current?.terminate()
    workerRef.current = null
    samplesRef.current = null
    fileRef.current = null
    backingFileRef.current = null
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = null
    setState((previous) => ({ ...initialState, demucs: previous.demucs }))
  }, [])

  const loadFile = useCallback(async (file: File) => {
    workerRef.current?.terminate()
    fileRef.current = file
    backingFileRef.current = { file, kind: 'original' }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = URL.createObjectURL(file)
    setState((previous) => ({ ...initialState, phase: 'decoding', demucs: previous.demucs }))
    try {
      const identityPromise = window.riffPath?.identifySong(file, songCatalog.map((song) => ({ id: song.id, artist: song.artist, title: song.title }))).catch(() => null) ?? Promise.resolve(null)
      const [decoded, identity] = await Promise.all([decodeSong(file), identityPromise])
      const isBuiltInDemo = file.name === 'RiffPath Guitar Demo.wav'
      samplesRef.current = decoded.monoSamples
      setState((previous) => ({
        phase: isBuiltInDemo ? 'separated' : 'ready',
        progress: 0,
        metadata: decoded.metadata,
        identity,
        previewUrl: previewUrlRef.current,
        notes: [],
        source: isBuiltInDemo ? 'guitar' : 'mix',
        backingSource: 'original',
        toneSuggestion: analyzeToneProfile(decoded.monoSamples, ANALYSIS_SAMPLE_RATE),
        demucs: previous.demucs,
        error: null,
      }))
    } catch (error) {
      setState((previous) => ({
        ...initialState,
        demucs: previous.demucs,
        phase: 'error',
        error: error instanceof Error ? error.message : 'File audio non leggibile',
      }))
    }
  }, [])

  const setupDemucs = useCallback(async () => {
    if (!window.riffPath) return
    setState((previous) => ({ ...previous, demucs: { status: 'installing', message: 'Preparo il motore locale…', progress: 0 } }))
    try {
      const result = await window.riffPath.setupDemucs()
      setState((previous) => ({ ...previous, demucs: { status: result.ready ? 'ready' : 'error', message: result.message, progress: result.ready ? 1 : 0 } }))
    } catch (error) {
      setState((previous) => ({ ...previous, demucs: { status: 'error', message: error instanceof Error ? error.message : 'Installazione non riuscita', progress: 0 } }))
    }
  }, [])

  const separateGuitar = useCallback(async () => {
    const file = fileRef.current
    if (!file || !window.riffPath) return
    setState((previous) => ({ ...previous, phase: 'separating', progress: 0, error: null }))
    try {
      const result = await window.riffPath.separateGuitar(file)
      const stemFile = new File([result.bytes], result.name, { type: result.mimeType })
      if (result.backing) {
        backingFileRef.current = {
          file: new File([result.backing.bytes], result.backing.name, { type: result.backing.mimeType }),
          kind: 'no-guitar',
        }
      }
      const decoded = await decodeSong(stemFile)
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = URL.createObjectURL(stemFile)
      samplesRef.current = decoded.monoSamples
      setState((previous) => ({ ...previous, phase: 'separated', progress: 1, source: 'guitar', backingSource: result.backing ? 'no-guitar' : 'original', previewUrl: previewUrlRef.current, notes: [], toneSuggestion: analyzeToneProfile(decoded.monoSamples, ANALYSIS_SAMPLE_RATE) }))
    } catch (error) {
      setState((previous) => ({ ...previous, phase: 'error', error: error instanceof Error ? error.message : 'Separazione non riuscita' }))
    }
  }, [])

  const transcribe = useCallback(async () => {
    const samples = samplesRef.current
    if (!samples) return

    workerRef.current?.terminate()
    setState((previous) => ({ ...previous, phase: 'transcribing', progress: 0, error: null }))

    const finish = async (rawNotes: Omit<TranscribedNote, 'string' | 'fret'>[]) => {
      const preferences = buildFingeringPreferences(readTranscriptionCorrections(localStorage))
      const refined = refineTranscription(rawNotes)
      const notes = await optimizeTabWithNativeCore(refined, preferences) ?? mapNotesToFretboard(refined, preferences)
      setState((previous) => ({ ...previous, phase: 'complete', progress: 1, notes }))
    }

    if (window.riffPath?.transcribeNative) {
      try {
        setState((previous) => ({ ...previous, progress: .08 }))
        const result = await window.riffPath.transcribeNative(samples)
        await finish(result.notes)
        return
      } catch {
        setState((previous) => ({ ...previous, progress: 0 }))
      }
    }

    const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
    workerRef.current = worker

    worker.onmessage = async (event: MessageEvent<{
      type: 'progress' | 'complete' | 'error'
      progress?: number
      notes?: Omit<TranscribedNote, 'string' | 'fret'>[]
      error?: string
    }>) => {
      if (event.data.type === 'progress') {
        setState((previous) => ({ ...previous, progress: event.data.progress ?? 0 }))
      } else if (event.data.type === 'complete') {
        await finish(event.data.notes ?? [])
        worker.terminate()
        workerRef.current = null
      } else {
        setState((previous) => ({
          ...previous,
          phase: 'error',
          error: event.data.error ?? 'Trascrizione non riuscita',
        }))
        worker.terminate()
        workerRef.current = null
      }
    }

    worker.postMessage({
      samples,
      modelUrl: new URL('basic-pitch-model/model.json', document.baseURI).href,
    })
  }, [])

  const persistBackingAudio = useCallback(async (audioId: string) => {
    const backing = backingFileRef.current
    if (!backing) throw new Error('Il file sorgente non è più disponibile: ricaricalo e riprova.')
    await saveBackingAudio(audioId, backing.file)
    return { sourceName: backing.file.name, kind: backing.kind }
  }, [])

  const suggestToneForRange = useCallback((startSeconds: number, endSeconds: number) => {
    const samples = samplesRef.current
    if (!samples) return null
    const start = Math.max(0, Math.floor(startSeconds * ANALYSIS_SAMPLE_RATE))
    const end = Math.min(samples.length, Math.ceil(endSeconds * ANALYSIS_SAMPLE_RATE))
    if (end - start < 512) return null
    return analyzeToneProfile(samples.slice(start, end), ANALYSIS_SAMPLE_RATE)
  }, [])

  useEffect(() => {
    let active = true
    const removeProgress = window.riffPath?.onDemucsProgress((update) => {
      if (!active) return
      setState((previous) => update.stage === 'installing'
        ? { ...previous, demucs: { status: 'installing', message: update.message, progress: update.progress } }
        : { ...previous, progress: update.progress })
    })
    if (!window.riffPath) {
      setState((previous) => ({ ...previous, demucs: { status: 'unavailable', message: 'Disponibile nell’app Windows', progress: 0 } }))
    } else {
      window.riffPath.getDemucsStatus().then((result) => {
        if (active) setState((previous) => ({ ...previous, demucs: { status: result.ready ? 'ready' : 'missing', message: result.message, progress: result.ready ? 1 : 0 } }))
      })
    }
    return () => {
      active = false
      removeProgress?.()
      workerRef.current?.terminate()
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    }
  }, [])

  return { state, loadFile, setupDemucs, separateGuitar, transcribe, persistBackingAudio, suggestToneForRange, reset }
}
