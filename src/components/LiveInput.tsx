import { AudioLines, Cable, CircleStop, Mic2 } from 'lucide-react'
import type { InputDiagnostics, InputStatus } from '../audio/useGuitarInput'
import { midiToNote, type PitchReading } from '../audio/pitch'
import type { PolyphonicReading } from '../audio/polyphonicPitch'
import { evaluateArticulation, type ArticulationEvent, type ArticulationTarget } from '../domain/articulation'
import { chordMatches, chordRequirements, isChordTarget, roleLabel } from '../domain/chord'
import type { LessonNote } from '../domain/lesson'

type Props = {
  status: InputStatus
  reading: PitchReading | null
  chordReading: PolyphonicReading | null
  articulation: ArticulationEvent | null
  articulationTarget?: ArticulationTarget
  diagnostics: InputDiagnostics
  target: LessonNote
  devices: MediaDeviceInfo[]
  selectedDeviceId: string
  onSelectDevice: (deviceId: string) => void
  onStart: () => void
  onStop: () => void
  onSimulate: () => void
}

export function LiveInput({
  status,
  reading,
  chordReading,
  articulation,
  articulationTarget,
  diagnostics,
  target,
  devices,
  selectedDeviceId,
  onSelectDevice,
  onStart,
  onStop,
  onSimulate,
}: Props) {
  const listening = status === 'listening'
  const playedMidis = chordReading?.pitches.map((pitch) => pitch.midi) ?? []
  const chordTarget = isChordTarget(target)
  const chordMatch = chordTarget && chordMatches(target, playedMidis)
  const chordComponents = chordRequirements(target, playedMidis).map((requirement) => ({
    key: `${requirement.kind}-${requirement.value}`,
    label: roleLabel(requirement.role),
    note: requirement.kind === 'midi' ? midiToNote(requirement.value) : pitchClassName(requirement.value),
    present: requirement.present,
  }))
  const match = chordTarget ? chordMatch : reading?.midi === target.midi
  const articulationMatch = articulation && articulationTarget ? evaluateArticulation(articulation, articulationTarget) : null
  const signalStatus = chordTarget && chordReading ? 'good' : diagnostics.signalQuality.status
  const signalLabel = chordTarget && chordReading ? 'Forma stabile' : diagnostics.signalQuality.label

  return (
    <aside className={`live-input ${match ? 'has-match' : ''}`}>
      <div className="input-topline">
        <span className={`status-light ${listening ? 'on' : ''}`} />
        <span>{listening ? 'Ingresso attivo' : 'Ingresso non attivo'}</span>
        <AudioLines size={16} aria-hidden="true" />
      </div>

      {listening && (
        <div className={`signal-health is-${signalStatus}`} title={diagnostics.signalQuality.hint}>
          <span><i />{signalLabel}</span>
          <b>{Math.round(diagnostics.signalQuality.level * 100)}%</b>
        </div>
      )}

      <div className="pitch-readout">
        <span className="eyebrow">{chordTarget ? 'FORMA RILEVATA' : 'STAI SUONANDO'}</span>
        <strong className={chordTarget ? 'chord-note-readout' : ''}>{chordTarget ? chordReading?.pitches.slice(0, 4).map((pitch) => pitch.note).join(' + ') || '—' : reading?.note ?? '—'}</strong>
        <span>{chordTarget ? chordReading ? `${chordReading.pitches.length} componenti · ${chordMatch ? `${target.chordName ?? 'accordo'} completo` : 'completa la forma'}` : 'In attesa dell’accordo' : reading ? `${reading.frequency.toFixed(1)} Hz` : 'In attesa del segnale'}</span>
      </div>

      {chordTarget ? (
        <div className="chord-components" aria-label="Componenti richieste">
          {chordComponents.map((component) => <span className={component.present ? 'is-present' : ''} key={component.key}><i />{component.label} <b>{component.note}</b></span>)}
        </div>
      ) : (
        <div className="tuning-meter" aria-label="Precisione accordatura">
          <span>♭</span>
          <div className="meter-track">
            <i style={{ left: `${50 + Math.max(-45, Math.min(45, reading?.cents ?? 0))}%` }} />
          </div>
          <span>♯</span>
        </div>
      )}

      <div className={`articulation-live ${articulationMatch === true ? 'is-good' : articulationMatch === false ? 'is-off' : ''}`} aria-live="polite">
        <div><span className="eyebrow">ULTIMO ATTACCO</span><b>{articulationTarget?.label ?? 'articolazione libera'}</b></div>
        {articulation ? <><strong>{Math.round(articulation.durationMs)}<small> ms</small></strong><div className="articulation-details"><span>{Math.round(articulation.sustainRatio * 100)}% sustain</span><span>{articulation.decayDb.toFixed(1)} dB</span></div></> : <><strong>—</strong><div className="articulation-details"><span>durata</span><span>decadimento</span></div></>}
      </div>

      <label className="device-field">
        <span><Cable size={14} /> Dispositivo</span>
        <select value={selectedDeviceId} onChange={(event) => onSelectDevice(event.target.value)}>
          <option value="">Ingresso audio predefinito</option>
          {devices.map((device, index) => (
            <option value={device.deviceId} key={device.deviceId}>
              {device.label || `Ingresso audio ${index + 1}`}
            </option>
          ))}
        </select>
      </label>

      {listening ? (
        <button className="input-button stop" onClick={onStop}>
          <CircleStop size={17} /> Ferma ascolto
        </button>
      ) : (
        <button className="input-button" onClick={onStart} disabled={status === 'requesting'}>
          <Mic2 size={17} /> {status === 'requesting' ? 'Connessione…' : 'Attiva chitarra'}
        </button>
      )}

      <button className="simulate-button" onClick={onSimulate}>
        Simula nota corretta
        <kbd>↵</kbd>
      </button>

      {(status === 'denied' || status === 'error') && (
        <p className="input-error">
          {status === 'denied'
            ? 'Permesso microfono negato. Abilitalo nelle impostazioni di Windows.'
            : 'Non riesco ad aprire l’ingresso audio.'}
        </p>
      )}
    </aside>
  )
}

function pitchClassName(pitchClass: number) {
  return ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((pitchClass % 12) + 12) % 12]
}
