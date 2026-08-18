import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Pause, Play, RotateCcw, X } from 'lucide-react'
import type { GuidedLesson, GuidedStageKind, TechniqueVisualKind } from '../domain/lessonContent'

export function LessonStudio({ lesson, onStartPractice, onClose, practiceLabel }: {
  lesson: GuidedLesson
  onStartPractice: () => void
  onClose: () => void
  practiceLabel?: string
}) {
  const [stageIndex, setStageIndex] = useState(0)
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [reduceMotion, setReduceMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const frameRef = useRef<number | null>(null)
  const startedAtRef = useRef(0)
  const dialogRef = useRef<HTMLElement | null>(null)
  const stage = lesson.stages[stageIndex]

  useEffect(() => {
    dialogRef.current?.focus()
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onMotionPreference = () => setReduceMotion(media.matches)
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowLeft') setStageIndex((index) => Math.max(0, index - 1))
      if (event.key === 'ArrowRight') setStageIndex((index) => Math.min(lesson.stages.length - 1, index + 1))
    }
    media.addEventListener('change', onMotionPreference)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      media.removeEventListener('change', onMotionPreference)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [lesson.stages.length, onClose])

  useEffect(() => {
    setStageIndex(0)
    setProgress(0)
    setPlaying(false)
  }, [lesson.id])

  useEffect(() => {
    setProgress(0)
    setPlaying(false)
  }, [stageIndex])

  useEffect(() => {
    if (!playing || reduceMotion) return
    const duration = 1_800 / speed
    startedAtRef.current = performance.now() - progress * duration
    const tick = (now: number) => {
      const next = Math.min(1, (now - startedAtRef.current) / duration)
      setProgress(next)
      if (next >= 1) {
        setPlaying(false)
        frameRef.current = null
        return
      }
      frameRef.current = requestAnimationFrame(tick)
    }
    frameRef.current = requestAnimationFrame(tick)
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current)
      frameRef.current = null
    }
  }, [playing, reduceMotion, speed])

  const previous = () => setStageIndex((index) => Math.max(0, index - 1))
  const next = () => setStageIndex((index) => Math.min(lesson.stages.length - 1, index + 1))
  const replay = () => { setProgress(0); setPlaying(true) }
  const canPractice = stage.kind === 'practice' || stage.kind === 'riff' || stage.kind === 'review'
  const resolvedPracticeLabel = practiceLabel ?? (stage.kind === 'practice' ? 'Prova il gesto' : stage.kind === 'review' ? 'Ripeti la missione' : 'Avvia il riff didattico')

  return (
    <div className="feature-overlay lesson-overlay" role="dialog" aria-modal="true" aria-labelledby="guided-lesson-title">
      <article className="lesson-studio" ref={dialogRef} tabIndex={-1}>
        <header className="lesson-header">
          <div><span className="eyebrow">LEZIONE GUIDATA · {lesson.estimatedMinutes} MIN</span><h2 id="guided-lesson-title">{lesson.title}</h2><p>{lesson.subtitle}</p></div>
          <div className="lesson-header-actions"><span>{stageIndex + 1}/{lesson.stages.length}</span><button onClick={onClose} aria-label="Chiudi lezione"><X /></button></div>
        </header>

        <nav className="lesson-steps" aria-label="Fasi della lezione">
          {lesson.stages.map((item, index) => <button className={index === stageIndex ? 'active' : index < stageIndex ? 'done' : ''} onClick={() => setStageIndex(index)} key={item.id} aria-current={index === stageIndex ? 'step' : undefined}><i>{index < stageIndex ? <Check /> : index + 1}</i><span>{item.eyebrow.split(' · ')[1]}</span></button>)}
        </nav>

        <div className="lesson-canvas">
          <section className="lesson-copy">
            <span className="eyebrow">{stage.eyebrow}</span>
            <h3>{stage.title}</h3>
            <p>{stage.explanation}</p>
            <ul>{stage.cues.map((cue) => <li key={cue}><i /><span>{cue}</span></li>)}</ul>
            {canPractice && <button className="lesson-practice-cta" onClick={onStartPractice}>{resolvedPracticeLabel} <ChevronRight /></button>}
          </section>

          <section className="technique-stage" aria-label={`Animazione: ${lesson.visual.title}`}>
            <TechniqueDiagram lesson={lesson} progress={progress} mode={stage.kind} />
            <div className="motion-controls">
              <button onClick={() => setPlaying((value) => !value)} disabled={reduceMotion} aria-label={playing ? 'Metti in pausa' : 'Riproduci animazione'}>{playing ? <Pause /> : <Play />}</button>
              <button onClick={replay} disabled={reduceMotion} aria-label="Ripeti animazione"><RotateCcw /></button>
              <label><span>Movimento</span><input aria-label="Movimento" type="range" min="0" max="1" step="0.005" value={progress} onChange={(event) => { setPlaying(false); setProgress(Number(event.target.value)) }} /></label>
              <button className="motion-speed" onClick={() => setSpeed((value) => value === 1 ? 0.5 : 1)} aria-label={`Velocità animazione ${speed} per`}>{speed}×</button>
            </div>
            {reduceMotion && <p className="reduced-motion-note">Movimento automatico disattivato dalle preferenze di sistema. Usa il cursore per osservare ogni fase.</p>}
          </section>
        </div>

        <footer className="lesson-footer">
          <button onClick={previous} disabled={stageIndex === 0}><ChevronLeft /> Indietro</button>
          <div className="lesson-progress-track"><i style={{ transform: `scaleX(${(stageIndex + 1) / lesson.stages.length})` }} /></div>
          <button onClick={next} disabled={stageIndex === lesson.stages.length - 1}>Continua <ChevronRight /></button>
        </footer>
      </article>
    </div>
  )
}

