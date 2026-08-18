/// <reference types="vite/client" />

interface Window {
  riffPath?: {
    platform: string
    desktop: boolean
    getDemucsStatus: () => Promise<{ ready: boolean; message: string }>
    setupDemucs: () => Promise<{ ready: boolean; message: string }>
    separateGuitar: (file: File) => Promise<{ name: string; mimeType: string; bytes: ArrayBuffer; backing: { name: string; mimeType: string; bytes: ArrayBuffer } | null }>
    onDemucsProgress: (callback: (update: { stage: string; progress: number; message: string }) => void) => () => void
    searchMusicBrainz: (query: string) => Promise<Array<{ id: string; title: string; artist: string; firstReleaseDate: string | null; score: number }>>
    searchOpenAudio: (query: string) => Promise<Array<{ id: string; title: string; creator: string; license: string; licenseVersion: string | null; sourceUrl: string; durationMs: number | null; provider: string }>>
    downloadOpenAudio: (id: string) => Promise<{ name: string; mimeType: string; bytes: ArrayBuffer; attribution: { creator: string; license: string; sourceUrl: string } }>
    openSourceUrl: (url: string) => Promise<void>
    storeSongFiles: (files: File[], associations: Array<{ catalogId?: string; artist?: string; title?: string }>) => Promise<StoredSongFile[]>
    listStoredSongs: () => Promise<StoredSongFile[]>
    loadStoredSong: (id: string) => Promise<StoredSongFile & { bytes: ArrayBuffer }>
    getAsioStatus: () => Promise<{ available: boolean; drivers: string[]; running: boolean; status: AsioReadyEvent | null }>
    startAsio: (options: { driver: string; inputChannel: 1 | 2; preset: string; volume: number }) => Promise<AsioReadyEvent>
    sendAsioCommand: (command: { command: 'preset'; value: string } | { command: 'volume'; value: number } | { command: 'monitor'; enabled: boolean } | { command: 'control-panel' }) => Promise<boolean>
    stopAsio: () => Promise<boolean>
    onAsioEvent: (callback: (update: AsioEvent) => void) => () => void
  }
}

type AsioReadyEvent = { type: 'ready'; driver: string; sampleRate: number; bufferFrames: number; bufferMs: number; analysisWindowFrames: number; polyphonicWindowFrames: number; telemetryHz: number; playbackLatencyMs: number; inputChannels: number; outputChannels: number; inputName: string; outputs: string[]; enabled: boolean; preset: string; volume: number; hostTimeMs: number }
type AsioTelemetryEvent = { type: 'telemetry'; sequence: number; capturedAtMs: number; analyzedAtMs: number; onsetAtMs: number; sentAtMs: number; level: number; pitchHz: number; confidence: number; onset: boolean; pitches: Array<{ midi: number; note: string; frequency: number; strength: number }>; analysisLatencyMs: number }
type AsioEvent = AsioReadyEvent | AsioTelemetryEvent | { type: 'error'; message: string } | { type: 'stopped'; code: number | null } | { type: 'reset-request' }
type StoredSongFile = { id: string; originalName: string; mimeType: string; sizeBytes: number; catalogId: string | null; artist: string | null; title: string | null; savedAt: number }
