export type Technique = 'single-notes' | 'string-crossing' | 'alternate-picking' | 'power-chords' | 'palm-muting' | 'syncopation' | 'chords' | 'slides' | 'bends'

export type SongCatalogEntry = {
  id: string
  artist: string
  title: string
  difficulty: 1 | 2 | 3 | 4 | 5
  techniques: Technique[]
  lessonFit: string
  startSpeed: number
  confidence: 'curated' | 'estimated'
}

const entry = (artist: string, title: string, difficulty: 1 | 2 | 3 | 4 | 5, techniques: Technique[], lessonFit: string, startSpeed = 65): SongCatalogEntry => ({
  id: `${artist}-${title}`.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, ''),
  artist, title, difficulty, techniques, lessonFit, startSpeed, confidence: 'estimated',
})

export const songCatalog: SongCatalogEntry[] = [
  entry('Rage Against the Machine', 'Bombtrack', 3, ['power-chords','palm-muting','syncopation'], 'Ritmica e controllo del rumore', 55),
  entry('Rage Against the Machine', 'Killing in the Name', 3, ['power-chords','slides','syncopation'], 'Power chord e groove', 55),
  entry('Rage Against the Machine', 'Bulls on Parade', 4, ['power-chords','palm-muting','syncopation'], 'Muting e accenti', 50),
  entry('Rage Against the Machine', 'Know Your Enemy', 4, ['alternate-picking','power-chords','syncopation'], 'Precisione ritmica', 50),
  entry('Rage Against the Machine', 'Guerrilla Radio', 3, ['power-chords','palm-muting'], 'Riff compatti', 55),
  entry('Rage Against the Machine', 'Testify', 3, ['single-notes','syncopation','power-chords'], 'Sincopi essenziali', 55),
  entry('Rage Against the Machine', 'Sleep Now in the Fire', 3, ['power-chords','alternate-picking'], 'Resistenza rock', 60),
  entry('Rage Against the Machine', 'Wake Up', 3, ['power-chords','slides'], 'Spostamenti sul manico', 55),
  entry('Deep Purple', 'Smoke on the Water', 1, ['single-notes','power-chords'], 'Primo riff riconoscibile', 65),
  entry('Deep Purple', 'Black Night', 2, ['single-notes','alternate-picking'], 'Fraseggio sulla scala', 60),
  entry('Deep Purple', 'Highway Star', 4, ['alternate-picking','power-chords'], 'Velocità e resistenza', 50),
  entry('Deep Purple', 'Space Truckin’', 3, ['power-chords','syncopation'], 'Accenti rock', 60),
  entry('Deep Purple', 'Woman from Tokyo', 3, ['chords','single-notes'], 'Riff e accordi', 60),
  entry('Deep Purple', 'Burn', 5, ['alternate-picking','power-chords'], 'Tecnica avanzata', 45),
  entry('The Beatles', 'Day Tripper', 2, ['single-notes','string-crossing'], 'Cambio corda melodico', 60),
  entry('The Beatles', 'Come Together', 2, ['single-notes','slides'], 'Groove e durata delle note', 65),
  entry('The Beatles', 'Paperback Writer', 2, ['single-notes','chords'], 'Riff e transizioni', 60),
  entry('The Beatles', 'Ticket to Ride', 2, ['chords','syncopation'], 'Accordi ritmici', 60),
  entry('The Beatles', 'Helter Skelter', 3, ['power-chords','alternate-picking'], 'Energia e controllo', 55),
  entry('The Beatles', 'Back in the U.S.S.R.', 3, ['power-chords','chords'], 'Ritmica rock', 60),
  entry('The Beatles', 'Get Back', 2, ['chords','single-notes'], 'Groove essenziale', 65),
  entry('The Beatles', 'Revolution', 3, ['power-chords','bends'], 'Attacco e dinamica', 55),
  entry('Nirvana', 'Come as You Are', 1, ['single-notes','string-crossing'], 'Primi cambi di corda', 65),
  entry('Nirvana', 'Smells Like Teen Spirit', 2, ['power-chords','palm-muting'], 'Power chord e dinamica', 60),
  entry('Nirvana', 'Lithium', 2, ['power-chords','single-notes'], 'Cambio tra riff e accordi', 60),
  entry('Nirvana', 'About a Girl', 1, ['chords'], 'Primi accordi rock', 65),
  entry('Nirvana', 'In Bloom', 3, ['power-chords','bends'], 'Ritmica e fraseggio', 55),
  entry('Nirvana', 'Heart-Shaped Box', 3, ['single-notes','power-chords','bends'], 'Controllo espressivo', 55),
  entry('Nirvana', 'Breed', 3, ['power-chords','alternate-picking'], 'Resistenza e muting', 55),
  entry('Nirvana', 'School', 2, ['single-notes','bends','power-chords'], 'Riff minimale', 60),
  entry('Red Hot Chili Peppers', 'Californication', 2, ['single-notes','string-crossing'], 'Arpeggio e precisione', 60),
  entry('Red Hot Chili Peppers', 'Otherside', 2, ['single-notes','chords'], 'Melodia e accordi', 60),
  entry('Red Hot Chili Peppers', 'Can’t Stop', 4, ['single-notes','string-crossing','palm-muting'], 'Muting tra le corde', 45),
  entry('Red Hot Chili Peppers', 'Dani California', 3, ['single-notes','chords','bends'], 'Riff e fraseggio', 55),
  entry('Red Hot Chili Peppers', 'Scar Tissue', 3, ['slides','bends','string-crossing'], 'Tocco e intonazione', 55),
  entry('Red Hot Chili Peppers', 'Give It Away', 3, ['single-notes','syncopation'], 'Groove funk rock', 55),
  entry('Red Hot Chili Peppers', 'By the Way', 4, ['alternate-picking','chords'], 'Contrasto e velocità', 50),
  entry('Red Hot Chili Peppers', 'Snow (Hey Oh)', 5, ['alternate-picking','string-crossing'], 'Precisione avanzata', 40),
  entry('Parkway Drive', 'Carrion', 4, ['power-chords','palm-muting','alternate-picking'], 'Ritmica metalcore', 45),
  entry('Parkway Drive', 'Vice Grip', 4, ['power-chords','alternate-picking'], 'Riff anthemici', 50),
  entry('Parkway Drive', 'Wild Eyes', 4, ['palm-muting','power-chords'], 'Accenti e breakdown', 45),
  entry('Parkway Drive', 'Karma', 5, ['alternate-picking','palm-muting'], 'Resistenza avanzata', 40),
  entry('Parkway Drive', 'Idols and Anchors', 5, ['power-chords','alternate-picking'], 'Sincronizzazione avanzata', 40),
  entry('Parkway Drive', 'Dark Days', 4, ['power-chords','palm-muting'], 'Peso e precisione', 45),
  entry('Parkway Drive', 'Wreckage', 5, ['power-chords','palm-muting','alternate-picking'], 'Riff metalcore come progetto', 40),
  entry('Dream Theater', 'Pull Me Under', 5, ['alternate-picking','power-chords','syncopation'], 'Riff progressive e cambi di metro', 40),
  entry('Dream Theater', 'As I Am', 5, ['power-chords','palm-muting','alternate-picking'], 'Controllo ritmico progressive', 40),
  entry('Dream Theater', 'The Root of All Evil', 5, ['alternate-picking','syncopation','power-chords'], 'Strutture lunghe e precisione', 40),
  entry('Dream Theater', 'Panic Attack', 5, ['alternate-picking','string-crossing','syncopation'], 'Velocità e metri complessi', 35),
  entry('Opeth', 'Harvest', 4, ['chords','string-crossing'], 'Arpeggi clean e dinamica', 55),
  entry('Opeth', 'Windowpane', 4, ['single-notes','string-crossing','bends'], 'Tocco clean e fraseggio', 50),
  entry('Opeth', 'The Drapery Falls', 5, ['string-crossing','power-chords','syncopation'], 'Transizioni clean e heavy', 40),
  entry('Opeth', 'Ghost of Perdition', 5, ['power-chords','palm-muting','syncopation'], 'Struttura progressive death metal', 35),
  entry('The White Stripes', 'Seven Nation Army', 1, ['single-notes','slides'], 'Primissimo riff', 70),
  entry('Black Sabbath', 'Iron Man', 1, ['single-notes','power-chords'], 'Movimento sul manico', 65),
  entry('Black Sabbath', 'Paranoid', 3, ['power-chords','alternate-picking'], 'Ritmica veloce', 55),
  entry('Cream', 'Sunshine of Your Love', 2, ['single-notes','bends'], 'Riff blues rock', 60),
  entry('Judas Priest', 'Breaking the Law', 1, ['single-notes','power-chords'], 'Riff e pulsazione', 65),
  entry('Green Day', 'Brain Stew', 1, ['power-chords','palm-muting'], 'Power chord lenti', 70),
  entry('Blur', 'Song 2', 1, ['power-chords'], 'Dinamica rock', 70),
  entry('Ramones', 'Blitzkrieg Bop', 2, ['power-chords','alternate-picking'], 'Resistenza di base', 60),
  entry('The Cranberries', 'Zombie', 1, ['chords'], 'Cambio di accordi', 65),
  entry('The Clash', 'Should I Stay or Should I Go', 2, ['chords','power-chords'], 'Ritmica e pause', 60),
]

export function filterCatalog(query: string, maxDifficulty = 5, technique?: Technique) {
  const normalized = query.trim().toLocaleLowerCase('it')
  return songCatalog.filter((song) =>
    song.difficulty <= maxDifficulty
    && (!technique || song.techniques.includes(technique))
    && (!normalized || `${song.artist} ${song.title}`.toLocaleLowerCase('it').includes(normalized)),
  )
}