function TechniqueDiagram({ lesson, progress, mode }: { lesson: GuidedLesson; progress: number; mode: GuidedStageKind }) {
  const props = { progress, mode, caption: lesson.visual.caption, title: lesson.visual.title, ariaLabel: lesson.visual.ariaLabel }
  switch (lesson.visual.kind) {
    case 'fretting': return <FrettingDiagram {...props} />
    case 'string-crossing': return <PickingDiagram {...props} kind="string-crossing" />
    case 'alternate-picking': return <PickingDiagram {...props} kind="alternate-picking" />
    case 'palm-muting': return <PalmMuteDiagram {...props} />
    case 'power-chord': return <PowerChordDiagram {...props} />
    case 'open-chord': return <OpenChordDiagram {...props} />
    case 'chord-progression': return <ChordProgressionDiagram {...props} />
    case 'quarter-strumming': return <StrummingPatternDiagram {...props} density="quarters" />
    case 'eighth-strumming': return <StrummingPatternDiagram {...props} density="eighths" />
    case 'arpeggio': return <ArpeggioDiagram {...props} />
    case 'syncopation': return <SyncopationDiagram {...props} />
    default: return <PickingDiagram {...props} kind="pulse" />
  }
}

type DiagramProps = { progress: number; mode: GuidedStageKind; caption: string; title: string; ariaLabel: string }

function DiagramFrame({ caption, title, children, legend }: { caption: string; title: string; children: React.ReactNode; legend: React.ReactNode }) {
  return <div className="power-chord-visual technique-visual"><div className="visual-caption"><span>{caption}</span><strong>{title}</strong></div>{children}<div className="diagram-legend">{legend}</div></div>
}

