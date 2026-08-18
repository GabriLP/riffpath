import { ArrowRight, BrainCircuit, CalendarDays, Clock3, Crosshair, Flame, Library, Music2, SlidersHorizontal, Sparkles, TrendingUp, Upload, WandSparkles, X } from 'lucide-react'
import type { CoachPlan } from '../domain/coachEngine'

export function TodayPanel({ plan, onStartLesson, onOpenSong, onImport, onTone, onClose }: { plan: CoachPlan; onStartLesson: () => void; onOpenSong: () => void; onImport: () => void; onTone: () => void; onClose: () => void }) {
  return <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="today-title"><section className="today-studio">
    <button className="feature-close" onClick={onClose} aria-label="Chiudi piano di oggi"><X /></button>
    <header className="today-hero"><div><span><CalendarDays /> PIANO DI OGGI · {plan.dateKey}</span><h2 id="today-title">Non scegliere.<br />Inizia a suonare.</h2><p>{plan.reason}</p></div><div className="today-target"><span>MISSIONE</span><strong>{plan.minutes}</strong><i>MIN</i><small>obiettivo {plan.targetAccuracy}%</small></div></header>
    <section className={`coach-decision is-${plan.decision.kind}`} aria-label="Decisione del coach">
      <div className="coach-decision-copy"><span><BrainCircuit /></span><div><small>{plan.decision.label}</small><strong>{plan.lessonTitle}</strong><p>{plan.decision.evidence}</p></div></div>
      <dl>
        <CoachDatum label="Precisione" value={formatMetric(plan.skillEvidence.accuracy, '%')} />
        <CoachDatum label="Timing" value={formatMetric(plan.skillEvidence.timingMs, ' ms')} />
        <CoachDatum label="Tentativi" value={String(plan.skillEvidence.attempts)} />
        <CoachDatum label="Trend" value={trendLabel(plan.skillEvidence.trend)} icon={<TrendingUp />} />
      </dl>
      <span className={`coach-confidence is-${plan.skillEvidence.confidence}`}>{plan.skillEvidence.confidence === 'new' ? 'NUOVO PROFILO' : plan.skillEvidence.confidence === 'emerging' ? 'STIMA IN CRESCITA' : 'PROFILO AFFIDABILE'}</span>
      {plan.drill && <div className="coach-drill-brief"><WandSparkles /><div><small>MICRO-RIFF GENERATO</small><strong>{plan.drill.weakCount} punt{plan.drill.weakCount === 1 ? 'o' : 'i'} debole{plan.drill.weakCount === 1 ? '' : 'i'} con contesto</strong><p>{plan.drill.summary}</p></div><span>{plan.drill.lesson.adaptation?.repeats ?? 3}×</span></div>}
    </section>
    <div className="today-sequence">{plan.blocks.map((block, index) => <article key={block.kind}><span className="sequence-number">0{index + 1}</span><div><small>{block.kind === 'warmup' ? 'RISCALDAMENTO' : block.kind === 'skill' ? 'TECNICA' : 'BRANO / BOSS'}</small><h3>{block.title}</h3><p>{block.detail}</p></div><strong><Clock3 /> {block.minutes} min</strong></article>)}</div>
    <div className="boss-card"><div className="boss-mark"><Flame /></div><div><span>BOSS DEL GIORNO</span><h3>{plan.song.title}</h3><p>{plan.song.artist} · difficoltà {plan.song.difficulty}/5 · partenza al {plan.targetSpeed}%</p></div><div className="boss-skills"><span><Crosshair /> {plan.song.lessonFit}</span><span><Music2 /> file personale o sorgente autorizzata</span></div><button onClick={onOpenSong}>Prepara il brano <ArrowRight /></button></div>
    <section className="free-play-strip"><div><span>MODALITÀ LIBERA</span><strong>La didattica consiglia, non blocca.</strong><p>Apri qualsiasi missione personale, importa un brano o prepara subito il suono.</p></div><button onClick={onOpenSong}><Library /> Le mie canzoni</button><button onClick={onImport}><Upload /> Importa</button><button onClick={onTone}><SlidersHorizontal /> Suono</button></section>
    <footer className="today-actions"><span><Sparkles /> Il coach aggiornerà il piano dopo il report.</span><button className="primary-action" onClick={onStartLesson}>Inizia la sessione <ArrowRight /></button></footer>
  </section></div>
}

function CoachDatum({ label, value, icon }: { label: string; value: string; icon?: React.ReactNode }) {
  return <div><dt>{icon}{label}</dt><dd>{value}</dd></div>
}

function formatMetric(value: number | null, suffix: string) {
  return value === null ? '—' : `${value}${suffix}`
}

function trendLabel(trend: CoachPlan['skillEvidence']['trend']) {
  return trend === 'up' ? 'in salita' : trend === 'down' ? 'da recuperare' : trend === 'steady' ? 'stabile' : 'da misurare'
}
