import { Check, ChevronRight, Clock3, LockKeyhole, Route, X } from 'lucide-react'
import { curriculum, curriculumChapters, isUnitUnlocked, type CurriculumUnit } from '../domain/curriculum'
import { songApplicationsFor } from '../domain/curriculumSongs'

export function LearningPath({
  currentLessonId, completedIds, onSelect, onSongSelect, onClose,
}: {
  currentLessonId: string
  completedIds: Set<string>
  onSelect: (unit: CurriculumUnit) => void
  onSongSelect: (songId: string) => void
  onClose: () => void
}) {
  const completed = curriculum.filter((unit) => completedIds.has(unit.id)).length
  return (
    <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="path-title">
      <div className="path-studio">
        <header className="feature-header">
          <div className="feature-lockup"><span><Route /></span><div><small>PERCORSO ADATTIVO</small><h2 id="path-title">Dalle prime corde al tuo primo repertorio</h2></div></div>
          <div className="path-total"><strong>{completed}/{curriculum.length}</strong><span>missioni completate</span></div>
          <button onClick={onClose} aria-label="Chiudi percorso"><X /></button>
        </header>
        {curriculumChapters.map((chapter) => <section className="path-chapter" aria-labelledby={`chapter-${chapter.id}`} key={chapter.id}>
          <div className="path-intro">
            <span>{chapter.label}</span>
            <h3 id={`chapter-${chapter.id}`}>{chapter.title}</h3>
            <p>{chapter.description} Le missioni successive restano selezionabili in modalitÃ  libera: la soglia guida la progressione, non ti impedisce di suonare.</p>
          </div>
          <div className="mission-map">
            {curriculum.map((unit, index) => {
              if (unit.chapter !== chapter.id) return null
              const unlocked = isUnitUnlocked(index, completedIds)
              const done = completedIds.has(unit.id)
              const current = unit.lesson.id === currentLessonId
              return (
                <article className={`mission-node ${done ? 'done' : ''} ${current ? 'current' : ''} ${!unlocked ? 'locked' : ''}`} key={unit.id}>
                  <div className="mission-number">{done ? <Check /> : !unlocked ? <LockKeyhole /> : String(index + 1).padStart(2, '0')}</div>
                  <div className="mission-copy"><span>{unit.concept}</span><h4>{unit.title}</h4><p>{unit.skill}</p><div className="mission-song-strip">{songApplicationsFor(unit.id).map((application) => <button className={`is-${application.readiness}`} onClick={() => onSongSelect(application.song.id)} title={`${application.section} · ${application.purpose}`} key={application.song.id}><i />{application.song.title}<small>{application.readiness}</small></button>)}</div></div>
                  <div className="mission-meta"><span><Clock3 /> {unit.estimatedMinutes} min</span><span>{unit.targetAccuracy}% · ≤ {unit.targetTimingMs} ms</span>{unit.articulationTarget && <span>{unit.articulationTarget.label} ≥ {unit.articulationTarget.targetAccuracy}%</span>}</div>
                  <button onClick={() => onSelect(unit)}>
                    {current ? 'Continua' : done ? 'Ripassa' : unlocked ? 'Inizia' : 'Prova comunque'} <ChevronRight />
                  </button>
                </article>
              )
            })}
          </div>
        </section>)}
      </div>
    </div>
  )
}