function PickingDiagram({ progress, mode, caption, title, ariaLabel, kind }: DiagramProps & { kind: Extract<TechniqueVisualKind, 'pulse' | 'string-crossing' | 'alternate-picking'> }) {
  const phase = progress * (kind === 'alternate-picking' ? 8 : 4)
  const pulse = phase - Math.floor(phase)
  const direction = Math.floor(phase) % 2 === 0 ? 1 : -1
  const baseY = kind === 'string-crossing' ? 154 + smoothStep(progress) * 48 : 181
  const pickY = baseY + (kind === 'alternate-picking' ? (pulse - 0.5) * 54 * direction : Math.sin(pulse * Math.PI) * 28)
  const activeBeat = Math.min(3, Math.floor(progress * 4))
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> attacco</span><span><i /> traiettoria minima</span><span><b>{kind === 'alternate-picking' ? '↓↑' : '↓'}</b> direzione</span></>}>
    <svg viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      {[107, 145, 183, 221, 259].map((y, index) => <line className="diagram-string" x1="72" x2="690" y1={y} y2={y} strokeWidth={1.2 + index * .35} key={y} />)}
      <text className="diagram-string-label" x="35" y="188">6</text><text className="diagram-string-label" x="35" y="226">5</text>
      <path className="motion-guide" d={kind === 'string-crossing' ? 'M380 150 C350 172 410 195 380 225' : 'M380 145 L380 222'} />
      <g className="pick-motion pick-large" style={{ transform: `translate3d(0, ${pickY - 145}px, 0)` }}><path d="M366 132 l30 10 l-24 22 z" /></g>
      {kind === 'alternate-picking' && <g className="direction-labels"><text x="430" y="158">GIÙ</text><text x="430" y="211">SU</text></g>}
      <g className="beat-grid">{[190, 310, 430, 550].map((x, index) => <g className={index === activeBeat ? 'active' : ''} key={x}><circle cx={x} cy="292" r="14" /><text x={x} y="297">{index + 1}</text></g>)}</g>
      {(mode === 'prepare' || mode === 'understand') && <text className="diagram-callout" x="380" y="55" textAnchor="middle">{kind === 'string-crossing' ? 'POCHI MILLIMETRI' : kind === 'alternate-picking' ? 'UN CICLO CONTINUO' : 'INTERVALLI UGUALI'}</text>}
    </svg>
  </DiagramFrame>
}

function FrettingDiagram({ progress, mode, caption, title, ariaLabel }: DiagramProps) {
  const arrival = [0, 1, 2].map((index) => clamp(progress * 2.1 - index * .34))
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> posizione corretta</span><span><i /> dita in attesa</span><span><b>│</b> fret</span></>}>
    <svg viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      {[104, 143, 182, 221, 260].map((y, index) => <line className="diagram-string" x1="65" x2="705" y1={y} y2={y} strokeWidth={1 + index * .35} key={y} />)}
      {[210, 390, 570, 700].map((x, index) => <g key={x}><line className="diagram-fret" x1={x} x2={x} y1="72" y2="279" /><text className="diagram-fret-label" x={x - 90} y="307">{index + 1}</text></g>)}
      {[{ x: 173, label: '1' }, { x: 353, label: '2' }, { x: 533, label: '3' }].map(({ x, label }, index) => <g key={label} style={{ transform: `translate3d(0, ${(1 - arrival[index]) * -58}px, 0)`, opacity: .18 + arrival[index] * .82 }}><Finger x={x} y={260} label={label} role={`DITO ${label}`} root={index === 0} /></g>)}
      <path className="correct-zone" d="M185 238 h20 v44 h-20 z M365 238 h20 v44 h-20 z M545 238 h20 v44 h-20 z" />
      {mode === 'prepare' && <text className="diagram-callout" x="380" y="48" textAnchor="middle">PRESSIONE MINIMA · APPENA DIETRO IL FRET</text>}
    </svg>
  </DiagramFrame>
}

