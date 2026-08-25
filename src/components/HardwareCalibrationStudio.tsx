import { useState } from 'react'
import { AlertTriangle, Cable, Check, Gauge, Play, RotateCcw, X } from 'lucide-react'
import type { InputStatus } from '../audio/useGuitarInput'

type LoopbackResult = NonNullable<Awaited<ReturnType<NonNullable<Window['riffPath']>['runAsioLoopback']>>>

export function HardwareCalibrationStudio({ status, driver, inputChannel, onRun, onSave, onClose, onRestartInput }: {
  status: InputStatus
  driver: string
  inputChannel: 1 | 2
  onRun: () => Promise<LoopbackResult>
  onSave: (result: LoopbackResult) => void
  onClose: () => void
  onRestartInput: () => void
}) {
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<LoopbackResult | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    setRunning(true)
    setError(null)
    setResult(null)
    try {
      setResult(await onRun())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Loopback non riuscito.')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="hardware-calibration-title">
      <section className="calibration-studio hardware-calibration-studio">
        <header className="feature-header">
          <div className="feature-lockup"><span><Gauge /></span><div><small>CALIBRAZIONE STRUMENTALE</small><h2 id="hardware-calibration-title">Loopback hardware</h2></div></div>
          <button onClick={onClose} aria-label="Chiudi calibrazione"><X /></button>
        </header>
        <div className="calibration-body">
          <div className="calibration-step">
            <span className="calibration-icon"><Cable /></span>
            <div className="calibration-copy">
              <span className="eyebrow">SCARLETT · OUTPUT 1 → INPUT {inputChannel}</span>
              <h3>Misuriamo la catena, non la tua reazione</h3>
              <p>Il test invia otto impulsi dall’uscita Left e misura il ritorno ASIO. Abbassa il volume, disattiva Direct Monitor e non suonare la chitarra durante il test.</p>
              <div className="hardware-chain"><span>OUTPUT LEFT</span><i /><span>JACK</span><i /><span>INPUT {inputChannel}</span></div>
              <small className="hardware-calibration-meta">{driver} · ASIO · 48 kHz · ingresso {status === 'listening' ? 'attivo' : 'pronto'}</small>
              <small className="hardware-calibration-meta">RiffPath separa la latenza dâ€™ingresso misurata da quella dellâ€™uscita realmente usata dal brano o dal metronomo.</small>
              {!result && <button className="primary-action" onClick={() => void run()} disabled={running}><Play />{running ? 'Misuro la latenza…' : 'Avvia loopback'}</button>}
            </div>
          </div>
          {running && <div className="hardware-calibration-running"><i /><strong>Ascolto il ritorno dell’impulso</strong><span>Non toccare cavo o controlli.</span></div>}
          {error && <div className="hardware-calibration-error"><AlertTriangle /><span>{error}</span></div>}
          {result && <div className={`hardware-calibration-result ${result.passed ? 'passed' : 'failed'}`}>
            <span className="calibration-icon">{result.passed ? <Check /> : <AlertTriangle />}</span>
            <div><span className="eyebrow">{result.passed ? 'MISURA STABILE' : 'MISURA DA RIPETERE'}</span><h3>{result.passed ? `${result.offsetMs.toFixed(1)} ms di percorso` : 'Il ritorno non è abbastanza stabile'}</h3><p>{result.detectedCount}/{result.pulseCount} impulsi rilevati · jitter {result.jitterMs.toFixed(1)} ms · buffer {result.bufferMs.toFixed(1)} ms</p></div>
            <div className="hardware-calibration-actions"><button className="secondary-action" onClick={() => void run()}><RotateCcw /> Ripeti</button>{result.passed && <button className="primary-action" onClick={() => { onSave(result); onRestartInput(); onClose() }}><Check /> Usa nel punteggio</button>}</div>
          </div>}
        </div>
      </section>
    </div>
  )
}
