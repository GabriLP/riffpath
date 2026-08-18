import { useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Check, Power, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { midiToFrequency, type PitchReading } from '../audio/pitch'
import type { InputDiagnostics, InputStatus } from '../audio/useGuitarInput'
import { buildTunerMeasurement, STANDARD_TUNING, type TunerMode } from '../domain/tuner'

export function TunerStudio({ status, reading, diagnostics, devices, selectedDeviceId, onSelectDevice, onStart, onStop, onClose }: {
  status: InputStatus
  reading: PitchReading | null
  diagnostics: InputDiagnostics
  devices: MediaDeviceInfo[]
  selectedDeviceId: string
  onSelectDevice: (deviceId: string) => void
  onStart: () => void
  onStop: () => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<TunerMode>('standard')
  const [referenceA, setReferenceA] = useState(() => Number(localStorage.getItem('riffpath-tuner-reference') ?? 440))
  const [samples, setSamples] = useState<PitchReading[]>([])
  const [tunedStrings, setTunedStrings] = useState<Set<number>>(new Set())
  const lastReadingRef = useRef<number | null>(null)
  const holdRef = useRef<{ id: string; since: number } | null>(null)
  const measurement = useMemo(() => buildTunerMeasurement(samples, mode, referenceA), [mode, referenceA, samples])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  useEffect(() => {
    if (!reading) return
    const key = reading.detectedAtMs ?? reading.capturedAtPerformanceMs ?? reading.frequency
    if (key === lastReadingRef.current) return
    lastReadingRef.current = key
    setSamples((previous) => [...previous.slice(-23), reading])
  }, [reading])

  useEffect(() => {
    if (!measurement?.stable || measurement.target.stringNumber === null) {
      holdRef.current = null
      return
    }
    const stringNumber = measurement.target.stringNumber
    if (measurement.status !== 'in-tune') {
      holdRef.current = null
      if (Math.abs(measurement.cents) > 8) setTunedStrings((previous) => {
        const next = new Set(previous)
        next.delete(stringNumber)
        return next
      })
      return
    }
    if (holdRef.current?.id !== measurement.target.id) {
      holdRef.current = { id: measurement.target.id, since: performance.now() }
      return
    }
    if (performance.now() - holdRef.current.since >= 520) setTunedStrings((previous) => new Set(previous).add(stringNumber))
  }, [measurement])

  const changeMode = (next: TunerMode) => {
    setMode(next)
    setSamples([])
    holdRef.current = null
  }
  const changeReference = (value: number) => {
    setReferenceA(value)
    localStorage.setItem('riffpath-tuner-reference', String(value))
    setSamples([])
  }
  const reset = () => { setSamples([]); setTunedStrings(new Set()); holdRef.current = null }
  const displayStatus = !reading ? 'silent' : measurement?.status ?? 'settling'
  const guidance = displayStatus === 'silent' ? 'Plettra una corda e lasciala risuonare'
    : displayStatus === 'settling' ? 'Tieni la nota stabile…'
      : displayStatus === 'flat' ? 'Sei basso · tendi lentamente la corda'
        : displayStatus === 'sharp' ? 'Sei alto · allenta e risali alla nota'
          : displayStatus === 'close' ? 'Ci sei quasi · movimento minimo'
            : 'Accordatura centrata'
  const cents = measurement?.cents ?? 0

  return <div className="feature-overlay tuner-overlay" role="dialog" aria-modal="true" aria-labelledby="tuner-title">
    <section className={`tuner-studio is-${displayStatus}`}>
      <header className="feature-header tuner-header">
        <div className="feature-lockup"><span><AudioLines /></span><div><small>CONTROLLO PRIMA DI SUONARE</small><h2 id="tuner-title">Accordatore di precisione</h2></div></div>
        <div className="tuner-header-state"><i /><span>{status === 'listening' ? 'INGRESSO ATTIVO' : 'INGRESSO NON ATTIVO'}</span></div>
        <button onClick={onClose} aria-label="Chiudi accordatore"><X /></button>
      </header>

      <div className="tuner-toolbar">
        <div className="tuner-modes" aria-label="Modalità accordatore">
          <button className={mode === 'standard' ? 'active' : ''} onClick={() => changeMode('standard')}><strong>Standard</strong><span>E A D G B E</span></button>
          <button className={mode === 'chromatic' ? 'active' : ''} onClick={() => changeMode('chromatic')}><strong>Cromatico</strong><span>qualsiasi nota</span></button>
        </div>
        <label className="reference-control"><span><SlidersHorizontal /> Riferimento</span><input aria-label="Frequenza del La di riferimento" type="range" min="436" max="444" step="1" value={referenceA} onChange={(event) => changeReference(Number(event.target.value))} /><strong>A4 {referenceA} Hz</strong></label>
        <button className="tuner-reset" onClick={reset}><RotateCcw /> Azzera controllo</button>
      </div>

      <div className="tuner-body">
        <section className="tuner-main" aria-live="polite">
          <PrecisionDial cents={cents} active={Boolean(reading && measurement)} />
          <div className="tuner-readout">
            <span>{measurement?.target.stringNumber ? `CORDA ${measurement.target.stringNumber}` : mode === 'chromatic' ? 'NOTA RILEVATA' : 'IN ATTESA'}</span>
            <strong>{measurement?.target.note.replace(/\d/, '') ?? '—'}<small>{measurement?.target.note.match(/\d/)?.[0] ?? ''}</small></strong>
            <div><b>{measurement ? `${cents > 0 ? '+' : ''}${cents.toFixed(1)} cent` : '— cent'}</b><i /> <b>{measurement ? `${measurement.frequency.toFixed(2)} Hz` : '— Hz'}</b></div>
          </div>
          <div className="tuner-guidance"><i /><strong>{guidance}</strong><span>{measurement?.stable ? `lettura stabile · jitter ${measurement.jitterCents.toFixed(1)} cent` : 'analizzo più finestre per evitare salti e armoniche'}</span></div>
        </section>

        <aside className="tuner-side">
          <div className="tuning-progress-head"><div><span>ACCORDATURA STANDARD</span><strong>{tunedStrings.size}/6 corde verificate</strong></div><small>±3 cent</small></div>
          <div className="string-checklist">
            {STANDARD_TUNING.map((string) => {
              const active = measurement?.target.stringNumber === string.stringNumber && mode === 'standard'
              const done = tunedStrings.has(string.stringNumber)
              return <article className={`${active ? 'active' : ''} ${done ? 'done' : ''}`} key={string.stringNumber}>
                <span>{string.stringNumber}</span><strong>{string.note}</strong><small>{midiToFrequency(string.midi, referenceA).toFixed(2)} Hz</small><i>{done ? <Check /> : active ? 'LIVE' : '—'}</i>
              </article>
            })}
          </div>
          <div className="tuner-input-panel">
            <label><span>Ingresso chitarra</span><select value={selectedDeviceId} onChange={(event) => onSelectDevice(event.target.value)}><option value="">Ingresso audio predefinito</option>{devices.map((device, index) => <option value={device.deviceId} key={device.deviceId}>{device.label || `Ingresso audio ${index + 1}`}</option>)}</select></label>
            <button className={status === 'listening' ? 'is-stop' : ''} onClick={status === 'listening' ? onStop : onStart}><Power /> {status === 'listening' ? 'Disattiva ingresso' : status === 'requesting' ? 'Attivazione…' : 'Attiva Scarlett'}</button>
            <div className="tuner-signal"><span>Livello</span><div><i style={{ transform: `scaleX(${Math.min(1, (reading?.level ?? 0) * 12)})` }} /></div><b>{diagnostics.signalQuality.label}</b></div>
          </div>
        </aside>
      </div>

      <footer className="tuner-footer"><span>Finestra accordatore <b>8192 campioni</b></span><span>Risoluzione visuale <b>0,1 cent</b></span><span>Confidenza <b>{measurement ? `${Math.round(measurement.confidence * 100)}%` : '—'}</b></span><span>Sample rate <b>{diagnostics.sampleRate ? `${diagnostics.sampleRate / 1000} kHz` : '—'}</b></span></footer>
    </section>
  </div>
}

function PrecisionDial({ cents, active }: { cents: number; active: boolean }) {
  const clamped = Math.max(-50, Math.min(50, cents))
  const angle = clamped * 1.2
  const ticks = Array.from({ length: 21 }, (_, index) => {
    const tickAngle = -60 + index * 6
    const radians = tickAngle * Math.PI / 180
    const major = index % 5 === 0
    const outer = 222
    const inner = major ? 194 : 207
    return <line className={major ? 'major' : ''} x1={300 + Math.sin(radians) * inner} y1={266 - Math.cos(radians) * inner} x2={300 + Math.sin(radians) * outer} y2={266 - Math.cos(radians) * outer} key={tickAngle} />
  })
  return <svg className={`precision-dial ${active ? 'active' : ''}`} viewBox="0 0 600 300" role="img" aria-label={`Scostamento ${cents > 0 ? 'più ' : ''}${cents.toFixed(1)} cent`}>
    <path className="dial-arc" d="M108 155 A222 222 0 0 1 492 155" />
    <g className="dial-ticks">{ticks}</g>
    <text x="88" y="181">♭</text><text x="512" y="181">♯</text><text className="dial-zero" x="300" y="31" textAnchor="middle">0</text>
    <g className="dial-needle" style={{ transform: `rotate(${angle}deg)` }}><line x1="300" y1="266" x2="300" y2="62" /><circle cx="300" cy="266" r="13" /></g>
  </svg>
}