function PowerChordDiagram({ progress, mode, caption, title, ariaLabel }: DiagramProps) {
  const arrive = Math.min(1, progress * 1.5)
  const strike = Math.max(0, Math.min(1, (progress - 0.62) / 0.28))
  const muted = mode === 'prepare'
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> fondamentale</span><span><i /> quinta / ottava</span><span><b>×</b> non suonare</span></>}>
    <svg viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      {[95, 132, 169, 206, 243, 280].map((y, index) => <line className={muted && index > 2 ? 'diagram-string muted' : 'diagram-string'} x1="62" x2="708" y1={y} y2={y} strokeWidth={1 + index * 0.42} key={y} />)}
      {[140, 260, 380, 500, 620].map((x, index) => <g key={x}><line className="diagram-fret" x1={x} x2={x} y1="68" y2="300" /><text className="diagram-fret-label" x={x - 60} y="318">{index + 1}</text></g>)}
      <text className="diagram-string-label" x="28" y="100">6</text><text className="diagram-string-label" x="28" y="137">5</text><text className="diagram-string-label" x="28" y="174">4</text>
      <g style={{ transform: `translate3d(0, ${(1 - arrive) * -42}px, 0)`, opacity: 0.2 + arrive * 0.8 }}><Finger x={320} y={95} label="1" role="FONDAMENTALE" root /><Finger x={560} y={132} label="3" role="QUINTA" /><Finger x={560} y={169} label="4" role="OTTAVA" optional /></g>
      {muted && <g className="mute-marks"><text x="675" y="214">×</text><text x="675" y="251">×</text><text x="675" y="288">×</text></g>}
      <g className="pick-motion" style={{ transform: `translate3d(0, ${strike * 112}px, 0)` }}><path d="M716 91 l20 -10 l-6 23 z" /><path d="M724 110 v34" /><path d="M718 137 l6 8 l6 -8" /></g>
    </svg>
  </DiagramFrame>
}

function OpenChordDiagram({ progress, mode, caption, title, ariaLabel }: DiagramProps) {
  const transition = smoothStep(progress)
  const emOpacity = Math.max(.16, 1 - transition)
  const gOpacity = Math.max(.16, transition)
  const emPositions = [
    { x: 320, y: 132, finger: '2' },
    { x: 320, y: 169, finger: '3' },
  ]
  const gPositions = [
    { x: 440, y: 95, finger: '2' },
    { x: 320, y: 132, finger: '1' },
    { x: 440, y: 280, finger: '3' },
  ]
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> dito premuto</span><span><i /> corda libera</span><span><b>1–3</b> diteggiatura</span></>}>
    <svg viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      {[95, 132, 169, 206, 243, 280].map((y, index) => <g key={y}><line className="diagram-string" x1="62" x2="708" y1={y} y2={y} strokeWidth={1 + index * .42} /><text className="diagram-string-label" x="28" y={y + 5}>{6 - index}</text></g>)}
      {[140, 260, 380, 500, 620].map((x, index) => <g key={x}><line className="diagram-fret" x1={x} x2={x} y1="68" y2="300" /><text className="diagram-fret-label" x={x - 60} y="318">{index + 1}</text></g>)}
      <g opacity={emOpacity}>{[95, 206, 243, 280].map((y) => <circle className="open-string-marker" cx="92" cy={y} r="10" key={y} />)}{emPositions.map((position) => <Finger x={position.x} y={position.y} label={position.finger} role="EM" root key={`${position.x}-${position.y}`} />)}</g>
      <g opacity={gOpacity}>{[169, 206, 243].map((y) => <circle className="open-string-marker" cx="92" cy={y} r="10" key={y} />)}{gPositions.map((position) => <Finger x={position.x} y={position.y} label={position.finger} role="G" root key={`${position.x}-${position.y}`} />)}</g>
      <path className="motion-guide" d="M320 150 C350 112 410 100 440 96 M320 170 C365 205 415 250 440 278" opacity={.25 + transition * .7} />
      <g className="chord-change-labels"><text x="188" y="48">EM</text><text x="548" y="48">G</text><text x="380" y="48" textAnchor="middle">→</text></g>
      {(mode === 'prepare' || mode === 'understand') && <text className="diagram-callout" x="380" y="326" textAnchor="middle">SOLLEVA POCO · PREPARA PRIMA DEL COLPO</text>}
    </svg>
  </DiagramFrame>
}

type ProgressionPosition = { string: number; fret: number; finger?: string; root?: boolean }

