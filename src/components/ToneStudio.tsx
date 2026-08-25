import { AudioLines, CheckCircle2, FlaskConical, Headphones, Power, Route, ShieldAlert, Speaker, SlidersHorizontal, X } from 'lucide-react'
import { useMemo } from 'react'
import type { AudioBackend, AudioPerformanceProfile, InputDiagnostics, InputSourceMode, InputStatus } from '../audio/useGuitarInput'
import { tonePresets, type TonePresetId } from '../domain/tone'
import { assessAudioHealth } from '../domain/audioHealth'
import type { InputChannelMode } from '../audio/inputChannel'
import { runVirtualLab } from '../domain/virtualLab'
import { ToneMatchPanel } from './ToneMatchPanel'
import type { ToneRig, ToneRigMode } from '../domain/toneRig'

type Props = {
  status: InputStatus
  diagnostics: InputDiagnostics
  inputDevices: MediaDeviceInfo[]
  outputDevices: MediaDeviceInfo[]
  selectedInputDeviceId: string
  selectedOutputDeviceId: string
  monitoringEnabled: boolean
  preset: TonePresetId
  volume: number
  noiseReduction: number
  inputChannelMode: InputChannelMode
  inputSourceMode: InputSourceMode
  performanceProfile: AudioPerformanceProfile
  audioBackend: AudioBackend
  asioDrivers: string[]
  selectedAsioDriver: string
  asioError: string | null
  onSelectInput: (id: string) => void
  onSelectOutput: (id: string) => void | Promise<void>
  onStart: () => void
  onStop: () => void
  onToggleMonitoring: (enabled: boolean) => void
  onPreset: (preset: TonePresetId) => void
  onVolume: (volume: number) => void
  onNoiseReduction: (value: number) => void
  onToneRig: (rig: ToneRig, mode: ToneRigMode) => void
  onInputChannel: (mode: InputChannelMode) => void
  onPerformanceProfile: (profile: AudioPerformanceProfile) => void
  onAudioBackend: (backend: AudioBackend) => void
  onAsioDriver: (driver: string) => void
  onAsioControlPanel: () => void | Promise<boolean | undefined>
  onStartVirtual: () => void
  onTestOutput: () => void | Promise<void>
  onClose: () => void
}

