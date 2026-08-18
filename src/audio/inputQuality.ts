export type InputQualityStatus = 'silent' | 'weak' | 'good' | 'hot' | 'unstable'

export type InputQualitySample = {
  level: number
  confidence: number | null
}

export type InputQuality = {
  status: InputQualityStatus
  label: string
  hint: string
  level: number
  voicedRatio: number
}

export function assessInputQuality(samples: InputQualitySample[]): InputQuality {
  if (!samples.length) return result('silent', 0, 0)
  const levels = samples.map((sample) => Math.max(0, sample.level))
  const level = percentile(levels, .8)
  const audible = samples.filter((sample) => sample.level >= .008)
  const voicedRatio = audible.length
    ? audible.filter((sample) => (sample.confidence ?? 0) >= .72).length / audible.length
    : 0

  if (level < .008) return result('silent', level, voicedRatio)
  if (level >= .62) return result('hot', level, voicedRatio)
  if (level < .035) return result('weak', level, voicedRatio)
  if (audible.length >= 8 && voicedRatio < .35) return result('unstable', level, voicedRatio)
  return result('good', level, voicedRatio)
}

function result(status: InputQualityStatus, level: number, voicedRatio: number): InputQuality {
  const copy: Record<InputQualityStatus, [string, string]> = {
    silent: ['Nessun segnale', 'Plettra una corda o controlla ingresso e gain.'],
    weak: ['Segnale debole', 'Alza leggermente il gain senza arrivare al rosso.'],
    good: ['Segnale pulito', 'Livello adatto al riconoscimento.'],
    hot: ['Segnale troppo alto', 'Abbassa il gain per evitare clipping e falsi attacchi.'],
    unstable: ['Pitch instabile', 'Isola una corda e riduci rumore o risonanze.'],
  }
  return { status, label: copy[status][0], hint: copy[status][1], level, voicedRatio }
}

function percentile(values: number[], position: number) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * position))] ?? 0
}
