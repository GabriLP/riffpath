import { songCatalog, type SongCatalogEntry } from './songCatalog'

export type CurriculumSongApplication = {
  song: SongCatalogEntry
  section: string
  purpose: string
  readiness: 'ora' | 'prossimo' | 'obiettivo'
}

type SongLink = [artist: string, title: string, section: string, purpose: string, readiness: CurriculumSongApplication['readiness']]

const applications: Record<string, SongLink[]> = {
  'open-string-pulse': [
    ['The White Stripes', 'Seven Nation Army', 'riff principale', 'Pulsazione e note lunghe', 'ora'],
    ['Green Day', 'Brain Stew', 'intro', 'Colpi larghi e regolari', 'ora'],
    ['Black Sabbath', 'Iron Man', 'riff principale', 'Attacchi sul battito', 'prossimo'],
  ],
  'left-hand-steps': [
    ['Deep Purple', 'Smoke on the Water', 'riff iniziale', 'Primi spostamenti tra tasti', 'ora'],
    ['The White Stripes', 'Seven Nation Army', 'riff principale', 'Dita vicine al manico', 'ora'],
    ['Black Sabbath', 'Iron Man', 'frase iniziale', 'Controllo di note lunghe', 'prossimo'],
  ],
  'string-crossing': [
    ['Nirvana', 'Come as You Are', 'riff iniziale', 'Passaggio pulito tra due corde', 'ora'],
    ['The Beatles', 'Day Tripper', 'riff principale', 'Cambio corda melodico', 'prossimo'],
    ['Red Hot Chili Peppers', 'Otherside', 'intro', 'Corde adiacenti e sustain', 'prossimo'],
  ],
  'alternate-picking': [
    ['The Beatles', 'Day Tripper', 'riff principale', 'Pennate piccole e continue', 'ora'],
    ['Red Hot Chili Peppers', 'Californication', 'intro', 'Regolarità tra corde', 'prossimo'],
    ['Deep Purple', 'Highway Star', 'riff', 'Velocità come obiettivo', 'obiettivo'],
  ],
  'power-chord-roots': [
    ['Nirvana', 'Smells Like Teen Spirit', 'riff principale', 'Forma mobile e dinamica', 'ora'],
    ['Green Day', 'Brain Stew', 'intro', 'Spostamenti lenti e precisi', 'ora'],
    ['Judas Priest', 'Breaking the Law', 'riff principale', 'Power chord compatti', 'prossimo'],
  ],
  'palm-mute-grid': [
    ['Judas Priest', 'Breaking the Law', 'strofa', 'Muting regolare', 'ora'],
    ['Rage Against the Machine', 'Bombtrack', 'intro', 'Muting e accenti', 'prossimo'],
    ['Parkway Drive', 'Carrion', 'riff', 'Controllo metal ritmico', 'obiettivo'],
  ],
  'open-chord-change': [
    ['Nirvana', 'About a Girl', 'strofa', 'Cambi aperti dentro un brano', 'ora'],
    ['The Cranberries', 'Zombie', 'strofa', 'Accordi aperti e pulsazione', 'ora'],
    ['Nirvana', 'Lithium', 'strofa', 'Cambi e dinamica', 'prossimo'],
  ],
  'four-chord-loop': [
    ['The Cranberries', 'Zombie', 'progressione', 'Quattro accordi ciclici', 'ora'],
    ['Red Hot Chili Peppers', 'Otherside', 'strofa', 'Progressione e basso', 'prossimo'],
    ['Opeth', 'Harvest', 'sezione acustica', 'Accordi come obiettivo', 'obiettivo'],
  ],
  'steady-strumming': [
    ['Ramones', 'Blitzkrieg Bop', 'strofa', 'Mano destra costante', 'ora'],
    ['The Clash', 'Should I Stay or Should I Go', 'strofa', 'Quarti rock e pause', 'ora'],
    ['Nirvana', 'About a Girl', 'ritornello', 'Accordi senza fermare la mano', 'prossimo'],
  ],
  'eighth-note-strumming': [
    ['Blur', 'Song 2', 'ritornello', 'Ottavi energici', 'ora'],
    ['Nirvana', 'Smells Like Teen Spirit', 'ritornello', 'Ottavi e dinamica', 'prossimo'],
    ['The Beatles', 'Back in the U.S.S.R.', 'strofa', 'Continuità della pennata', 'prossimo'],
  ],
  'open-chord-arpeggio': [
    ['Red Hot Chili Peppers', 'Californication', 'intro', 'Note separate e sustain', 'ora'],
    ['Red Hot Chili Peppers', 'Scar Tissue', 'strofa', 'Arpeggio e controllo', 'prossimo'],
    ['Opeth', 'Windowpane', 'intro', 'Arpeggio come obiettivo', 'obiettivo'],
  ],
  'syncopated-power-groove': [
    ['Rage Against the Machine', 'Killing in the Name', 'riff principale', 'Sincopi e power chord', 'ora'],
    ['Rage Against the Machine', 'Bombtrack', 'riff principale', 'Accenti tra i battiti', 'prossimo'],
    ['Dream Theater', 'Pull Me Under', 'riff', 'Metriche avanzate come obiettivo', 'obiettivo'],
  ],
  'slide-control': [
    ['Nirvana', 'Come as You Are', 'riff iniziale', 'Slide brevi dentro una frase lenta', 'ora'],
    ['The Beatles', 'Come Together', 'riff di basso adattato', 'Arrivi precisi e note lunghe', 'ora'],
    ['Rage Against the Machine', 'Killing in the Name', 'riff principale', 'Slide dentro un groove pesante', 'prossimo'],
  ],
  'hammer-on-control': [
    ['Deep Purple', 'Black Night', 'riff principale', 'Legati dentro una frase pentatonica', 'ora'],
    ['Red Hot Chili Peppers', 'Californication', 'intro', 'Attacchi leggeri e note collegate', 'prossimo'],
    ['Black Sabbath', 'Paranoid', 'intro', 'Legati a velocitÃ  crescente', 'obiettivo'],
  ],
  'pull-off-control': [
    ['Cream', 'Sunshine of Your Love', 'riff principale', 'Frase discendente e controllo del dito', 'ora'],
    ['Red Hot Chili Peppers', 'Dani California', 'riff', 'Legati in un contesto rock', 'prossimo'],
    ['Opeth', 'Windowpane', 'frasi melodiche', 'Legato espressivo come obiettivo', 'obiettivo'],
  ],
  'minor-pentatonic-box': [
    ['Deep Purple', 'Smoke on the Water', 'riff iniziale', 'Riconosci le note della mappa', 'ora'],
    ['Cream', 'Sunshine of Your Love', 'riff principale', 'Pentatonica trasformata in musica', 'ora'],
    ['Deep Purple', 'Black Night', 'riff principale', 'Muoversi nella scala con fluiditÃ ', 'prossimo'],
  ],
  'bend-target': [
    ['Nirvana', 'School', 'riff e fraseggio', 'Primo bend riconoscibile', 'ora'],
    ['Red Hot Chili Peppers', 'Scar Tissue', 'frasi di chitarra', 'Intonazione e tocco', 'prossimo'],
    ['Deep Purple', 'Highway Star', 'assolo', 'Bend veloci come obiettivo', 'obiettivo'],
  ],
  'vibrato-control': [
    ['Black Sabbath', 'Iron Man', 'note lunghe del riff', 'Sustain e vibrato lento', 'ora'],
    ['Red Hot Chili Peppers', 'Scar Tissue', 'frasi di chitarra', 'Vibrato musicale e misurato', 'prossimo'],
    ['Opeth', 'Windowpane', 'lead', 'Controllo espressivo come obiettivo', 'obiettivo'],
  ],
  'rests-and-muting': [
    ['Blur', 'Song 2', 'ritornello', 'Stop netti e ripartenze', 'ora'],
    ['Nirvana', 'Smells Like Teen Spirit', 'riff principale', 'Pause, muting e dinamica', 'ora'],
    ['Rage Against the Machine', 'Killing in the Name', 'riff principale', 'Silenzi dentro il groove', 'prossimo'],
  ],
  'mixed-technique-riff': [
    ['Black Sabbath', 'Paranoid', 'riff principale', 'Resistenza e frase completa', 'ora'],
    ['Rage Against the Machine', 'Bombtrack', 'riff principale', 'Tecniche unite in un groove', 'prossimo'],
    ['Dream Theater', 'Pull Me Under', 'riff', 'Precisione progressive come obiettivo', 'obiettivo'],
  ],
}

export function songApplicationsFor(unitId: string): CurriculumSongApplication[] {
  return (applications[unitId] ?? []).flatMap(([artist, title, section, purpose, readiness]) => {
    const song = songCatalog.find((candidate) => candidate.artist === artist && candidate.title === title)
    return song ? [{ song, section, purpose, readiness }] : []
  })
}
