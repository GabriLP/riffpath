import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AudioLines, Cable, Check, ChevronRight, Crosshair, Gauge, X } from 'lucide-react'
import { audioTimeToPerformanceMs } from '../audio/audioTimeline'
import type { PitchReading } from '../audio/pitch'
import type { InputDiagnostics, InputStatus } from '../audio/useGuitarInput'
import { estimateCalibrationOffset } from '../domain/calibration'

export function CalibrationStudio({ status, reading, diagnostics, currentOffset, onStartInput, onSave, onClose }: {
  status: InputStatus
  reading: PitchReading | null
  diagnostics: InputDiagnostics
  currentOffset: number
  onStartInput: () => void
  onSave: (offset: number) => void
  onClose: () => void
}) {
  const [step, setStep] = useState(0)
  const [samples, setSamples] = useState<number[]>([])
  const [pulse, setPulse] = useState(0)
  const contextRef = useRef<AudioContext | null>(null)
  const intervalRef = useRef<number | null>(null)
  const lastPulseRef = useRef(0)
  const lastReadingRef = useRef(0)
  const estimate = useMemo(() => estimateCalibrationOffset(samples), [samples])
  const suggested = Math.max(-100, Math.min(250, estimate.offsetMs))

  const soundPulse = useCallback(() => {
    const context = contextRef.current
    if (!context) return
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    const targetAudioTime = context.currentTime + 0.08
    oscillator.frequency.value = 1_100
    gain.gain.setValueAtTime(0.0001, context.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.12, targetAudioTime)
    gain.gain.exponentialRampToValueAtTime(0.0001, targetAudioTime + 0.055)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(targetAudioTime)
    oscillator.stop(targetAudioTime + 0.06)
    lastPulseRef.current = audioTimeToPerformanceMs(context, targetAudioTime)
    window.setTimeout(() => setPulse((value) => value + 1), Math.max(0, lastPulseRef.current - performance.now()))
  }, [])

  const beginTiming = useCallback(async () => {
    if (status !== 'listening') return
    contextRef.current = contextRef.current ?? new AudioContext({ latencyHint: 'interactive' })
    await contextRef.current.resume()
    setSamples([])
    setStep(2)
    window.setTimeout(soundPulse, 450)
    intervalRef.current = window.setInterval(soundPulse, 1_350)
  }, [soundPulse, status])

  const recordOffset = useCallback((offset: number) => {
    if (step !== 2 || offset < -120 || offset > 500) return
    setSamples((previous) => {
      if (previous.length >= 6) return previous
      const next = [...previous, Math.round(offset)]
      if (next.length === 6) {
        if (intervalRef.current !== null) window.clearInterval(intervalRef.current)
        window.setTimeout(() => setStep(3), 240)
      }
      return next
    })
  }, [step])

  useEffect(() => {
    const capturedAt = reading?.capturedAtPerformanceMs ?? reading?.detectedAtMs
    if (step !== 2 || !reading?.onset || !capturedAt || capturedAt === lastReadingRef.current) return
    lastReadingRef.current = capturedAt
    recordOffset(capturedAt - lastPulseRef.current)
  }, [reading?.capturedAtPerformanceMs, reading?.detectedAtMs, reading?.onset, recordOffset, step])

  useEffect(() => () => {
    if (intervalRef.current !== null) window.clearInterval(intervalRef.current)
    void contextRef.current?.close()
  }, [])

  return (
    <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="calibration-title">
      <section className="calibration-studio">
        <header className="feature-header">
          <div className="feature-lockup"><span><Gauge /></span><div><small>SETUP GUIDATO</small><h2 id="calibration-title">Calibrazione ingresso</h2></div></div>
          <button onClick={onClose} aria-label="Chiudi calibrazione"><X /></button>
        </header>
        <div className="calibration-progress">{['Collega', 'Segnale', 'Timing', 'Risultato'].map((label, index) => <div className={index <= step ? 'active' : ''} key={label}><i>{index < step ? <Check /> : index + 1}</i><span>{label}</span></div>)}</div>
        <div className="calibration-body">
          {step === 0 && <CalibrationStep icon={<Cable />} kicker="01 · CATENA AUDIO" title="Chitarra → Scarlett → RiffPath" copy="Collega la chitarra all’ingresso INST, disattiva il direct monitor e parti con il gain basso. Il segnale deve essere pulito, senza clipping."><div className="hardware-chain"><span>CHITARRA</span><i /><span>SCARLETT</span><i /><span>RIFFPATH</span></div><button className="primary-action" onClick={() => setStep(1)}>Ho collegato tutto <ChevronRight /></button></CalibrationStep>}
          {step === 1 && <CalibrationStep icon={<AudioLines />} kicker="02 · LIVELLO" title="Suona forte come faresti davvero" copy="Plettra più volte la sesta corda. Il livello ideale resta nella zona verde e non raggiunge il bordo arancione."><div className="signal-test"><div className="signal-meter"><i style={{ width: `${Math.min(100, (reading?.level ?? 0) * 420)}%` }} /></div><strong>{reading ? reading.note : 'Nessun segnale'}</strong><span>{status === 'listening' ? `ingresso attivo · ${diagnostics.sampleRate / 1_000} kHz` : 'attiva prima l’ingresso'}</span></div>{status !== 'listening' && <button className="secondary-action" onClick={onStartInput}>Attiva ingresso</button>}<button className="primary-action" disabled={status !== 'listening'} onClick={beginTiming}>Segnale verificato <ChevronRight /></button></CalibrationStep>}
          {step === 2 && <CalibrationStep icon={<Crosshair />} kicker="03 · TIMING REALE" title="Plettra quando senti e vedi l’impulso" copy="Servono sei pennate. Ogni campione usa il timestamp catturato dal motore audio: non ci sono valori simulati."><div className="calibration-pulse flash" key={pulse}><i /><strong>{samples.length}/6</strong><span>campioni acquisiti</span></div><div className="timing-live"><span>ultimo campione</span><strong>{samples.length ? `${samples.at(-1)! > 0 ? '+' : ''}${samples.at(-1)} ms` : 'in attesa'}</strong></div></CalibrationStep>}
          {step === 3 && <CalibrationStep icon={<Check />} kicker="04 · RISULTATO" title="Il sistema ora conosce la tua catena" copy="La stima usa la mediana e scarta automaticamente i campioni anomali. Include la tua risposta naturale, quindi potrà essere raffinata con la pratica."><div className="calibration-result"><span>OFFSET CONSIGLIATO</span><strong>{suggested > 0 ? '+' : ''}{suggested} ms</strong><small>jitter {estimate.jitterMs} ms · {estimate.accepted.length} campioni validi · precedente {currentOffset > 0 ? '+' : ''}{currentOffset} ms</small></div><div className="timing-diagnostics"><span><b>{diagnostics.cadenceMs || '—'} ms</b> cadenza</span><span><b>{diagnostics.analysisLatencyMs || '—'} ms</b> analisi</span><span><b>{diagnostics.droppedWindows}</b> finestre saltate</span></div><button className="primary-action" onClick={() => onSave(suggested)}>Salva calibrazione <Check /></button></CalibrationStep>}
        </div>
      </section>
    </div>
  )
}

function CalibrationStep({ icon, kicker, title, copy, children }: { icon: React.ReactNode; kicker: string; title: string; copy: string; children: React.ReactNode }) {
  return <div className="calibration-step"><span className="calibration-icon">{icon}</span><div className="calibration-copy"><span className="eyebrow">{kicker}</span><h3>{title}</h3><p>{copy}</p>{children}</div></div>
}