export function ToneStudio(props: Props) {
  const isLinux = window.riffPath?.platform === 'linux'
  const nativeBackendLabel = isLinux ? 'PipeWire nativo' : 'ASIO nativo'
  const latency = props.diagnostics.monitoringLatencyMs
  const latencyClass = latency === null ? 'unknown' : latency <= 12 ? 'good' : latency <= 22 ? 'ok' : 'high'
  const selectedInput = props.inputDevices.find((device) => device.deviceId === props.selectedInputDeviceId)
  const selectedOutput = props.outputDevices.find((device) => device.deviceId === props.selectedOutputDeviceId)
  const splitDeviceRoute = props.audioBackend !== 'asio' && Boolean(selectedInput?.groupId && selectedOutput?.groupId && selectedInput.groupId !== selectedOutput.groupId)
  const health = assessAudioHealth({
    monitoringLatencyMs: latency,
    profile: props.performanceProfile,
    splitDeviceRoute,
    sampleRate: props.diagnostics.sampleRate,
    inputSampleRate: props.diagnostics.inputSampleRate,
    droppedWindows: props.diagnostics.droppedWindows,
  })
  const labReport = useMemo(() => runVirtualLab(), [])
  return <div className="feature-overlay tone-overlay" role="dialog" aria-modal="true" aria-label="Suono chitarra">
    <section className="tone-studio">
      <header className="tone-header">
        <div><span className="eyebrow"><SlidersHorizontal size={13} /> LIVE TONE</span><h2>Il tuo suono, senza sporcare l'analisi.</h2><p>Il segnale dry viene valutato separatamente; amp ed effetti arrivano solo alle cuffie.</p></div>
        <button onClick={props.onClose} aria-label="Chiudi"><X /></button>
      </header>

      <div className="tone-safety"><ShieldAlert /><div><strong>Scarlett Direct Monitor: OFF</strong><span>Altrimenti sentirai insieme il segnale pulito hardware e quello elaborato da RiffPath.</span></div></div>

      <div className="tone-body">
        <section className="tone-routing">
          <span className="eyebrow"><Route size={12} /> ROUTING {props.inputSourceMode === 'virtual' && <b>· VIRTUAL LAB</b>}</span>
          <label><span>Motore audio</span><select value={props.audioBackend} onChange={(event) => props.onAudioBackend(event.target.value as AudioBackend)}><option value="asio" disabled={!props.asioDrivers.length}>{nativeBackendLabel}</option><option value="wasapi">{isLinux ? 'Web Audio / PipeWire' : 'WASAPI / FiiO'}</option></select></label>
          {props.audioBackend === 'asio'
            ? <label><span>Driver ASIO</span><select value={props.selectedAsioDriver} onChange={(event) => props.onAsioDriver(event.target.value)}>{props.asioDrivers.map((driver) => <option value={driver} key={driver}>{driver}</option>)}</select></label>
            : <label><span>Ingresso</span><select value={props.selectedInputDeviceId} onChange={(event) => props.onSelectInput(event.target.value)}><option value="">Predefinito</option>{props.inputDevices.map((device) => <option value={device.deviceId} key={device.deviceId}>{device.label || 'Ingresso audio'}</option>)}</select></label>}
          <label><span>Canale della chitarra</span><select value={props.inputChannelMode} onChange={(event) => props.onInputChannel(event.target.value as InputChannelMode)}><option value="auto">Automatico</option><option value="1">Input 1 / microfono</option><option value="2" disabled={props.status === 'listening' && props.diagnostics.availableInputChannels < 2}>Input 2 / instrument</option></select></label>
          {props.status === 'listening' && <div className="channel-meter" aria-label="Livelli degli ingressi"><ChannelLevel channel={1} level={props.diagnostics.channelLevels[0]} active={props.diagnostics.activeInputChannel === 1} /><ChannelLevel channel={2} level={props.diagnostics.channelLevels[1]} active={props.diagnostics.activeInputChannel === 2} unavailable={props.diagnostics.availableInputChannels < 2} /></div>}
          {props.audioBackend === 'asio' ? <div className="asio-output-lock"><Headphones /><div><span>USCITA ASIO</span><b>Scarlett Output 1–2</b><small>Il FiiO richiede il fallback WASAPI.</small></div></div> : <><label><span>Uscita cuffie</span><select value={props.selectedOutputDeviceId} onChange={(event) => void props.onSelectOutput(event.target.value)}><option value="">Predefinita Windows</option>{props.outputDevices.map((device) => <option value={device.deviceId} key={device.deviceId}>{device.label || 'Uscita audio'}</option>)}</select></label><label><span>Priorità audio</span><select value={props.performanceProfile} onChange={(event) => props.onPerformanceProfile(event.target.value as AudioPerformanceProfile)}><option value="low-latency">Ultra bassa latenza</option><option value="compatible">Più compatibile</option></select></label><button className="output-test" onClick={() => void props.onTestOutput()}><Speaker /> Test uscita 440 Hz</button></>}
          {props.audioBackend === 'asio' && <button className="output-test" onClick={() => void props.onAsioControlPanel()}><SlidersHorizontal /> Pannello Focusrite ASIO</button>}
          {props.asioError && <div className="asio-error">{props.asioError}</div>}
          <div className="signal-split" aria-label="Percorsi audio separati">
            <div><b>SCARLETT / DRY</b><i /></div>
            <div className="split-path"><span>ANALISI</span><small>pitch · timing · accordi</small></div>
            <div className="split-path accent"><span>TONE</span><small>gate · amp · cabinet · FX</small></div>
          </div>
          <div className={`latency-card is-${latencyClass}`}>
            <span>Salute percorso · {health.label}</span><strong>{latency === null ? '—' : `${latency.toFixed(1)} ms`}</strong>
            <div className="latency-breakdown"><i>IN <b>{props.diagnostics.deviceLatencyMs ?? '—'} ms</b></i><i>GRAPH <b>{props.diagnostics.renderQuantumMs || '—'} ms</b></i><i>OUT <b>{Math.round((props.diagnostics.baseLatencyMs + props.diagnostics.outputLatencyMs) * 10) / 10 || '—'} ms</b></i></div>
            <small>{props.diagnostics.audioBackend === 'asio' ? 'ASIO NATIVO' : props.diagnostics.audioBackend === 'wasapi-shared' ? 'WASAPI condiviso' : 'Web Audio'} · {splitDeviceRoute ? 'percorso Scarlett → FiiO' : 'percorso singolo'} · score {health.score}</small>
            <p>{health.recommendations[0]}</p>
          </div>
        </section>

        <section className="tone-rack">
          <div className="tone-rack-top"><span className="eyebrow"><AudioLines size={12} /> AMP / FX</span><b>{tonePresets[props.preset].label}</b></div>
          <div className="preset-grid">{(Object.keys(tonePresets) as TonePresetId[]).map((id) => {
            const item = tonePresets[id]
            return <button className={props.preset === id ? 'active' : ''} onClick={() => props.onPreset(id)} key={id}><span>{item.label}</span><strong>{item.character}</strong><div>{Array.from({ length: 7 }, (_, index) => <i className={index < Math.round(item.drive / 2.2) + 1 ? 'on' : ''} key={index} />)}</div></button>
          })}</div>
          <div className="rack-chain"><span>GATE</span><i /><span>PREAMP</span><i /><span>CAB</span><i /><span>ROOM / DELAY</span><i /><span>LIMITER</span></div>
          <label className="tone-volume"><span>Volume cuffie <b>{Math.round(props.volume / .85 * 100)}%</b></span><input type="range" min="0" max="0.85" step="0.01" value={props.volume} onChange={(event) => props.onVolume(Number(event.target.value))} /></label>
          {props.audioBackend === 'asio' && <label className="tone-volume"><span>Riduzione fruscio <b>{Math.round(props.noiseReduction * 100)}%</b></span><input type="range" min="0" max="1" step="0.05" value={props.noiseReduction} onChange={(event) => props.onNoiseReduction(Number(event.target.value))} /><small>Expander adattivo sul solo ascolto; non altera note o timing.</small></label>}
          <button className={`monitor-arm ${props.monitoringEnabled ? 'armed' : ''}`} disabled={props.status !== 'listening'} onClick={() => props.onToggleMonitoring(!props.monitoringEnabled)}><Power /><span>{props.monitoringEnabled ? 'MONITOR EFFETTI ATTIVO' : 'ATTIVA MONITOR EFFETTI'}</span></button>
          {props.inputSourceMode === 'virtual' && <div className={`virtual-report ${labReport.passed === labReport.total ? 'passed' : 'failed'}`}><CheckCircle2 /><div><span>AUTO TEST</span><strong>{labReport.passed}/{labReport.total} controlli superati</strong><small>7 pitch E2–E4 · soglie · rumore · timing</small></div></div>}
          {props.status !== 'listening' && <div className="tone-start-actions"><button className="tone-start" onClick={props.onStart}><Headphones /> Collega ingresso</button><button className="virtual-start" onClick={props.onStartVirtual}><FlaskConical /> Prova riff virtuale</button></div>}
          {props.status === 'listening' && <button className="tone-stop" onClick={props.onStop}>Disconnetti ingresso</button>}
          <p>Parti con volume basso. Se usi il FiiO K3, selezionalo qui oppure impostalo come uscita predefinita di Windows.</p>
        </section>
      </div>
      <ToneMatchPanel onApply={props.onToneRig} />
    </section>
  </div>
}

function ChannelLevel({ channel, level, active, unavailable = false }: { channel: 1 | 2; level: number; active: boolean; unavailable?: boolean }) {
  return <div className={`${active ? 'active' : ''} ${unavailable ? 'unavailable' : ''}`}><span>IN {channel}{active ? ' · USATO' : ''}</span><i><b style={{ width: `${Math.min(100, level * 500)}%` }} /></i></div>
}
