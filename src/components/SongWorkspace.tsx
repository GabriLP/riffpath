import { Activity, ChevronRight, Gauge, Import, Music2, SlidersHorizontal, Sparkles, Target, X } from 'lucide-react'
import type { Lesson } from '../domain/lesson'
import type { PersonalLesson } from '../domain/personalLessons'
import type { SessionReportData } from '../domain/sessionAnalytics'
import { buildSongProjects, type SongProject } from '../domain/songPractice'
import { tonePresets } from '../domain/tone'
import { evaluatePassport, repertoireManifests, songLearningFlow, type PassportAttempt } from '../domain/repertoirePassport'

export function SongWorkspace({ lessons, reports, onOpen, onImport, onClose }: {
  lessons: PersonalLesson[]
  reports: SessionReportData[]
  onOpen: (lesson: Lesson) => void
  onImport: () => void
  onClose: () => void
}) {
  const projects = buildSongProjects(lessons, reports)
  return <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="songs-title">
    <section className="song-workspace">
      <header className="feature-header">
        <div className="feature-lockup"><span><Music2 /></span><div><small>FREE PLAY · SONG LAB</small><h2 id="songs-title">I tuoi brani</h2></div></div>
        <div className="song-workspace-count"><strong>{projects.length}</strong><span>progetti locali</span></div>
        <button onClick={onClose} aria-label="Chiudi studio brano"><X /></button>
      </header>
      <div className="song-workspace-intro">
        <div><span><Sparkles /> NESSUN BLOCCO DIDATTICO</span><h3>Scegli una sezione e suona subito.</h3><p>Il coach osserva precisione e timing, conserva velocità e loop, poi mette davanti la parte che offre il miglior prossimo passo.</p></div>
        <button onClick={onImport}><Import /> Importa un brano</button>
      </div>
      <div className="song-project-deck">
        {!projects.length ? <div className="song-workspace-empty"><Music2 /><strong>Ancora nessun brano personale</strong><span>Puoi usare MP3, WAV, FLAC, OGG o M4A.</span><button onClick={onImport}>Importa il primo brano</button></div> : projects.map((project) => <article className="song-project" key={project.id}>
          <div className="song-project-heading"><div><small>PROGETTO · {project.sourceName}</small><h3>{project.title}</h3></div><dl><div><dt>Sezioni</dt><dd>{project.sections.length}</dd></div><div><dt>Provate</dt><dd>{project.attemptedSections}/{project.sections.length}</dd></div><div><dt>Precisione</dt><dd>{project.averageAccuracy === null ? '—' : `${project.averageAccuracy}%`}</dd></div></dl></div>
          <PassportSummary project={project} reports={reports} />
          <div className="song-scope-selector" aria-label={`ModalitÃ  di pratica per ${project.title}`}>
            <div><span className="eyebrow">SCEGLI IL FORMATO</span><strong>Dal riff al brano intero</strong><small>Il brano completo non richiede di aver superato le sezioni.</small></div>
            <button className="song-full-option" onClick={() => onOpen(project.fullLesson)}><Music2 /><span><b>Brano completo</b><small>{project.fullLesson.notes.length} eventi Â· {project.fullLesson.bpm} BPM</small></span><ChevronRight /></button>
          </div>
          <div className="song-section-heading"><span>SEZIONI DIDATTICHE</span><small>Scegli un riff, intro, strofa o ritornello</small></div>
          <div className="song-section-track">
            {project.sections.map(({ lesson }) => {
              const report = [...reports].reverse().find((item) => item.lessonId === lesson.id)
              const recommended = lesson.id === project.recommendedLessonId
              return <button className={recommended ? 'recommended' : ''} onClick={() => onOpen(lesson)} key={lesson.id}>
                <span>{recommended ? <Target /> : <Activity />}{lesson.sourceSection?.name ?? lesson.title}</span>
                <strong>{lesson.sourceSection ? time(lesson.sourceSection.startSeconds) : `${lesson.bpm} BPM`}</strong>
                <small>{report ? `${report.accuracy}% · ${report.recommendedSpeed}%` : 'Nuova'}</small>
                <i>{lesson.tone ? <><SlidersHorizontal /> {tonePresets[lesson.tone.preset].label}</> : <><Gauge /> Clean</>}</i>
                <ChevronRight />
              </button>
            })}
          </div>
          <button className="song-project-cta" onClick={() => onOpen(project.sections.find((item) => item.lesson.id === project.recommendedLessonId)!.lesson)}><Target /> {project.attemptedSections ? 'Continua dal punto consigliato' : 'Inizia dal primo estratto'} <ChevronRight /></button>
        </article>)}
      </div>
    </section>
  </div>
}

function PassportSummary({ project, reports }: { project: SongProject; reports: SessionReportData[] }) {
  const haystack = normalize(`${project.title} ${project.sourceName}`)
  const manifest = repertoireManifests.find((candidate) => haystack.includes(normalize(candidate.title)))
  if (!manifest) return <div className="repertoire-passport estimated"><div><span>PASSAPORTO · STIMATO</span><strong>Percorso generato dall’analisi</strong><small>Identità, tecniche e sezioni vanno confermate prima di assegnare badge completi.</small></div><b>STIMATO</b></div>
  const attempts: PassportAttempt[] = reports.flatMap((report) => {
    const section = project.sections.find((item) => item.lesson.id === report.lessonId)?.lesson
    const full = report.lessonId === project.fullLesson.id
    if (!section && !full) return []
    const kind = section?.sourceSection?.kind
    const scope: PassportAttempt['scope'] = full ? 'full-song' : kind === 'riff' ? 'riff' : 'section'
    const manifestSection = manifest.sections.find((item) => item.kind === kind) || manifest.sections.find((item) => item.requiredForAccompaniment)
    return [{ id: `${report.lessonId}:${report.completedAt}`, songId: manifest.songId, scope, sectionId: manifestSection?.id, tempoPercent: Math.max(50, report.recommendedSpeed - (report.recommendation === 'advance' ? 5 : 0)), accuracy: report.accuracy / 100, timingMs: report.timingAverageMs, articulation: report.articulationAccuracy === null ? undefined : report.articulationAccuracy / 100, memoryMode: false, completeTake: true, passed: report.recommendation === 'advance', at: Date.parse(report.completedAt) }]
  })
  const passport = evaluatePassport(manifest, attempts); const next = songLearningFlow(manifest)[Math.min(passport.achieved.length + 2, 6)]
  return <div className="repertoire-passport"><div><span>REPERTOIRE PASSPORT · {manifest.tuning.toUpperCase()}</span><strong>{passport.highest ? `Livello raggiunto: ${passport.highest}` : 'Prima milestone: riff'}</strong><small>Prossimo passo · {next.label}</small></div><div className="passport-stamps">{manifest.milestones.map((level) => <i className={passport.achieved.includes(level) ? 'earned' : ''} key={level}>{level === 'accompaniment' ? 'ACCOMP.' : level.replace('-', ' ')}</i>)}</div></div>
}

function time(seconds: number) { return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` }
function normalize(value: string) { return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() }
