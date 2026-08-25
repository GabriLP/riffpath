/// <reference types="vite/client" />

interface Window {
  riffPath?: {
    platform: string
    desktop: boolean
    getDemucsStatus: () => Promise<{ ready: boolean; message: string }>
    setupDemucs: () => Promise<{ ready: boolean; message: string }>
    separateGuitar: (file: File) => Promise<{ name: string; mimeType: string; bytes: ArrayBuffer; backing: { name: string; mimeType: string; bytes: ArrayBuffer } | null }>
    onDemucsProgress: (callback: (update: { stage: string; progress: number; message: string }) => void) => () => void
    searchMusicBrainz: (query: string) => Promise<Array<{
      id: string
      title: string
      artist: string
      firstReleaseDate: string | null
      score: number
      identityConfidence: number
      disambiguation: string | null
      alternateVersion: boolean
      albumVariant: boolean
      albumLikely: boolean
      releaseType: string | null
      releaseTitle: string | null
      matchReason: string
    }>>
    findMusicXml: (input: { query: string; root?: string }) => Promise<{ cancelled: boolean; root: string | null; files: Array<{ name: string; xml: string }> }>
    searchOnlineTabs: (query: string) => Promise<OnlineTabCandidate[]>
    searchArchiveTabs: (query: string) => Promise<ArchiveTabCandidate[]>
    downloadArchiveTab: (input: { identifier: string; fileName: string }) => Promise<{ name: string; mimeType: string; bytes: ArrayBuffer; provenance: { provider: string; sourceUrl: string; licenseUrl: string | null; rightsText: string | null; creator: string } }>
    transcribeNative: (samples: Float32Array) => Promise<{ engine: string; provider: 'directml' | 'cpu'; notes: Array<{ startTimeSeconds: number; durationSeconds: number; pitchMidi: number; amplitude: number; confidence: number; pitchBends: number[] }> }>
    optimizeTab: (input: NativeTabOptimizationRequest) => Promise<NativeTabOptimizationResponse>
    searchOpenAudio: (query: string) => Promise<Array<{ id: string; title: string; creator: string; license: string; licenseVersion: string | null; sourceUrl: string; durationMs: number | null; provider: string }>>
    downloadOpenAudio: (id: string) => Promise<{ name: string; mimeType: string; bytes: ArrayBuffer; attribution: { creator: string; license: string; sourceUrl: string } }>
    identifySong: (file: File, catalogCandidates?: SongIdentityCatalogCandidate[]) => Promise<SongIdentity>
    identifyStoredSong: (assetId: string, catalogCandidates?: SongIdentityCatalogCandidate[]) => Promise<SongIdentity>
    searchArchive: (identityOrQuery: SongIdentity | string) => Promise<ArchiveAudioCandidate[]>
    downloadArchiveAudio: (input: { identifier: string; fileName: string; acknowledgeUnknownRights: boolean; expectedIdentity?: Partial<SongIdentity> & { catalogId?: string } }) => Promise<{ jobId: string }>
    cancelArchiveDownload: (jobId: string) => Promise<boolean>
    onArchiveDownloadProgress: (callback: (update: ArchiveDownloadUpdate) => void) => () => void
    scanVst3: () => Promise<VstPluginDescriptor[]>
    cancelVst3Scan: (id: string) => Promise<boolean>
    onVst3ScanProgress: (callback: (update: Vst3ScanUpdate) => void) => () => void
    importLegacyProfile: (snapshot: Record<string, string>) => Promise<{ imported: number }>
    exportBackupV2: () => Promise<{ cancelled: boolean; jobId?: string }>
    cancelBackupV2: (jobId: string) => Promise<boolean>
    inspectBackupV2: () => Promise<{ cancelled: boolean; legacyV1?: boolean; manifest?: { format: 'riffpath-backup'; version: 2; createdAt: string; totalAssetBytes: number; entries: Array<{ relativePath: string; sizeBytes: number; sha256: string; offset: number }> } }>
    restoreBackupV2: () => Promise<{ cancelled: boolean; restartRequired?: boolean; manifest?: { version: 2; createdAt: string; totalAssetBytes: number } }>
    onBackupV2Progress: (callback: (update: BackupV2Update) => void) => () => void
    openSourceUrl: (url: string) => Promise<void>
    storeSongFiles: (files: File[], associations: Array<{ catalogId?: string; artist?: string; title?: string }>) => Promise<StoredSongFile[]>
    listStoredSongs: () => Promise<StoredSongFile[]>
    loadStoredSong: (id: string) => Promise<StoredSongFile & { bytes: ArrayBuffer }>
    getAsioStatus: () => Promise<{ available: boolean; provider: 'asio' | 'pipewire'; drivers: string[]; running: boolean; status: AsioReadyEvent | null }>
    startAsio: (options: { driver: string; inputChannel: 1 | 2; preset: string; volume: number; noiseReduction: number }) => Promise<AsioReadyEvent>
    runAsioLoopback: (options: { driver: string; inputChannel: 1 | 2; pulses?: number }) => Promise<AsioLoopbackResult>
    sendAsioCommand: (command: { command: 'preset'; value: string } | { command: 'volume'; value: number } | { command: 'noise'; value: number } | { command: 'monitor'; enabled: boolean } | { command: 'control-panel' } | { command: 'tone-rig'; rig: import('./domain/toneRig').ToneRig; mode: import('./domain/toneRig').ToneRigMode }) => Promise<boolean>
    stopAsio: () => Promise<boolean>
    onAsioEvent: (callback: (update: AsioEvent) => void) => () => void
  }
}