const progressionShapes: Array<{ name: string; bass: string; muted: number[]; positions: ProgressionPosition[] }> = [
  { name: 'G', bass: 'CORDA 6', muted: [], positions: [{ string: 6, fret: 3, finger: '2', root: true }, { string: 5, fret: 2, finger: '1' }, { string: 4, fret: 0 }, { string: 3, fret: 0 }, { string: 2, fret: 0 }, { string: 1, fret: 3, finger: '3' }] },
  { name: 'D', bass: 'CORDA 4', muted: [6, 5], positions: [{ string: 4, fret: 0, root: true }, { string: 3, fret: 2, finger: '1' }, { string: 2, fret: 3, finger: '3' }, { string: 1, fret: 2, finger: '2' }] },
  { name: 'Em', bass: 'CORDA 6', muted: [], positions: [{ string: 6, fret: 0, root: true }, { string: 5, fret: 2, finger: '2' }, { string: 4, fret: 2, finger: '3' }, { string: 3, fret: 0 }, { string: 2, fret: 0 }, { string: 1, fret: 0 }] },
  { name: 'C', bass: 'CORDA 5', muted: [6], positions: [{ string: 5, fret: 3, finger: '3', root: true }, { string: 4, fret: 2, finger: '2' }, { string: 3, fret: 0 }, { string: 2, fret: 1, finger: '1' }, { string: 1, fret: 0 }] },
]

function ChordProgressionDiagram({ progress, mode, caption, title, ariaLabel }: DiagramProps) {
  const active = Math.min(3, Math.floor(clamp(progress) * 4))
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> corda di basso</span><span><i /> dito / corda libera</span><span><b>×</b> non suonare</span></>}>
    <svg className="progression-diagram" viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      <path className="progression-route" d="M112 52 H648" />
      {progressionShapes.map((shape, index) => <ProgressionChordCard shape={shape} x={43 + index * 180} active={active === index} key={shape.name} />)}
      {(mode === 'prepare' || mode === 'understand') && <text className="diagram-callout" x="380" y="318" textAnchor="middle">BASSO GIUSTO · FORMA PRONTA · UN SOLO IMPULSO</text>}
    </svg>
  </DiagramFrame>
}

function ProgressionChordCard({ shape, x, active }: { shape: typeof progressionShapes[number]; x: number; active: boolean }) {
  const stringX = (string: number) => x + (6 - string) * 18
  return <g className={`progression-card ${active ? 'active' : ''}`}>
    <rect className="progression-card-bg" x={x - 22} y="28" width="136" height="266" rx="10" />
    <text className="progression-name" x={x + 45} y="57" textAnchor="middle">{shape.name}</text>
    <text className="progression-bass" x={x + 45} y="78" textAnchor="middle">{shape.bass}</text>
    {[1, 2, 3, 4, 5, 6].map((string) => <line className="diagram-string" x1={stringX(string)} x2={stringX(string)} y1="107" y2="260" strokeWidth={1 + string * .12} key={string} />)}
    {[107, 149, 191, 233, 260].map((y, index) => <line className="progression-fret" x1={x} x2={x + 90} y1={y} y2={y} strokeWidth={index === 0 ? 5 : 2} key={y} />)}
    {shape.muted.map((string) => <text className="progression-muted" x={stringX(string)} y="99" textAnchor="middle" key={string}>×</text>)}
    {shape.positions.map((position) => position.fret === 0
      ? <circle className={position.root ? 'progression-open root' : 'progression-open'} cx={stringX(position.string)} cy="96" r="7" key={`${position.string}-0`} />
      : <g className={`progression-finger ${position.root ? 'root' : ''}`} key={`${position.string}-${position.fret}`}><circle cx={stringX(position.string)} cy={128 + (position.fret - 1) * 42} r="12" /><text x={stringX(position.string)} y={133 + (position.fret - 1) * 42} textAnchor="middle">{position.finger}</text></g>)}
    <text className="progression-order" x={x + 45} y="282" textAnchor="middle">{active ? 'SUONA ORA' : 'PREPARA'}</text>
  </g>
}

