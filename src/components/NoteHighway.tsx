import { useEffect, useMemo, useRef } from 'react'
import type { PracticeClockSnapshot } from '../audio/usePracticeClock'
import type { LessonNote } from '../domain/lesson'

type Props = {
  notes: LessonNote[]
  activeIndex: number
  currentBeat: number
  lookAheadBeats?: number
  subscribe: (listener: (snapshot: PracticeClockSnapshot) => void) => () => void
}

export function NoteHighway({ notes, activeIndex, currentBeat, lookAheadBeats = 4, subscribe }: Props) {
  const highwayRef = useRef<HTMLDivElement>(null)
  const noteRefs = useRef(new Map<string, HTMLDivElement>())
  const dimensionsRef = useRef({ travel: 160 })
  const noteMap = useMemo(() => new Map(notes.map((note) => [note.id, note])), [notes])

  useEffect(() => {
    const element = highwayRef.current
    if (!element) return
    const updateSize = () => { dimensionsRef.current.travel = Math.max(110, element.clientHeight - 50) }
    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => subscribe((clock) => {
    noteRefs.current.forEach((element, id) => {
      const note = noteMap.get(id)
      if (!note) return
      const beatsAway = note.beat - clock.beat
      const progress = 1 - beatsAway / lookAheadBeats
      const visible = progress >= -0.12 && progress <= 1.18
      const y = Math.max(-20, Math.min(dimensionsRef.current.travel, progress * dimensionsRef.current.travel))
      element.style.transform = `translate3d(-50%, ${y}px, 0) scale(${0.76 + Math.max(0, Math.min(1, progress)) * 0.24})`
      element.style.opacity = visible ? '1' : '0'
      element.dataset.passed = progress > 1.08 ? 'true' : 'false'
    })
  }), [lookAheadBeats, noteMap, subscribe])

  return (
    <section className="highway-card" aria-label="Note in arrivo">
      <div className="highway-title">
        <span className="eyebrow">TEMPO / CORDE</span>
        <span>{lookAheadBeats} beat di anticipo</span>
      </div>
      <div className="highway" ref={highwayRef}>
        <div className="lane-grid" />
        <div className="string-lane-labels">{[6, 5, 4, 3, 2, 1].map((value) => <span key={value}>{value}</span>)}</div>
        {notes.map((note, index) => {
          const progress = 1 - (note.beat - currentBeat) / lookAheadBeats
          const chord = Boolean(note.chordPositions?.length)
          return (
            <div
              className={`road-note ${chord ? 'chord' : ''} ${index === activeIndex ? 'current' : ''}`}
              key={note.id}
              ref={(element) => { if (element) noteRefs.current.set(note.id, element); else noteRefs.current.delete(note.id) }}
              style={{
                '--lane': chord ? 2.5 : 6 - note.string,
                opacity: progress >= -0.12 && progress <= 1.18 ? 1 : 0,
                transform: `translate3d(-50%, ${Math.max(-20, Math.min(160, progress * 160))}px, 0) scale(${0.76 + Math.max(0, Math.min(1, progress)) * 0.24})`,
              } as React.CSSProperties}
            >
              <strong>{chord ? note.chordName ?? `${note.name.replace(/\d+$/, '')}5` : note.fret}</strong><span>{chord ? `${note.chordPositions?.length} corde` : note.name}</span>
            </div>
          )
        })}
        <div className="hit-line"><span>SUONA QUI</span></div>
      </div>
    </section>
  )
}
