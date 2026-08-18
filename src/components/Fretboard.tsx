import { useEffect, useMemo, useState } from 'react'
import { STANDARD_TUNING } from '../analysis/fretMapping'
import { midiToNote } from '../audio/pitch'
import { chordMatches, isChordTarget, roleLabel } from '../domain/chord'
import type { ChordRole, LessonNote } from '../domain/lesson'

type Props = {
  target: LessonNote
  playedMidi: number | null
  playedMidis?: number[]
  timingKind?: string
  onPreview?: (midi: number) => void
}

type PreviewPosition = { string: number; fret: number; midi: number }

export function Fretboard({ target, playedMidi, playedMidis = [], timingKind, onPreview }: Props) {
  const [preview, setPreview] = useState<PreviewPosition | null>(null)
  const positions = target.chordPositions?.length
    ? target.chordPositions
    : [{ midi: target.midi, string: target.string, fret: target.fret, role: 'root' as const }]
  const chordTarget = isChordTarget(target)
  const wholeChordMatches = chordTarget && chordMatches(target, playedMidis)
  const targetFrets = positions.map((position) => position.fret)
  const fretStart = useMemo(() => viewportStart(targetFrets), [target.id])
  const frets = Array.from({ length: 7 }, (_, index) => fretStart + index)
  const strings = Array.from({ length: 6 }, (_, index) => index + 1)

  useEffect(() => setPreview(null), [target.id])

  const previewPosition = (string: number, fret: number) => {
    const midi = STANDARD_TUNING[string - 1] + fret
    setPreview({ string, fret, midi })
    onPreview?.(midi)
  }

  return (
    <section className="fretboard-card" aria-label="Manico interattivo della chitarra">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">MANICO INTERATTIVO</span>
          <h2>{preview ? `${midiToNote(preview.midi)} · corda ${preview.string}, tasto ${preview.fret}` : 'La posizione da premere, sul manico reale'}</h2>
        </div>
        <div className="hand-hint">
          <span className="finger-number">{chordTarget ? target.chordPositions?.length : target.fret === 0 ? '○' : Math.min(target.fret, 4)}</span>
          {preview ? 'tocca ancora per riascoltare' : chordTarget ? 'forma completa' : target.fret === 0 ? 'corda libera' : 'clicca un tasto per ascoltarlo'}
        </div>
      </div>

      <div className={`fretboard ${timingKind ? `timing-${timingKind}` : ''}`}>
        {fretStart === 0 && <div className="nut" />}
        {frets.map((fret, index) => (
          <div className="fret" key={fret} style={{ left: `${((index + 1) / 7) * 100}%` }}>
            <span>{fret}</span>
          </div>
        ))}
        {strings.map((string) => (
          <div className="string-row" key={string} style={{ top: `${10 + (string - 1) * 16}%` }}>
            <span>{string}</span>
            <i style={{ height: `${1 + (string - 1) * 0.35}px` }} />
          </div>
        ))}
        <div className="fret-hit-grid" aria-label={`Tasti da ${fretStart} a ${fretStart + 6}`}>
          {strings.flatMap((string) => frets.map((fret, fretIndex) => <button
            key={`${string}-${fret}`}
            style={{ left: `${fretIndex / 7 * 100}%`, top: `${(string - 1) / 6 * 100}%` }}
            className={preview?.string === string && preview.fret === fret ? 'selected' : ''}
            onClick={() => previewPosition(string, fret)}
            aria-label={`Ascolta corda ${string}, tasto ${fret}, ${midiToNote(STANDARD_TUNING[string - 1] + fret)}`}
          />))}
        </div>
        {positions.map((position) => {
          const positionPresent = target.requiredPitchClasses?.length
            ? playedMidis.some((midi) => midi % 12 === position.midi % 12)
            : target.requiredMidis?.length ? playedMidis.includes(position.midi) : playedMidi === position.midi
          const matches = wholeChordMatches || positionPresent
          return <div
            className={`target-dot ${position.role} ${matches ? 'matches' : ''}`}
            key={`${position.string}-${position.fret}-${position.role}`}
            style={{ top: `${10 + (position.string - 1) * 16}%`, left: `${leftForFret(position.fret, fretStart)}%` }}
            aria-label={`${roleLabel(position.role)}, corda ${position.string}, tasto ${position.fret}`}
          ><span>{fingerForPosition(position.fret, position.role, position.finger)}</span></div>
        })}
        {frets.filter((fret) => [3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(fret)).map((fret) => (
          <div className="inlay" key={fret} style={{ left: `${leftForFret(fret, fretStart)}%` }} />
        ))}
      </div>
    </section>
  )
}

function viewportStart(frets: number[]) {
  const min = Math.min(...frets)
  const max = Math.max(...frets)
  if (max <= 6) return 0
  return Math.max(1, Math.min(min - 1, max - 6))
}

function leftForFret(fret: number, start: number) {
  const index = fret - start
  return (index + .5) / 7 * 100
}

function fingerForPosition(fret: number, role: ChordRole, finger?: number | null) {
  if (fret === 0) return '○'
  if (finger) return String(finger)
  if (role === 'root') return '1'
  return '3'
}
