export type SongMetadata = {
  name: string
  mimeType: string
  sizeBytes: number
  durationSeconds: number
  originalSampleRate: number
  channels: number
  waveform: number[]
  estimatedBpm: number | null
}

export type TranscribedNote = {
  startTimeSeconds: number
  durationSeconds: number
  pitchMidi: number
  amplitude: number
  pitchBends: number[]
  string: number | null
  fret: number | null
  confidence?: number
  onsetGroup?: number
  reviewReasons?: TranscriptionReviewReason[]
  technique?: import('../domain/guitarTechnique').GuitarTechnique
}

export type TranscriptionReviewReason = 'weak' | 'short' | 'unstable-bend' | 'low-model-confidence' | 'crowded-onset' | 'unplayable'

export type AnalysisPhase =
  | 'idle'
  | 'decoding'
  | 'ready'
  | 'separating'
  | 'separated'
  | 'transcribing'
  | 'complete'
  | 'error'

export type DemucsRuntimeState = {
  status: 'checking' | 'missing' | 'installing' | 'ready' | 'unavailable' | 'error'
  message: string
  progress: number
}

export type SongAnalysisState = {
  phase: AnalysisPhase
  progress: number
  metadata: SongMetadata | null
  identity: SongIdentity | null
  previewUrl: string | null
  notes: TranscribedNote[]
  source: 'mix' | 'guitar'
  backingSource: 'original' | 'no-guitar'
  toneSuggestion: ToneSuggestion | null
  demucs: DemucsRuntimeState
  error: string | null
}
import type { ToneSuggestion } from '../domain/tone'
