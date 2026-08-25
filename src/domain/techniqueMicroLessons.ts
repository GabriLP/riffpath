import type { GuitarSkill } from './repertoirePassport'

export type TechniqueMicroLesson = {
  id: string
  skill: GuitarSkill
  title: string
  why: string
  setup: string[]
  drill: { instruction: string; repetitions: number; startTempoPercent: number }
  pass: { accuracy: number; timingMs: number; articulation?: number }
}

const lesson = (skill: GuitarSkill, title: string, why: string, setup: string[], instruction: string, repetitions = 3): TechniqueMicroLesson => ({ id: `lesson:${skill}`, skill, title, why, setup, drill: { instruction, repetitions, startTempoPercent: 60 }, pass: { accuracy: .82, timingMs: 150, articulation: ['string-muting', 'dynamics', 'accents', 'wah-control', 'whammy-control'].includes(skill) ? .78 : undefined } })

export const techniqueMicroLessons: TechniqueMicroLesson[] = [
  lesson('single-notes', 'Una nota pulita alla volta', 'Rende leggibile il riff prima della velocità.', ['Pollice rilassato', 'Dito vicino al tasto'], 'Quattro note, pausa, controllo del rumore.'),
  lesson('string-crossing', 'Cambio corda economico', 'Riduce movimenti e corde colpite per errore.', ['Plettro inclinato di pochi gradi'], 'Alterna due corde senza aumentare il volume.'),
  lesson('alternate-picking', 'Pennata alternata stabile', 'Costruisce velocità senza irrigidire l’avambraccio.', ['Down-up continuo', 'Movimento dal polso'], 'Otto sedicesimi e una pausa di respiro.'),
  lesson('power-chords', 'Power chord compatti', 'Dà peso al brano mantenendo intonazione e muting.', ['Indice sulla fondamentale', 'Corde inattive silenziate'], 'Sposta la forma tra tre posizioni.'),
  lesson('palm-muting', 'Palm mute controllato', 'Separa attacco, sustain e peso ritmico.', ['Palmo vicino al ponte'], 'Alterna due battute mute e due aperte.'),
  lesson('syncopation', 'Accenti fuori dal battere', 'Fa sentire il groove invece di inseguire le note.', ['Conta sedicesimi ad alta voce'], 'Suona soltanto gli accenti del riff.'),
  lesson('chords', 'Cambi di accordo senza vuoti', 'Mantiene il flusso armonico del brano.', ['Prepara il dito guida'], 'Due accordi, quattro battute, nessuna fermata.'),
  lesson('slides', 'Slide intonato', 'Collega posizioni senza perdere durata e destinazione.', ['Pressione costante', 'Occhi sul tasto di arrivo'], 'Parti e arriva esattamente sul click.'),
  lesson('bends', 'Bend verso una nota reale', 'Evita bending calanti o eccessivi.', ['Sostegno di due dita', 'Polso in rotazione'], 'Ascolta la nota target, poi raggiungila col bend.'),
  lesson('downpicking', 'Downpicking resistente', 'Mantiene l’attacco uniforme nei riff serrati.', ['Presa leggera', 'Punta del plettro corta'], 'Due battute attive e una di recupero.'),
  lesson('string-muting', 'Silenzio tra le corde', 'Nei riff funk e metal il rumore è parte della precisione.', ['Mano destra sulle corde basse', 'Indice sulle corde alte'], 'Suona il riff e valuta anche gli spazi.'),
  lesson('dynamics', 'Contrasto intenzionale', 'Rende riconoscibili strofa e ritornello.', ['Volume dal tocco, non dal master'], 'Ripeti piano, medio, forte senza accelerare.'),
  lesson('accents', 'Accenti senza tensione', 'Porta il riff nella pulsazione giusta.', ['Colpo più deciso, gesto non più ampio'], 'Accenta una nota ogni quattro, poi lo schema del brano.'),
  lesson('endurance', 'Resistenza senza irrigidirsi', 'Permette take complete invece di un solo riff.', ['Respira ogni quattro battute', 'Interrompi al primo dolore'], 'Tre blocchi da 30 secondi con 20 secondi di recupero.'),
  lesson('position-shifts', 'Cambio posizione preparato', 'Riduce salti e note soffocate sul manico.', ['Rilascia pressione prima dello spostamento'], 'Isola l’ultima nota prima e la prima dopo il cambio.'),
  lesson('drop-tunings', 'Orientarsi in accordatura drop', 'Rende immediati power chord e fondamentali spostate.', ['Controlla la sesta corda', 'Memorizza le nuove ottave'], 'Suona fondamentali e ottave in tre posizioni.'),
  lesson('wah-control', 'Wah a tempo', 'Il pedale diventa articolazione ritmica, non un effetto casuale.', ['Tallone stabile', 'Escursione corta all’inizio'], 'Sincronizza apertura e chiusura con quattro accenti.'),
  lesson('whammy-control', 'Whammy con destinazione', 'Fa arrivare il pitch shift al valore musicale previsto.', ['Calibra zero e fine corsa'], 'Alterna posizione dry e ottava sul click.'),
  lesson('pickup-control', 'Pickup come parte del riff', 'Alcuni gesti richiedono timbro o commutazione durante la frase.', ['Impara la posizione senza guardare'], 'Cambia pickup nel punto marcato senza perdere il tempo.'),
]

export function microLessonFor(skill: GuitarSkill) { return techniqueMicroLessons.find((item) => item.skill === skill) || null }
