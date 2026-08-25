import type { ReferenceTab } from '../analysis/referenceTab'

export type ScreenshotTabMark = { id: string; x: number; string: number; fret: number }

const STANDARD_TUNING = [64, 59, 55, 50, 45, 40]

export function tabFromScreenshotMarks(marks: ScreenshotTabMark[], bars: number, bpm: number, title = 'Tab da screenshot'): ReferenceTab {
  const totalBeats = Math.max(1, bars) * 4
  const notes = marks
    .filter((mark) => Number.isFinite(mark.x) && mark.string >= 1 && mark.string <= 6 && mark.fret >= 0 && mark.fret <= 30)
    .map((mark) => ({
      beat: Math.round(Math.max(0, Math.min(1, mark.x)) * totalBeats * 8) / 8,
      durationBeats: .5,
      pitchMidi: STANDARD_TUNING[mark.string - 1] + mark.fret,
      string: mark.string,
      fret: mark.fret,
    }))
    .sort((left, right) => left.beat - right.beat || left.string - right.string)
  return { title, bpm, notes }
}
