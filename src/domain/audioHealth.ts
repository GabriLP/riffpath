export type AudioHealthGrade = 'excellent' | 'good' | 'high' | 'unknown'

export type AudioHealth = {
  grade: AudioHealthGrade
  score: number
  label: string
  recommendations: string[]
}

export function assessAudioHealth({
  monitoringLatencyMs,
  profile,
  splitDeviceRoute,
  sampleRate,
  inputSampleRate,
  droppedWindows,
}: {
  monitoringLatencyMs: number | null
  profile: 'low-latency' | 'compatible'
  splitDeviceRoute: boolean
  sampleRate: number
  inputSampleRate: number | null
  droppedWindows: number
}): AudioHealth {
  if (monitoringLatencyMs === null) {
    return { grade: 'unknown', score: 0, label: 'Da misurare', recommendations: ['Collega l’ingresso per misurare il percorso reale.'] }
  }

  let score = 100
  if (monitoringLatencyMs > 12) score -= Math.min(48, Math.round((monitoringLatencyMs - 12) * 2.2))
  if (splitDeviceRoute) score -= 10
  if (inputSampleRate && sampleRate && inputSampleRate !== sampleRate) score -= 8
  if (droppedWindows) score -= Math.min(22, Math.ceil(droppedWindows / 4))
  if (profile === 'compatible') score -= 4
  score = Math.max(0, score)

  const grade: AudioHealthGrade = score >= 85 ? 'excellent' : score >= 62 ? 'good' : 'high'
  const recommendations: string[] = []
  if (monitoringLatencyMs > 18 && profile !== 'low-latency') recommendations.push('Attiva la modalità ultra bassa latenza.')
  if (splitDeviceRoute) recommendations.push('Scarlett → FiiO funziona, ma le cuffie sulla Scarlett riducono ancora la latenza.')
  if (inputSampleRate && sampleRate && inputSampleRate !== sampleRate) recommendations.push(`Allinea Windows a ${sampleRate / 1000} kHz per evitare ricampionamento.`)
  if (droppedWindows > 8) recommendations.push('Chiudi app audio pesanti o usa la modalità compatibile.')
  if (!recommendations.length) recommendations.push('Percorso stabile: puoi usare amp ed effetti in tempo reale.')

  return {
    grade,
    score,
    label: grade === 'excellent' ? 'Pronto per suonare' : grade === 'good' ? 'Utilizzabile' : 'Da ottimizzare',
    recommendations,
  }
}
