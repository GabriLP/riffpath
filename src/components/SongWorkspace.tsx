import { Activity, ChevronRight, Gauge, Import, Music2, SlidersHorizontal, Sparkles, Target, X } from 'lucide-react'
import type { Lesson } from '../domain/lesson'
import type { PersonalLesson } from '../domain/personalLessons'
import type { SessionReportData } from '../domain/sessionAnalytics'
import { buildSongProjects } from '../domain/songPractice'
import { tonePresets } from '../domain/tone'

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

function time(seconds: number) { return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` }
