export const GUITAR_TECHNIQUES = ['normal', 'palm-mute', 'hammer-on', 'pull-off', 'slide', 'bend', 'vibrato'] as const
export type GuitarTechnique = typeof GUITAR_TECHNIQUES[number]

export const techniqueCopy: Record<GuitarTechnique, { label: string; tab: string; action: string }> = {
  normal: { label: 'Normale', tab: '', action: 'Plettra normalmente e lascia vibrare la nota.' },
  'palm-mute': { label: 'Palm mute', tab: 'PM', action: 'Appoggia appena il palmo vicino al ponte e accorcia il sustain.' },
  'hammer-on': { label: 'Hammer-on', tab: 'h', action: 'Fai suonare la nota con un colpo deciso del dito, senza riplettrare.' },
  'pull-off': { label: 'Pull-off', tab: 'p', action: 'Sfila il dito lateralmente mantenendo viva la nota inferiore.' },
  slide: { label: 'Slide', tab: '/', action: 'Mantieni la pressione e scivola fino al tasto indicato.' },
  bend: { label: 'Bend', tab: 'b', action: 'Spingi la corda lateralmente fino all’intonazione bersaglio.' },
  vibrato: { label: 'Vibrato', tab: '~', action: 'Oscilla lentamente il dito attorno all’intonazione centrale.' },
}

export function techniqueOf(value?: GuitarTechnique) { return techniqueCopy[value ?? 'normal'] }