function StrummingPatternDiagram({ progress, mode, caption, title, ariaLabel, density }: DiagramProps & { density: 'quarters' | 'eighths' }) {
  const steps = density === 'eighths' ? 8 : 4
  const phase = clamp(progress) * steps
  const activeStep = Math.min(steps - 1, Math.floor(phase))
  const local = phase - Math.floor(phase)
  const directionDown = density === 'quarters' || activeStep % 2 === 0
  const pickY = directionDown ? 94 + local * 142 : 236 - local * 142
  const chords = ['G', 'D', 'Em', 'C']
  const activeChord = Math.min(3, Math.floor(clamp(progress) * 4))
  const xFor = (index: number) => steps === 4 ? 190 + index * 125 : 105 + index * 78
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> attacco corrente</span><span><i /> ciclo continuo</span><span><b>{density === 'eighths' ? '↓↑' : '↓'}</b> direzione</span></>}>
    <svg className="strumming-diagram" viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      <g className="strumming-chords">{chords.map((chord, index) => <g className={index === activeChord ? 'active' : ''} key={chord}><rect x={82 + index * 154} y="28" width="134" height="42" rx="8" /><text x={149 + index * 154} y="55" textAnchor="middle">{chord}</text></g>)}</g>
      {[105, 131, 157, 183, 209, 235].map((y, index) => <line className="diagram-string" x1="72" x2="688" y1={y} y2={y} strokeWidth={1 + index * .3} key={y} />)}
      <path className="motion-guide" d="M380 92 L380 244" />
      <g className="pick-motion pick-large" style={{ transform: `translate3d(0, ${pickY - 132}px, 0) rotate(${directionDown ? 0 : 180}deg)`, transformOrigin: '380px 150px' }}><path d="M366 132 l30 10 l-24 22 z" /></g>
      <g className="strumming-grid">{Array.from({ length: steps }, (_, index) => <g className={index === activeStep ? 'active' : ''} key={index}><circle cx={xFor(index)} cy="286" r="15" /><text x={xFor(index)} y="291" textAnchor="middle">{density === 'eighths' ? index % 2 === 0 ? index / 2 + 1 : 'e' : index + 1}</text><text className="strum-direction" x={xFor(index)} y="260" textAnchor="middle">{density === 'eighths' && index % 2 ? '↑' : '↓'}</text></g>)}</g>
      {(mode === 'prepare' || mode === 'understand') && <text className="diagram-callout" x="380" y="322" textAnchor="middle">{density === 'eighths' ? 'NUMERO GIÙ · E SU' : 'QUATTRO COLPI · QUATTRO DISTANZE UGUALI'}</text>}
    </svg>
  </DiagramFrame>
}

function ArpeggioDiagram({ progress, mode, caption, title, ariaLabel }: DiagramProps) {
  const points = [
    { x: 145, y: 250, label: 'BASSO' }, { x: 300, y: 216, label: '2' },
    { x: 455, y: 182, label: '3' }, { x: 610, y: 148, label: 'VOCE' },
  ]
  const active = Math.min(points.length - 1, Math.floor(clamp(progress) * points.length))
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> nota attiva</span><span><i /> nota che risuona</span><span><b>↗</b> percorso</span></>}>
    <svg className="arpeggio-diagram" viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      {[80, 114, 148, 182, 216, 250].map((y, index) => <g key={y}><line className="diagram-string" x1="70" x2="690" y1={y} y2={y} strokeWidth={1 + index * .32} /><text className="diagram-string-label" x="38" y={y + 5}>{1 + index}</text></g>)}
      <path className="arpeggio-route" d={`M${points.map((point) => `${point.x} ${point.y}`).join(' L')}`} />
      {points.map((point, index) => <g className={`arpeggio-note ${index === active ? 'active' : ''} ${index < active ? 'ringing' : ''}`} key={point.x}><circle cx={point.x} cy={point.y} r="18" /><text x={point.x} y={point.y + 5} textAnchor="middle">{index + 1}</text><text className="arpeggio-label" x={point.x} y={point.y - 28} textAnchor="middle">{point.label}</text></g>)}
      {mode === 'prepare' && <text className="diagram-callout" x="380" y="305" textAnchor="middle">FORMA FERMA · UNA CORDA ALLA VOLTA · LASCIA RISUONARE</text>}
    </svg>
  </DiagramFrame>
}

