import { ArrowDown, CircleDot, Hand } from 'lucide-react'
import type { TimingResult } from '../audio/practiceClock'
import type { LessonNote } from '../domain/lesson'
import { techniqueOf } from '../domain/guitarTechnique'

const STRING_NAMES = ['Mi cantino', 'Si', 'Sol', 'Re', 'La', 'Mi basso']

export function NextAction({ note, timing, countIn, chordFeedback }: { note: LessonNote; timing: TimingResult | null; countIn: number; chordFeedback?: string | null }) {
  const chord = note.chordPositions?.length ? note.chordPositions : null
  const openChord = Boolean(note.requiredPitchClasses?.length)
  const frettedPositions = chord?.filter((position) => position.fret > 0) ?? []
  const frets = [...new Set(frettedPositions.map((position) => position.fret))]
  const fingers = [...new Set(frettedPositions.map((position) => position.finger).filter((value): value is number => typeof value === 'number'))]
  const chordStrings = chord ? [...new Set(chord.map((position) => position.string))].sort((left, right) => right - left) : []
  const chordStringRange = chordStrings.length ? `${chordStrings[0]}→${chordStrings.at(-1)}` : ''
  const chordStringDetail = `${['zero', 'una', 'due', 'tre', 'quattro', 'cinque', 'sei'][chordStrings.length]} corde`
  const finger = note.fret === 0 ? '—' : String(Math.min(note.fret, 4))
  const timingLabel = timing?.kind === 'perfect' ? 'Perfetto' : timing?.kind === 'early' ? 'Un po’ in anticipo' : timing ? 'Un po’ in ritardo' : 'In attesa'
  const timingPosition = timing ? Math.max(2, Math.min(98, 50 + timing.deltaMs / 4)) : 50
  const technique = techniqueOf(note.technique)
  return (
    <section className={`next-action ${timing ? `timing-${timing.kind}` : ''}`} aria-live="polite">
      <div className="next-action-copy">
        <span className="eyebrow">ADESSO</span>
        <h2>{countIn ? `Preparati · ${countIn}` : chord ? `Costruisci ${chordName(note)}` : note.technique && note.technique !== 'normal' ? technique.label : note.fret === 0 ? 'Suona la corda libera' : 'Premi dietro il tasto'}</h2>
        <p>{chord ? note.chordInstruction ?? `Radice: corda ${chord[0].string}, tasto ${chord[0].fret}. Quinta: corda ${chord[1].string}, tasto ${chord[1].fret}. Plettra solo queste corde.` : note.technique && note.technique !== 'normal' ? `${STRING_NAMES[note.string - 1]}, tasto ${note.fret}. ${technique.action}` : `${STRING_NAMES[note.string - 1]}, mano sinistra rilassata. Plettra la corda con la destra.`}</p>
      </div>
      <div className="action-facts">
        <ActionFact icon={<ArrowDown />} label="Corda" value={chord ? openChord ? chordStringRange : chord.map((position) => position.string).join('+') : String(note.string)} detail={chord ? openChord ? chordStringDetail : 'radice + quinta' : STRING_NAMES[note.string - 1]} />
        <ActionFact icon={<CircleDot />} label="Tasto" value={chord ? openChord ? frets.join('+') || '0' : chord.map((position) => position.fret).join('+') : String(note.fret)} detail={chord ? openChord ? 'altre corde libere' : 'premi insieme' : note.fret === 0 ? 'libera' : 'premi appena dietro'} />
        <ActionFact icon={<Hand />} label="Dito" value={chord ? openChord ? fingers.join('+') : note.fret === 0 ? '—+1' : '1+3' : finger} detail={chord ? openChord ? 'dita suggerite' : 'forma compatta' : note.fret === 0 ? 'nessuno' : 'suggerito'} />
        <div className="action-note"><span>{chord ? 'ACCORDO' : 'NOTA'}</span><strong>{chord ? chordName(note) : note.name}</strong></div>
      </div>
      <div className="timing-feedback">
        <div className="timing-feedback-copy">
          <span>{chordFeedback ?? timingLabel}</span>
          <strong>{timing ? `${timing.deltaMs > 0 ? '+' : ''}${timing.deltaMs} ms` : countIn ? String(countIn) : 'SUONA'}</strong>
        </div>
        <div className="timing-rail" aria-label={timing ? `Attacco ${timing.deltaMs} millisecondi rispetto al momento richiesto` : 'Suona quando la nota raggiunge la linea centrale'}>
          <span>PRIMA</span><span className="timing-now-label">SUONA QUI</span><span>DOPO</span>
          <i className="timing-center-line" aria-hidden="true" />
          {timing && <b className="timing-hit-marker" style={{ left: `${timingPosition}%` }} aria-hidden="true" />}
        </div>
        <small>{timing ? 'Scarto del tuo attacco, dopo la compensazione audio' : 'Attacca esattamente sulla linea centrale'}</small>
      </div>
    </section>
  )
}

function chordName(note: LessonNote) {
  return note.chordName ?? `${note.name.replace(/\d+$/, '')}5`
}

function ActionFact({ icon, label, value, detail }: { icon: React.ReactNode; label: string; value: string; detail: string }) {
  return <div className="action-fact"><span>{icon}{label}</span><strong>{value}</strong><small>{detail}</small></div>
}
