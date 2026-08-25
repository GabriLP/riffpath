import type * as AlphaTab from '@coderline/alphatab'
import { classifySectionName, type ReferenceTabSection, type ReferenceTabSource } from './referenceTab'

const TICKS_PER_QUARTER = 960

export async function parseGuitarProReferences(bytes: ArrayBuffer, fileName: string): Promise<ReferenceTabSource[]> {
  const alphaTab = await import('@coderline/alphatab')
  const settings = new alphaTab.Settings()
  settings.importer.maxDecodingBufferSize = 64 * 1024 * 1024
  const score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(new Uint8Array(bytes), settings)
  return referenceSourcesFromScore(score, fileName)
}

export function referenceSourcesFromScore(score: AlphaTab.model.Score, fileName: string): ReferenceTabSource[] {
  const sections = sectionsFromScore(score)
  const candidates = score.tracks.flatMap((track) => track.staves
    .filter((staff) => staff.isStringed && staff.tuning.length >= 4)
    .map((staff) => {
      const notes = staff.bars.flatMap((bar) => bar.voices.flatMap((voice) => voice.beats.flatMap((beat) => beat.notes
        .filter((note) => !note.isTieDestination && !note.isDead)
        .map((note) => {
          // alphaTab numbers strings from the lowest-pitched string while the
          // editor (and MusicXML technical notation) use 1 for the high E.
          const string = Number.isFinite(note.string) && note.string > 0 ? staff.tuning.length - Math.round(note.string) + 1 : null
          const tuningIndex = staff.tuning.findIndex((pitch) => pitch === note.stringTuning)
          return {
            beat: beat.absolutePlaybackStart / TICKS_PER_QUARTER,
            durationBeats: Math.max(.125, beat.playbackDuration / TICKS_PER_QUARTER),
            pitchMidi: Math.round(note.realValue),
            string: string ?? (tuningIndex >= 0 ? tuningIndex + 1 : null),
            fret: Number.isFinite(note.fret) && note.fret >= 0 ? Math.round(note.fret) : null,
          }
        }))))
      return {
        source: {
          name: `${fileName} · ${track.name || `Traccia ${track.index + 1}`}`,
          tab: { title: score.title || fileName.replace(/\.[^.]+$/, ''), bpm: score.tempo || null, notes: notes.sort((a, b) => a.beat - b.beat || (a.string ?? 0) - (b.string ?? 0)), sections },
        },
        guitarNamed: /guitar|chitarra|lead|rhythm/i.test(track.name),
        noteCount: notes.length,
      }
    }))
  return candidates
    .filter(({ noteCount }) => noteCount > 0)
    .sort((left, right) => Number(right.guitarNamed) - Number(left.guitarNamed) || right.noteCount - left.noteCount)
    .map(({ source }) => source)
}

function sectionsFromScore(score: AlphaTab.model.Score): ReferenceTabSection[] {
  const markers = score.masterBars
    .filter((bar) => bar.section && (bar.section.text?.trim() || bar.section.marker?.trim()))
    .map((bar) => {
      const rawName = bar.section!.text?.trim() || bar.section!.marker?.trim() || `Sezione ${bar.index + 1}`
      return { name: rawName.slice(0, 40), kind: classifySectionName(rawName), startBeat: bar.start / TICKS_PER_QUARTER }
    })
  const songEnd = score.masterBars.length
    ? (score.masterBars.at(-1)!.start + score.masterBars.at(-1)!.calculateDuration()) / TICKS_PER_QUARTER
    : 0
  return markers.map((marker, index) => ({
    ...marker,
    endBeat: Math.max(marker.startBeat + .25, markers[index + 1]?.startBeat ?? songEnd),
    source: 'marker' as const,
    confidence: .99,
  }))
}
