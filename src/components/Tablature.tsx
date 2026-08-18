import { useEffect, useRef } from 'react'
import type { PracticeClockSnapshot } from '../audio/usePracticeClock'
import type { ChordRole, Lesson, LessonNote } from '../domain/lesson'
import { techniqueOf } from '../domain/guitarTechnique'

type Props = {
  lesson: Lesson
  activeIndex: number
  hitIds: Set<string>
  currentBeat?: number
  hidden?: boolean
  subscribe: (listener: (snapshot: PracticeClockSnapshot) => void) => () => void
}

const PLAYHEAD_PERCENT = 28
const PIXELS_PER_BEAT_PERCENT = 10.5

export function Tablature({ lesson, activeIndex, hitIds, hidden = false, subscribe }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const windowStart = Math.max(0, activeIndex - 8)
  const visibleNotes = lesson.notes.slice(windowStart, Math.min(lesson.notes.length, activeIndex + 28))

  useEffect(() => subscribe((clock) => {
    const stage = stageRef.current
    if (!stage) return
    const pixelsPerBeat = stage.clientWidth * PIXELS_PER_BEAT_PERCENT / 100
    stage.querySelectorAll<HTMLElement>('.tab-note[data-beat]').forEach((element) => {
      const noteBeat = Number(element.dataset.beat)
      element.style.translate = `${-clock.beat * pixelsPerBeat}px 0`
      element.classList.toggle('is-now', Math.abs(noteBeat - clock.beat) <= .12)
      element.classList.toggle('is-past', noteBeat < clock.beat - .12)
      element.classList.toggle('is-offscreen', noteBeat < clock.beat - 2.15)
    })
  }), [lesson.notes.length, subscribe, windowStart])

  return (
    <section className={`tab-card ${hidden ? 'tab-hidden' : ''}`} aria-label="Tablatura sincronizzata">
      <div className="section-heading compact-heading">
        <div>
          <span className="eyebrow">TABLATURA · POSIZIONE NEL BRANO</span>
          <h2>Suona quando il numero attraversa la linea</h2>
        </div>
        <div className="tab-legend"><span><i className="now" /> ora</span><span><i className="done" /> eseguita</span></div>
      </div>

      <div className="tab-instruction"><b>IN ARRIVO</b><span>le note scorrono da destra verso il punto di esecuzione</span></div>
      <div className="tab-scroll">
        <div className="tab-stage" ref={stageRef}>
          {lesson.tuning.map((tuning, stringIndex) => (
            <div className="tab-line" key={`${tuning}-${stringIndex}`}>
              <span className="tuning-label">{tuning.replace(/\d/, '')}</span>
              <div className="string-line" />
              {visibleNotes.map((note) => {
                const position = note.chordPositions?.find((candidate) => candidate.string === stringIndex + 1)
                  ?? (note.string === stringIndex + 1 ? { string: note.string, fret: note.fret, role: 'root' as const } : null)
                return position ? <TabNote
                  key={`${note.id}-${position.string}`}
                  note={note}
                  fret={position.fret}
                  role={position.role}
                  active={lesson.notes[activeIndex]?.id === note.id}
                  hit={hitIds.has(note.id)}
                /> : null
              })}
            </div>
          ))}
          <div className="playhead fixed-playhead" style={{ left: `${PLAYHEAD_PERCENT}%` }}><span>SUONA</span></div>
        </div>
      </div>
    </section>
  )
}

function TabNote({ note, fret, role, active, hit }: {
  note: LessonNote
  fret: number
  role: ChordRole
  active: boolean
  hit: boolean
}) {
  const left = PLAYHEAD_PERCENT + note.beat * PIXELS_PER_BEAT_PERCENT
  return <span
    className={`tab-note ${note.technique && note.technique !== 'normal' ? 'has-technique' : ''} ${role !== 'root' ? `chord-${role}` : ''} ${active ? 'is-active' : ''} ${hit ? 'is-hit' : ''}`}
    style={{ left: `${left}%` }}
    data-beat={note.beat}
    aria-label={`${role === 'root' ? note.chordName ?? note.name : role === 'third' ? 'terza' : role === 'fifth' ? 'quinta' : 'ottava'}, tasto ${fret}, beat ${note.beat}`}
  >
    {fret}{techniqueOf(note.technique).tab && <small>{techniqueOf(note.technique).tab}</small>}
  </span>
}