type AsioReadyEvent = { type: 'ready'; driver: string; sampleRate: number; bufferFrames: number; bufferMs: number; analysisWindowFrames: number; polyphonicWindowFrames: number; telemetryHz: number; playbackLatencyMs: number; inputChannels: number; outputChannels: number; inputName: string; outputs: string[]; enabled: boolean; preset: string; volume: number; noiseReduction: number; hostTimeMs: number }
type AsioTelemetryEvent = { type: 'telemetry'; sequence: number; capturedAtMs: number; analyzedAtMs: number; onsetAtMs: number; sentAtMs: number; level: number; pitchHz: number; confidence: number; onset: boolean; pitches: Array<{ midi: number; note: string; frequency: number; strength: number }>; analysisLatencyMs: number }
type AsioEvent = AsioReadyEvent | AsioTelemetryEvent | { type: 'error'; message: string } | { type: 'stopped'; code: number | null } | { type: 'reset-request' }
type AsioLoopbackResult = { type: 'loopback-result'; passed: boolean; driver: string; sampleRate: number; pulseCount: number; detectedCount: number; deltasMs: number[]; offsetMs: number; jitterMs: number; bufferMs: number; playbackLatencyMs: number }
type StoredSongFile = { id: string; originalName: string; mimeType: string; sizeBytes: number; catalogId: string | null; artist: string | null; title: string | null; savedAt: number; associationStatus?: 'associated' | 'unassociated'; provenance?: { provider: string; identifier: string; sourceUrl: string; uploader: string | null; licenseUrl: string | null; rightsText: string | null; rightsStatus: ArchiveRightsStatus; fileName: string } }
type SongIdentityCatalogCandidate = { id: string; artist: string; title: string; durationMs?: number; versionKind?: 'studio' | 'live' | 'remix' | 'cover' | 'unknown' }
type SongIdentity = { artist: string | null; title: string | null; versionKind: 'studio' | 'live' | 'remix' | 'cover' | 'unknown'; durationMs: number | null; recordingMbid: string | null; releaseGroupMbid: string | null; acoustid: string | null; catalogId: string | null; confidence: number; status: 'confirmed' | 'needs-confirmation'; evidence: Array<{ source: string; confidence: number; [key: string]: unknown }>; alternatives: Array<{ artist: string | null; title: string | null; versionKind: string; confidence: number; recordingMbid: string | null; catalogId: string | null }> }
type ArchiveRightsStatus = 'open-license' | 'public-domain' | 'unknown' | 'restricted'
type ArchiveAudioFile = { name: string; format: string | null; sizeBytes: number; source: string | null; md5: string | null; sha1: string | null; score: number }
type ArchiveAudioCandidate = { identifier: string; title: string; creator: string; uploader: string | null; description: string | null; sourceUrl: string; licenseUrl: string | null; rightsText: string | null; rightsStatus: ArchiveRightsStatus; downloadable: boolean; requiresAcknowledgement: boolean; files: ArchiveAudioFile[] }
type ArchiveDownloadUpdate = { jobId: string; status: 'downloading' | 'completed' | 'failed' | 'cancelled'; downloadedBytes?: number; totalBytes?: number; progress?: number; error?: string; result?: StoredSongFile & { identity: SongIdentity; canAnalyze: boolean } }
type VstPluginDescriptor = { binaryId: string | null; classId: string | null; name: string; vendor: string | null; version: string | null; category: string; subCategories: string[]; architecture: 'x64' | 'unknown'; inputs: number | null; outputs: number | null; parameters: Array<{ id: string; name: string }>; latencySamples: number | null; liveCompatible: boolean; status: 'metadata-only' | 'requires-probe' | 'probed' | 'failed'; failure: string | null }
type Vst3ScanUpdate = { id: string; status: 'started' | 'scanning' | 'completed'; scanned: number; total: number; pluginName?: string }
type BackupV2Update = { jobId: string; status: 'writing' | 'completed' | 'failed' | 'cancelled'; copiedBytes?: number; totalBytes?: number; progress?: number; file?: string; destination?: string; error?: string }
type OnlineTabCandidate = { id: string; provider: string; title: string; artist: string; url: string; identityConfidence: number; guitarTracks: number; trackName: string; tuning: number[]; difficulty: number | null; downloadable: boolean; license: string | null; matchReason: string; candidateType?: 'verified' | 'search'; versionKind: 'studio' | 'live' | 'remix' | 'cover' | 'unknown'; semanticFormat: string | null; accessMode: 'direct-import' | 'user-export' | 'local-file' | 'external-search'; sourceFingerprint: string; provenance: { provider: string; sourceUrl: string; license: string | null }; coverage: number; timingQuality: number; providerIndependence: number }
type ArchiveTabFile = { name: string; extension: string; format: string | null; sizeBytes: number; source: string | null; md5: string | null; sha1: string | null; score: number }
type ArchiveTabCandidate = { identifier: string; title: string; creator: string; sourceUrl: string; licenseUrl: string | null; rightsText: string | null; rightsStatus: 'open-license' | 'public-domain'; downloadable: boolean; files: ArchiveTabFile[] }
type NativeTabOptimizationRequest = {
  notes: Array<{ pitchMidi: number; startTimeSeconds: number; durationSeconds: number; onsetGroup?: number; confidence?: number; technique?: string; linkId?: number; bendSemitones?: number }>
  tuning?: number[]
  capo?: number
  maxFret?: number
  preferences?: Array<{ pitchMidi: number; string: number; fret: number; weight: number }>
  evidence?: Array<{ noteIndex: number; string: number; fret: number; weight: number; source?: string }>
}
type NativeTabOptimizationResponse = {
  version: string
  engine: string
  playableNotes: number
  evidenceApplied: number
  notes: Array<{ noteIndex: number; string: number | null; fret: number | null; assignmentConfidence: number; evidenceSources: string[]; reviewReason: 'unplayable' | null }>
}
