import { useEffect, useRef, useState, type ClipboardEvent, type MouseEvent } from 'react'
import { Check, Clipboard, ImagePlus, Trash2, X } from 'lucide-react'
import type { ReferenceTabSource } from '../analysis/referenceTab'
import { tabFromScreenshotMarks, type ScreenshotTabMark } from '../domain/screenshotTab'

export function ScreenshotTabImporter({ bpm, bars, onImport, onClose }: {
  bpm: number
  bars: number
  onImport: (source: ReferenceTabSource) => void
  onClose: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const fretRef = useRef<HTMLInputElement>(null)
  const [imageUrl, setImageUrl] = useState<string | null>(null)
  const [imageName, setImageName] = useState('Screenshot tablatura')
  const [marks, setMarks] = useState<ScreenshotTabMark[]>([])
  const [pending, setPending] = useState<{ x: number; string: number } | null>(null)
  const [fret, setFret] = useState('0')

  useEffect(() => () => { if (imageUrl) URL.revokeObjectURL(imageUrl) }, [imageUrl])
  useEffect(() => { if (pending) fretRef.current?.focus() }, [pending])

  const loadImage = (file: File) => {
    if (!file.type.startsWith('image/')) return
    if (imageUrl) URL.revokeObjectURL(imageUrl)
    setImageUrl(URL.createObjectURL(file))
    setImageName(file.name.replace(/\.[^.]+$/, '') || 'Screenshot tablatura')
    setMarks([])
    setPending(null)
  }

  const onPaste = (event: ClipboardEvent<HTMLDivElement>) => {
    const file = [...event.clipboardData.files].find((item) => item.type.startsWith('image/'))
    if (file) { event.preventDefault(); loadImage(file) }
  }

  const pickPosition = (event: MouseEvent<HTMLDivElement>) => {
    if (!imageUrl || (event.target as HTMLElement).closest('button')) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width))
    const string = Math.max(1, Math.min(6, Math.floor((event.clientY - bounds.top) / bounds.height * 6) + 1))
    setPending({ x, string })
    setFret('0')
  }

  const addMark = () => {
    if (!pending) return
    const parsed = Math.max(0, Math.min(30, Number(fret)))
    if (!Number.isFinite(parsed)) return
    setMarks((previous) => [...previous, { id: crypto.randomUUID(), ...pending, fret: Math.round(parsed) }])
    setPending(null)
  }

  const finish = () => {
    const tab = tabFromScreenshotMarks(marks, bars, bpm, imageName)
    if (!tab.notes.length) return
    onImport({ name: `${imageName} · ricalco controllato`, tab })
    onClose()
  }

  return (
    <section className="screenshot-tab-importer" onPaste={onPaste} tabIndex={0} aria-label="Ricalca una tablatura da screenshot">
      <header><div><span className="eyebrow">RICALCO LOCALE</span><strong>Trasforma ciò che vedi in note controllabili</strong></div><button onClick={onClose} aria-label="Chiudi ricalco"><X /></button></header>
      {!imageUrl ? <button className="screenshot-drop" onClick={() => inputRef.current?.click()}><ImagePlus /><strong>Incolla o scegli uno screenshot</strong><span>Ritaglia soltanto le sei righe della tablatura. Nessuna immagine lascia il PC.</span><small><Clipboard /> CTRL+V funziona direttamente qui</small></button> : <>
        <div className="screenshot-stage" onClick={pickPosition}>
          <img src={imageUrl} alt="Tablatura da ricalcare" />
          <div className="screenshot-string-grid" aria-hidden="true">{[1, 2, 3, 4, 5, 6].map((string) => <i key={string}><span>{string}</span></i>)}</div>
          {marks.map((mark) => <button className="screenshot-mark" style={{ left: `${mark.x * 100}%`, top: `${((mark.string - .5) / 6) * 100}%` }} onClick={(event) => { event.stopPropagation(); setMarks((previous) => previous.filter((item) => item.id !== mark.id)) }} title="Rimuovi nota" key={mark.id}>{mark.fret}</button>)}
        </div>
        <div className="screenshot-trace-controls">
          <div><strong>{marks.length} note ricalcate</strong><span>Clicca il numero visibile sulla relativa corda</span></div>
          {pending ? <label><span>Corda {pending.string} · tasto</span><input ref={fretRef} type="number" min="0" max="30" value={fret} onChange={(event) => setFret(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') addMark() }} /><button onClick={addMark}><Check /> Aggiungi</button></label> : <span className="trace-awaiting">Scegli una nota nell’immagine</span>}
          <button className="clear-trace" onClick={() => setMarks([])} disabled={!marks.length}><Trash2 /> Azzera</button>
        </div>
        <button className="import-traced-tab" onClick={finish} disabled={!marks.length}><Check /> Usa come fonte di confronto</button>
      </>}
      <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) loadImage(file); event.target.value = '' }} hidden />
    </section>
  )
}
