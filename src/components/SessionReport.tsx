import { ArrowRight, CheckCircle2, Clock3, RotateCcw, Sparkles, Target, TrendingUp, X } from 'lucide-react'
import type { SessionReportData } from '../domain/sessionAnalytics'
import type { MasteryChecks } from '../domain/curriculum'

export function SessionReport({ report, hasNext, nextLabel = 'Prossima missione', mastery, onRetry, onNext, onClose }: {
  report: SessionReportData
  hasNext: boolean
  nextLabel?: string
  mastery?: { checks: MasteryChecks; targetAccuracy: number; targetTimingMs: number; articulationLabel?: string; articulationTarget?: number }
  onRetry: () => void
  onNext: () => void
  onClose: () => void
}) {
  const recommendation = report.recommendation === 'advance' ? 'AVANZA' : report.recommendation === 'repeat' ? 'CONSOLIDA' : 'RALLENTA'
  return (
    <div className="feature-overlay" role="dialog" aria-modal="true" aria-labelledby="report-title">
      <section className="report-studio">
        <button className="feature-close" onClick={onClose} aria-label="Chiudi report"><X /></button>
        <div className="report-grade"><span>{report.adaptationKind === 'weak-spot' ? 'MICRO-RIFF COMPLETATO' : 'SESSIONE COMPLETA'}</span><strong>{report.accuracy}</strong><i>%</i></div>
        <div className="report-copy"><span className="eyebrow">VERDETTO · {recommendation}</span><h2 id="report-title">{report.headline}</h2><p>{report.adaptationKind === 'weak-spot'
          ? 'Questo micro-riff ripara il punto debole. Per sbloccare la lezione successiva devi completare di nuovo la missione intera.'
          : `${report.lessonTitle} · il motore adatta automaticamente il prossimo tentativo ai risultati ottenuti.`}</p></div>
        <div className="report-grid">
          <ReportMetric icon={<Target />} value={`${report.accuracy}%`} label="note centrate" />
          <ReportMetric icon={<Clock3 />} value={`${report.timingAverageMs} ms`} label="errore medio" />
          <ReportMetric icon={<CheckCircle2 />} value={String(report.perfect)} label="timing perfetti" />
          <ReportMetric icon={<TrendingUp />} value={`${report.teacherAssessment?.prescription.speed ?? report.recommendedSpeed}%`} label="velocità consigliata" accent />
        </div>
        {report.articulationLabel && <div className="articulation-report">
          <div><span className="eyebrow">ARTICOLAZIONE · {report.articulationLabel}</span><strong>{report.articulationAccuracy ?? 0}%</strong><small>{report.articulationMeasured} attacchi misurati</small></div>
          <dl><div><dt>durata media</dt><dd>{report.durationAverageMs ?? 0} ms</dd></div><div><dt>decadimento</dt><dd>{report.decayAverageDb ?? 0} dB</dd></div><div><dt>variazione attacco</dt><dd>{report.attackVariationPercent ?? 0}%</dd></div></dl>
        </div>}
        {mastery && <MasteryPanel mastery={mastery} />}
        {report.teacherAssessment && <TeacherPanel assessment={report.teacherAssessment} />}
        <div className="timing-breakdown">
          <div><span>ANTICIPO</span><strong>{report.early}</strong></div><i />
          <div><span>PERFETTE</span><strong>{report.perfect}</strong></div><i />
          <div><span>RITARDO</span><strong>{report.late}</strong></div><i />
          <div><span>NOTE ERRATE</span><strong>{report.wrongPitch}</strong></div>
          <i />
          <div><span>ATTACCHI EXTRA</span><strong>{report.extraAttacks ?? 0}</strong></div>
        </div>
        <div className="report-actions">
          <button className="secondary-action" onClick={onRetry}><RotateCcw /> Ripeti a {report.teacherAssessment?.prescription.speed ?? report.recommendedSpeed}%</button>
          {hasNext && <button className="primary-action" onClick={onNext}>{nextLabel} <ArrowRight /></button>}
          {!hasNext && <button className="primary-action" onClick={onClose}>Torna alla sessione <ArrowRight /></button>}
        </div>
      </section>
    </div>
  )
}

function MasteryPanel({ mastery }: { mastery: NonNullable<Parameters<typeof SessionReport>[0]['mastery']> }) {
  const rows = [
    { label: `Precisione · obiettivo ${mastery.targetAccuracy}%`, passed: mastery.checks.accuracy },
    { label: `Timing medio · obiettivo ≤ ${mastery.targetTimingMs} ms`, passed: mastery.checks.timing },
    ...(mastery.articulationLabel && mastery.articulationTarget !== undefined
      ? [{ label: `${mastery.articulationLabel} · obiettivo ${mastery.articulationTarget}%`, passed: mastery.checks.articulation }]
      : []),
  ]
  return <section className={`mastery-panel ${mastery.checks.mastered ? 'is-complete' : ''}`} aria-label="Criteri di sblocco">
    <div><span className="eyebrow">CRITERI DI MISSIONE</span><strong>{mastery.checks.mastered ? 'Missione superata' : 'Puoi continuare, ma questa missione resta da consolidare'}</strong></div>
    <ul>{rows.map((row) => <li key={row.label} className={row.passed ? 'passed' : 'pending'}><i>{row.passed ? '✓' : '·'}</i><span>{row.label}</span><b>{row.passed ? 'OK' : 'DA RIPETERE'}</b></li>)}</ul>
  </section>
}

function TeacherPanel({ assessment }: { assessment: NonNullable<SessionReportData['teacherAssessment']> }) {
  const { primary, prescription } = assessment
  return <section className="teacher-report">
    <div className="teacher-report-head"><Sparkles /><div><span>TUTOR · UNA PRIORITÀ</span><strong>{primary?.label ?? 'Esecuzione stabile'}</strong></div><i>{assessment.repeatedPattern ? 'SCHEMA RICORRENTE' : assessment.trend === 'improving' ? 'IN MIGLIORAMENTO' : 'NUOVO DATO'}</i></div>
    <p>{assessment.message}</p>
    {primary && <div className="teacher-reason"><span>POSSIBILE CAUSA</span><strong>{primary.likelyCause}</strong></div>}
    <div className="teacher-prescription">
      <div><span>ESERCIZIO</span><strong>{prescription.repetitions}× · {prescription.mode} · {prescription.speed}%</strong></div>
      {prescription.loop && <div><span>LOOP</span><strong>beat {prescription.loop.start}–{prescription.loop.end}</strong></div>}
      <div><span>SUPERATO QUANDO</span><strong>{prescription.successCriterion}</strong></div>
    </div>
  </section>
}

function ReportMetric({ icon, value, label, accent = false }: { icon: React.ReactNode; value: string; label: string; accent?: boolean }) {
  return <div className={`report-metric ${accent ? 'accent' : ''}`}><span>{icon}</span><strong>{value}</strong><small>{label}</small></div>
}
