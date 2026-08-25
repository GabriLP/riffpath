import { useEffect, useMemo, useState } from 'react'
import { Cable, CheckCircle2, Gauge, LoaderCircle, Music2, ScanSearch, ShieldAlert, SlidersHorizontal } from 'lucide-react'
import { calibrateToneRig, createToneRig, validateToneRig, type ToneCalibration, type ToneRig, type ToneRigMode } from '../domain/toneRig'

export function ToneMatchPanel({ onApply }: { onApply?: (rig: ToneRig, mode: ToneRigMode) => void }) {
  const platformLabel = window.riffPath?.platform === 'linux' ? 'LINUX X64' : 'WINDOWS X64'
  const [artist, setArtist] = useState('Rage Against the Machine')
  const [title, setTitle] = useState('Bulls on Parade')
  const [mode, setMode] = useState<ToneRigMode>('auto')
  const [pickup, setPickup] = useState<ToneCalibration['pickup']>('bridge')
  const [inputDb, setInputDb] = useState(-18)
  const [plugins, setPlugins] = useState<VstPluginDescriptor[]>([])
  const [scan, setScan] = useState<Vst3ScanUpdate | null>(null)
  const [scanError, setScanError] = useState<string | null>(null)
  const baseRig = useMemo(() => createToneRig({ songId: `${artist}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), artist, title, curated: /rage against|nirvana|black sabbath|red hot chili peppers/i.test(artist) }), [artist, title])
  const rig = useMemo(() => calibrateToneRig(baseRig, { pickup, measuredInputDb: inputDb, eqTiltDb: 0, outputCorrectionDb: 0 }), [baseRig, inputDb, pickup])
  const validation = validateToneRig(rig)

  useEffect(() => window.riffPath?.onVst3ScanProgress(setScan), [])
  const scanVst = async () => {
    if (!window.riffPath) return
    setScanError(null)
    try { setPlugins(await window.riffPath.scanVst3()) } catch (cause) { setScanError(cause instanceof Error ? cause.message : 'Scansione VST3 non riuscita.') }
  }

  return <section className="tone-match-panel">
    <header><div><span className="eyebrow"><Music2 /> TONE MATCH · TONERIG V1</span><strong>Pedaliera del brano</strong><small>Approssimazione sonora esplicita; nessuna dichiarazione non verificata sul gear originale.</small></div><b>{Math.round(rig.confidence * 100)}%</b></header>
    <div className="tone-match-identity"><label><span>Artista</span><input value={artist} onChange={(event) => setArtist(event.target.value)} /></label><label><span>Brano</span><input value={title} onChange={(event) => setTitle(event.target.value)} /></label><label><span>Controllo</span><select value={mode} onChange={(event) => setMode(event.target.value as ToneRigMode)}><option value="auto">Auto · automazioni brano</option><option value="perform">Perform · pedale MIDI CC11</option></select></label></div>
    <div className="tone-rig-chain" aria-label="Catena effetti ToneRig">{rig.modules.filter((module) => module.enabled).map((module, index, enabled) => <div key={module.id}><span>{module.type.toUpperCase()}</span><small>{module.id}</small>{index < enabled.length - 1 && <i />}</div>)}</div>
    <div className="tone-calibration"><SlidersHorizontal /><label><span>Pickup</span><select value={pickup} onChange={(event) => setPickup(event.target.value as ToneCalibration['pickup'])}><option value="bridge">Ponte</option><option value="middle">Centrale</option><option value="neck">Manico</option><option value="unknown">Da scegliere</option></select></label><label><span>Livello frase dry · {inputDb} dB</span><input type="range" min="-40" max="-6" value={inputDb} onChange={(event) => setInputDb(Number(event.target.value))} /></label></div>
    <div className="tone-match-actions"><button disabled={!validation.valid} onClick={() => onApply?.(rig, mode)}><CheckCircle2 /> Applica al monitoring</button><span>{rig.automation.length ? `${rig.automation.length} automazioni · ${mode === 'auto' ? 'clock audio' : 'MIDI expression'}` : 'Rig statico'}</span></div>
    <div className="vst3-beta"><div><span className="eyebrow"><Cable /> VST3 BETA · {platformLabel}</span><strong>Plugin installati dall’utente</strong><small>La scansione è isolata. Finché un effetto non supera il probe mono→stereo e il test latenza, resta disponibile solo come candidato offline.</small></div><button onClick={() => void scanVst()} disabled={scan?.status === 'scanning'}>{scan?.status === 'scanning' ? <LoaderCircle className="spin" /> : <ScanSearch />} Scansiona VST3</button></div>
    {scan && <div className="vst-scan-progress"><Gauge /><span>{scan.status === 'completed' ? 'Scansione completata' : `${scan.scanned}/${scan.total || '?'} · ${scan.pluginName || 'directory standard'}`}</span>{scan.status === 'scanning' && <button onClick={() => void window.riffPath?.cancelVst3Scan(scan.id)}>Annulla</button>}</div>}
    {plugins.map((plugin) => <article className="vst-plugin-row" key={`${plugin.binaryId}:${plugin.classId}`}><Cable /><div><strong>{plugin.name}</strong><small>{plugin.vendor || 'Vendor non indicato'} · {plugin.version || 'versione n/d'} · {plugin.architecture}</small></div><span className={plugin.liveCompatible ? 'live' : 'offline'}>{plugin.liveCompatible ? 'LIVE' : plugin.status === 'failed' ? 'FALLITO' : 'DA PROVARE'}</span>{plugin.failure && <small><ShieldAlert /> {plugin.failure}</small>}</article>)}
    {scanError && <p className="tone-scan-error"><ShieldAlert /> {scanError}</p>}
  </section>
}