function SyncopationDiagram({ progress, mode, caption, title, ariaLabel }: DiagramProps) {
  const labels = ['1', 'e', '2', 'e', '3', 'e', '4', 'e']
  const attacks = new Set([0, 1, 3, 4, 6, 7])
  const active = Math.min(7, Math.floor(clamp(progress) * 8))
  const xFor = (index: number) => 105 + index * 78
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> attacco</span><span><i /> spazio contato</span><span><b>e</b> levare</span></>}>
    <svg className="syncopation-diagram" viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      <path className="sync-line" d="M82 172 H678" />
      {labels.map((label, index) => <g className={`sync-step ${attacks.has(index) ? 'attack' : 'rest'} ${index === active ? 'active' : ''}`} key={index}><line x1={xFor(index)} x2={xFor(index)} y1="112" y2="228" /><circle cx={xFor(index)} cy="172" r={attacks.has(index) ? 18 : 8} /><text x={xFor(index)} y="267" textAnchor="middle">{label}</text>{attacks.has(index) && <text className="sync-chord" x={xFor(index)} y="92" textAnchor="middle">{index < 2 ? 'E5' : index < 5 ? 'G5' : 'A5'}</text>}</g>)}
      <g className="sync-count"><text x="105" y="300" textAnchor="middle">BATTERE</text><text x="183" y="300" textAnchor="middle">LEVARE</text></g>
      {(mode === 'prepare' || mode === 'understand') && <text className="diagram-callout" x="510" y="306" textAnchor="middle">CONTA ANCHE DOVE NON SUONI</text>}
    </svg>
  </DiagramFrame>
}

function PalmMuteDiagram({ progress, mode, caption, title, ariaLabel }: DiagramProps) {
  const contact = clamp(progress * 1.45)
  const strike = clamp((progress - .48) / .3)
  const decay = mode === 'understand' ? .65 : .22
  return <DiagramFrame caption={caption} title={title} legend={<><span><i className="root" /> zona di contatto</span><span><i /> ponte</span><span><b>PM</b> suono corto</span></>}>
    <svg viewBox="0 0 760 330" role="img" aria-label={ariaLabel}>
      {[106, 143, 180, 217, 254].map((y, index) => <line className="diagram-string" x1="55" x2="705" y1={y} y2={y} strokeWidth={1 + index * .4} key={y} />)}
      <g className="bridge"><rect x="614" y="73" width="26" height="210" rx="4" /><text x="627" y="306" textAnchor="middle">PONTE</text></g>
      <rect className="contact-zone" x="548" y="72" width="66" height="212" rx="8" opacity={.18 + contact * .7} />
      <g className="palm-shape" style={{ transform: `translate3d(${(1 - contact) * 118}px, ${(1 - contact) * -65}px, 0)` }}><path d="M480 72 C530 40 615 56 661 111 C628 135 581 143 526 126 C503 118 486 98 480 72 Z" /><text x="560" y="101">BORDO DEL PALMO</text></g>
      <g className="pick-motion" style={{ transform: `translate3d(0, ${strike * 74}px, 0)` }}><path d="M520 135 l24 -8 l-7 26 z" /></g>
      <g className="decay-graph"><path d={`M90 66 L128 34 C145 34 ${145 + 160 * decay} 65 ${300 + 260 * decay} 65`} /><text x="90" y="88">ATTACCO</text><text x="500" y="88">SUSTAIN</text></g>
      {mode === 'prepare' && <text className="diagram-callout" x="360" y="306" textAnchor="middle">SPOSTA DI POCHI MILLIMETRI, NON PREMERE</text>}
    </svg>
  </DiagramFrame>
}

function Finger({ x, y, label, role, optional = false, root = false }: { x: number; y: number; label: string; role: string; optional?: boolean; root?: boolean }) {
  return <g className={`diagram-finger ${root ? 'root' : ''}`}><circle cx={x} cy={y} r="21" /><text x={x} y={y + 6}>{label}</text><text className="finger-role" x={x} y={y - 31}>{role}{optional ? ' · OPZ.' : ''}</text></g>
}

function clamp(value: number) { return Math.max(0, Math.min(1, value)) }
function smoothStep(value: number) { const t = clamp(value); return t * t * (3 - 2 * t) }
