export type GuidedStageKind = 'understand' | 'observe' | 'prepare' | 'practice' | 'riff' | 'review'

export type TechniqueVisualKind = 'pulse' | 'fretting' | 'string-crossing' | 'alternate-picking' | 'power-chord' | 'palm-muting' | 'open-chord' | 'chord-progression' | 'quarter-strumming' | 'eighth-strumming' | 'arpeggio' | 'syncopation'

export type GuidedStage = {
  id: string
  kind: GuidedStageKind
  eyebrow: string
  title: string
  explanation: string
  cues: string[]
}

export type GuidedLesson = {
  id: string
  curriculumUnitId: string
  title: string
  subtitle: string
  estimatedMinutes: number
  outcomes: string[]
  visual: {
    kind: TechniqueVisualKind
    caption: string
    title: string
    ariaLabel: string
  }
  stages: GuidedStage[]
}

const kinds: GuidedStageKind[] = ['understand', 'observe', 'prepare', 'practice', 'riff', 'review']
const labels = ['COMPRENDI', 'OSSERVA', 'CONTROLLA', 'IMITA', 'RIFF', 'CONSOLIDA']

function stages(prefix: string, content: Array<[string, string, string[]]>): GuidedStage[] {
  return content.map(([title, explanation, cues], index) => ({
    id: `${prefix}-${kinds[index]}`,
    kind: kinds[index],
    eyebrow: `${String(index + 1).padStart(2, '0')} · ${labels[index]}`,
    title,
    explanation,
    cues,
  }))
}

function advancedLesson(config: {
  id: string
  unit: string
  title: string
  subtitle: string
  minutes: number
  outcomes: string[]
  visualKind: TechniqueVisualKind
  caption: string
  visualTitle: string
  ariaLabel: string
  theory: string
  motion: string
  setup: string
  drill: string
  songBridge: string
  review: string
}): GuidedLesson {
  return {
    id: config.id,
    curriculumUnitId: config.unit,
    title: config.title,
    subtitle: config.subtitle,
    estimatedMinutes: config.minutes,
    outcomes: config.outcomes,
    visual: { kind: config.visualKind, caption: config.caption, title: config.visualTitle, ariaLabel: config.ariaLabel },
    stages: stages(config.id, [
      ['Capisci il risultato prima del gesto', config.theory, ['Ascolta la nota di partenza', 'Ascolta il risultato atteso', 'Non accelerare il movimento']],
      ['Osserva il movimento minimo', config.motion, ['Polso e spalla rilassati', 'Dita vicine alle corde', 'La traiettoria resta ripetibile']],
      ['Prepara una ripetizione pulita', config.setup, ['Accorda prima di iniziare', 'Prova senza metronomo', 'Elimina i rumori estranei']],
      ['Isola il gesto', config.drill, ['Lavora su due note alla volta', 'Ripeti tre volte allo stesso volume', 'Fermati se compare tensione']],
      ['Portalo dentro una canzone', config.songBridge, ['Apri uno dei brani associati', 'Seleziona soltanto la sezione indicata', 'Parti al 60% della velocità']],
      ['Consolida con dati reali', config.review, ['Controlla note e timing separatamente', 'Cerca tre serie coerenti', 'Aumenta il tempo di pochi BPM']],
    ]),
  }
}

export const guidedLessons: GuidedLesson[] = [
  {
    id: 'pulse-foundations', curriculumUnitId: 'open-string-pulse', title: 'Il primo impulso',
    subtitle: 'Trasforma un singolo colpo di plettro in una pulsazione stabile.', estimatedMinutes: 6,
    outcomes: ['Impugnare il plettro senza tensione', 'Riconoscere i quarti', 'Fermarsi e ripartire sul tempo'],
    visual: { kind: 'pulse', caption: 'MANO DESTRA · CORDA 6', title: 'Un colpo per ogni impulso', ariaLabel: 'Plettro che attraversa la sesta corda seguendo quattro impulsi regolari' },
    stages: stages('pulse', [
      ['Il tempo è una griglia invisibile', 'Prima delle note viene la pulsazione: una sequenza di intervalli uguali che il corpo può prevedere.', ['Batti il piede senza accelerare', 'Conta ad alta voce 1–2–3–4', 'Ogni colpo cade insieme al numero']],
      ['Il plettro attraversa, non scava', 'Osserva il movimento minimo verso il pavimento. La punta supera appena la corda e torna in posizione.', ['Lascia fuori solo pochi millimetri di punta', 'Polso morbido', 'Movimento piccolo e ripetibile']],
      ['Prepara il silenzio', 'Appoggia leggermente la mano sinistra sulle corde: così puoi allenare il gesto ritmico senza inseguire l’intonazione.', ['Spalle basse', 'Avambraccio appoggiato', 'Nessun rimbalzo ampio']],
      ['Quattro colpi identici', 'Suona la sesta corda libera quattro volte. RiffPath controlla che ciascun attacco cada vicino all’impulso.', ['Ascolta l’attacco', 'Non correggere a metà movimento', 'Riparti dal prossimo numero se sbagli']],
      ['Riff Zero', 'Le prime note diventano un riff originale lento. La forma è semplice per lasciare tutta l’attenzione al tempo.', ['Conta durante il count-in', 'Guarda avanti di una nota', 'Mantieni la stessa ampiezza']],
      ['Stabile prima che veloce', 'Tre passaggi coerenti costruiscono più controllo di un singolo tentativo fortunato.', ['Punta ad almeno il 65%', 'Ripeti senza irrigidirti', 'Aumenta solo dopo tre serie stabili']],
    ]),
  },
  {
    id: 'fretting-foundations', curriculumUnitId: 'left-hand-steps', title: 'Premere con precisione',
    subtitle: 'Posiziona le dita vicino al fret e ottieni note pulite con meno forza.', estimatedMinutes: 8,
    outcomes: ['Usare le dita 1–2–3', 'Premere dietro il fret', 'Rilasciare la tensione tra le note'],
    visual: { kind: 'fretting', caption: 'MANO SINISTRA · TASTI 1–3', title: 'Vicino al fret, non sopra', ariaLabel: 'Indice medio e anulare che raggiungono in sequenza i primi tre tasti della sesta corda' },
    stages: stages('fret', [
      ['Il fret fa il lavoro difficile', 'La corda deve toccare il bordo metallico davanti al dito. Più sei vicino, meno pressione serve.', ['Premi appena dietro il fret', 'Evita il centro del tasto', 'Il pollice sostiene senza stringere']],
      ['Tre dita, tre destinazioni', 'Indice, medio e anulare arrivano in sequenza sui primi tre tasti mantenendo le nocche curve.', ['Dito 1 sul tasto 1', 'Dito 2 sul tasto 2', 'Dito 3 sul tasto 3']],
      ['Cerca la pressione minima', 'Premi, suona e alleggerisci lentamente finché la nota frigge; torna appena sopra quel punto.', ['Polpastrello quasi verticale', 'Unghia lontana dalla corda', 'Polso in posizione naturale']],
      ['Sali e torna', 'Esegui 1–2–3–2–1 sulla sesta corda. Solleva ogni dito soltanto quanto basta.', ['Prepara il dito successivo', 'Non trascinare la mano', 'Ascolta eventuali ronzii']],
      ['Primi passi', 'La sequenza entra in otto impulsi con una corda libera finale che permette alla mano di rilassarsi.', ['Mantieni un dito per tasto', 'Sincronizza pressione e plettro', 'La pulizia vale più della forza']],
      ['Economia di movimento', 'Il gesto è acquisito quando le dita restano vicine alle corde anche durante i cambi.', ['Obiettivo 70%', 'Controlla la tensione del pollice', 'Ripeti più lento se le dita volano via']],
    ]),
  },
  {
    id: 'string-crossing-foundations', curriculumUnitId: 'string-crossing', title: 'Cambiare corsia',
    subtitle: 'Muovi il plettro tra sesta e quinta corda senza perdere il riferimento.', estimatedMinutes: 9,
    outcomes: ['Riconoscere la distanza tra le corde', 'Cambiare corda con il polso', 'Silenziare la corda appena lasciata'],
    visual: { kind: 'string-crossing', caption: 'MANO DESTRA · CORDE 6/5', title: 'Due corsie, un solo impulso', ariaLabel: 'Plettro che alterna in modo controllato la sesta e la quinta corda' },
    stages: stages('cross', [
      ['La distanza è piccola', 'Tra due corde adiacenti bastano pochi millimetri. Il riferimento viene dal tatto, non da un grande movimento del braccio.', ['Avambraccio stabile', 'Polso libero', 'Punta del plettro vicina alle corde']],
      ['Scendi di una corsia', 'Osserva il plettro passare dalla sesta alla quinta corda e tornare senza descrivere un arco ampio.', ['Prima corda 6', 'Poi corda 5', 'Ritorno sulla stessa traiettoria']],
      ['Spegni ciò che lasci', 'Quando passi alla quinta corda, il lato del pollice o la mano sinistra può fermare la sesta.', ['Un suono alla volta', 'Niente corde che risuonano per simpatia', 'Controlla lentamente']],
      ['Alterna Mi e La', 'Suona quattro coppie di corde libere. Cerca volume e timing simili nei due livelli.', ['Guarda avanti', 'Non inclinare il plettro in modo diverso', 'Respira ogni quattro note']],
      ['Cambio corsia', 'Il riff aggiunge due note premute mantenendo l’alternanza verticale.', ['La mano destra guida', 'La sinistra prepara in anticipo', 'Riduci al 60% se perdi la corda']],
      ['Orientamento automatico', 'Hai consolidato il cambio quando la mano trova entrambe le corde senza bisogno di guardare.', ['Obiettivo 72%', 'Tre passaggi senza corde estranee', 'Ripassa prima della pennata alternata']],
    ]),
  },
  {
    id: 'alternate-picking-foundations', curriculumUnitId: 'alternate-picking', title: 'Motore alternato',
    subtitle: 'Distribuisci il lavoro tra pennata in giù e pennata in su.', estimatedMinutes: 10,
    outcomes: ['Alternare giù e su', 'Mantenere ottavi uniformi', 'Cambiare corda senza spezzare il ciclo'],
    visual: { kind: 'alternate-picking', caption: 'MANO DESTRA · OTTAVI', title: 'Giù e su condividono il lavoro', ariaLabel: 'Plettro che attraversa la corda alternativamente verso il basso e verso l’alto su una griglia di ottavi' },
    stages: stages('alternate', [
      ['Due movimenti, un ciclo', 'La pennata in giù è soltanto metà del gesto. Il ritorno verso l’alto produce la nota successiva.', ['Giù sui numeri', 'Su sulle congiunzioni “e”', 'Ampiezza identica nelle due direzioni']],
      ['Osserva il pendolo minimo', 'Il plettro supera la corda in entrambe le direzioni con un movimento simmetrico e continuo.', ['Non fermarti dopo il colpo', 'Punta leggermente inclinata', 'Il polso conduce']],
      ['Prova sulle corde mute', 'Silenzia le corde con la mano sinistra e ascolta se giù e su hanno lo stesso volume.', ['Conta 1-e-2-e', 'Accenti soltanto sui numeri', 'Riduci l’ampiezza se ti stanchi']],
      ['Otto attacchi regolari', 'Mantieni gli ottavi su una singola corda prima di introdurre il cambio di livello.', ['Parti al 60%', 'Non recuperare una nota persa', 'Continua il movimento interno']],
      ['Motore alternato', 'Il riff sposta la coppia giù-su tra sesta e quinta corda.', ['La direzione non si azzera al cambio', 'Prepara la nuova corda', 'Ascolta la regolarità, non la velocità']],
      ['Un motore affidabile', 'Aumenta il tempo soltanto quando i due versi sono indistinguibili per volume e distanza.', ['Obiettivo 75%', 'Timing medio sotto 180 ms', 'Fermati se l’avambraccio si irrigidisce']],
    ]),
  },
  {
    id: 'power-chord-foundations', curriculumUnitId: 'power-chord-roots', title: 'Power chord essenziale',
    subtitle: 'Costruisci la forma, controlla il rumore, poi trasformala in un riff.', estimatedMinutes: 12,
    outcomes: ['Riconoscere fondamentale e quinta', 'Formare E5, G5 e A5', 'Silenziare le corde estranee'],
    visual: { kind: 'power-chord', caption: 'PROSPETTIVA DEL CHITARRISTA', title: 'G5 · forma sulla sesta corda', ariaLabel: 'Indice al terzo tasto della sesta corda, anulare al quinto tasto della quinta corda e mignolo al quinto tasto della quarta corda' },
    stages: stages('pc', [
      ['Due note, un suono enorme', 'Il power chord contiene la fondamentale e la quinta. Non è maggiore né minore: per questo funziona bene con la distorsione.', ['La fondamentale dà il nome all’accordo', 'La quinta si trova una corda sotto e due tasti avanti', 'L’ottava è facoltativa']],
      ['La forma arriva sul manico', 'Indice sulla fondamentale, anulare sulla quinta e mignolo sull’ottava. Osserva il movimento dalla prospettiva del chitarrista.', ['Pollice dietro il manico', 'Dita curve', 'Premi appena dietro il fret']],
      ['Il silenzio fa parte dell’accordo', 'L’indice sfiora le corde acute senza premerle. La mano destra colpisce soltanto la zona utile.', ['Verde: corde da suonare', 'Tratteggio: corde da silenziare', 'Nessuna tensione nel polso']],
      ['Tre radici, una sola forma', 'Prova E5, G5 e A5 senza metronomo. Il motore seguirà prima la fondamentale, così puoi concentrarti sulla forma.', ['Forma la posizione prima di plettrare', 'Lascia suonare mezzo secondo', 'Rilassa la pressione durante il cambio']],
      ['Fondamenta pesanti', 'Ora la stessa forma entra in un riff originale di otto battiti. Parti all’80% e aumenta soltanto quando il timing è stabile.', ['Conta 1–2–3–4', 'Sposta tutta la forma insieme', 'Non inseguire la velocità']],
      ['Porta il gesto nella memoria', 'Completa tre esecuzioni pulite. RiffPath riproporrà la tecnica se precisione o timing inizieranno a calare.', ['Tre serie coerenti valgono più di una perfetta', 'Riposa se la mano si irrigidisce', 'La velocità arriva dopo la pulizia']],
    ]),
  },
  {
    id: 'palm-muting-foundations', curriculumUnitId: 'palm-mute-grid', title: 'Palm muting controllato',
    subtitle: 'Usa il bordo della mano per accorciare il suono senza soffocarlo.', estimatedMinutes: 12,
    outcomes: ['Trovare il punto di contatto sul ponte', 'Controllare il sustain', 'Alternare colpi aperti e stoppati'],
    visual: { kind: 'palm-muting', caption: 'PONTE · CORDA 6', title: 'Contatto leggero, attacco definito', ariaLabel: 'Bordo della mano destra che si appoggia vicino al ponte mentre il plettro colpisce la sesta corda' },
    stages: stages('mute', [
      ['Accorcia, non cancellare', 'Il palm muting riduce il sustain lasciando udibile l’attacco e l’intonazione della nota.', ['Troppo avanti: nota soffocata', 'Troppo indietro: nota aperta', 'Il punto utile è vicino alle sellette']],
      ['La mano atterra sul ponte', 'Osserva il bordo esterno del palmo appoggiarsi appena prima del colpo, senza bloccare il polso.', ['Contatto sul lato del mignolo', 'Pressione minima', 'Plettro libero di muoversi']],
      ['Confronta aperto e stoppato', 'Suona una nota aperta, poi sposta lentamente il palmo finché il decadimento diventa corto ma ancora intonato.', ['Ascolta la coda', 'Mantieni lo stesso volume', 'Memorizza la posizione']],
      ['Quattro impulsi corti', 'Ripeti la sesta corda con colpi brevi e uniformi. Lascia che sia la posizione del palmo a controllare la durata.', ['Non sollevare la mano tra i colpi', 'Attacchi uguali', 'Nessuna pressione verticale eccessiva']],
      ['Macchina ritmica', 'Alterna impulsi stoppati e accenti più aperti in un riff originale.', ['Il groove nasce dal contrasto', 'Mantieni il palmo stabile', 'Gli accenti non devono accelerare']],
      ['Peso sotto controllo', 'La tecnica è pronta quando puoi cambiare quantità di sustain senza perdere tempo o intonazione.', ['Obiettivo 80%', 'Timing medio sotto 160 ms', 'Registra mentalmente tre livelli di muting']],
    ]),
  },
  {
    id: 'open-chord-foundations', curriculumUnitId: 'open-chord-change', title: 'Il primo cambio aperto',
    subtitle: 'Fai respirare tutte le corde e trasforma Em–G in una progressione musicale.', estimatedMinutes: 14,
    outcomes: ['Riconoscere radice, terza e quinta', 'Formare Em e G', 'Cambiare forma lasciando lavorare le corde libere'],
    visual: { kind: 'open-chord', caption: 'MANO SINISTRA · SEI CORDE', title: 'Em ⇄ G · il cambio minimo', ariaLabel: 'Diagramma animato che mostra le dita passare dalla forma di Mi minore alla forma di Sol maggiore sulle prime tre posizioni' },
    stages: stages('open', [
      ['La terza cambia il carattere', 'Oltre a radice e quinta, un accordo completo contiene la terza: in Em è Sol, in G è Si. È la nota che rende il suono minore o maggiore.', ['Em: Mi–Sol–Si', 'G: Sol–Si–Re', 'Le note duplicate in altre ottave danno ampiezza']],
      ['Guarda le corde che restano aperte', 'I cerchi vicino al capotasto indicano corde libere. Osserva quali dita si spostano e quali corde continuano a risuonare.', ['Em usa soltanto medio e anulare', 'G aggiunge indice e sposta le dita esterne', 'Le dita arrivano curve dall’alto']],
      ['Prepara il cambio in silenzio', 'Forma Em, controlla ogni corda lentamente, poi solleva le dita di pochi millimetri e costruisci G senza plettrare.', ['Controlla una corda alla volta', 'Non stringere il pollice', 'Memorizza la distanza, non la forza']],
      ['Due colpi per forma', 'Suona Em due volte e G due volte. Il feedback verifica che radice, terza e quinta siano presenti nello stesso attacco.', ['Plettra tutte e sei le corde', 'Mantieni il polso destro continuo', 'Se manca una nota, correggi la forma prima del tempo']],
      ['Due mondi aperti', 'La sequenza diventa un riff didattico originale di otto impulsi, vicino al linguaggio del rock acustico ed elettrico pulito.', ['Ascolta il cambio di colore', 'Guarda una forma in anticipo', 'Lascia decadere il suono senza irrigidirti']],
      ['Pulizia prima della velocità', 'Consolida il cambio a 68 BPM. Quando le tre componenti restano presenti, la stessa abilità potrà passare a progressioni e brani reali.', ['Obiettivo 76%', 'Accordo pulito almeno 65%', 'Tre passaggi coerenti prima di accelerare']],
    ]),
  },
  {
    id: 'four-chord-foundations', curriculumUnitId: 'four-chord-loop', title: 'Il primo giro completo',
    subtitle: 'Collega G, D, Em e C mantenendo una pulsazione continua e un basso controllato.', estimatedMinutes: 16,
    outcomes: ['Formare D e C aperti', 'Scegliere la corda di basso corretta', 'Preparare la forma successiva durante il sustain'],
    visual: { kind: 'chord-progression', caption: 'GIRO IN SOL · QUATTRO FORME', title: 'G → D → Em → C', ariaLabel: 'Quattro diagrammi animati mostrano le forme aperte di Sol, Re, Mi minore e Do e la corda di basso da cui iniziare ogni pennata' },
    stages: stages('four', [
      ['Una progressione racconta un percorso', 'G–D–Em–C è un giro armonico completo: la stessa pulsazione attraversa quattro colori senza fermarsi al cambio.', ['G è il punto di partenza', 'D crea movimento', 'Em scurisce il colore', 'C riporta verso casa']],
      ['Due forme nuove, corde diverse', 'D occupa le quattro corde acute; C parte dalla quinta. I diagrammi evidenziano sia le dita sia la prima corda da colpire.', ['D: non suonare corde 6 e 5', 'C: non suonare la corda 6', 'La corda di basso guida la pennata']],
      ['Atterra prima con la forma', 'Durante la coda dell’accordo precedente guarda il diagramma successivo e sposta le dita insieme, senza alzarle più del necessario.', ['Occhi una forma avanti', 'Pollice rilassato', 'Prima la forma, poi il colpo']],
      ['Un accordo ogni due impulsi', 'Suona G, D, Em e C lasciando due beat a ogni forma. RiffPath verifica nello stesso attacco radice, terza e quinta.', ['Conta 1–2 per ogni accordo', 'Correggi la forma prima di ripartire', 'Non accelerare sul cambio difficile']],
      ['Quattro accordi', 'Il giro viene ripetuto due volte a 64 BPM: abbastanza lento da preparare le dita, abbastanza continuo da diventare musica.', ['Lascia respirare l’accordo', 'Mantieni volume uniforme', 'Usa la coda del suono per muoverti']],
      ['Continuità prima della velocità', 'La progressione è acquisita quando forma, basso e pulsazione restano affidabili per due giri consecutivi.', ['Obiettivo 78%', 'Timing medio sotto 185 ms', 'Progressione pulita almeno 68%']],
    ]),
  },
  {
    id: 'steady-strumming-foundations', curriculumUnitId: 'steady-strumming', title: 'La mano che non si ferma',
    subtitle: 'Trasforma G–D–Em–C in una pulsazione continua di quarti.', estimatedMinutes: 14,
    outcomes: ['Dare lo stesso peso a ogni pennata', 'Separare il tempo dal cambio di accordo', 'Contare quattro impulsi per forma'],
    visual: { kind: 'quarter-strumming', caption: 'MANO DESTRA · QUARTI', title: '↓ ↓ ↓ ↓ · il motore resta acceso', ariaLabel: 'Quattro pennate verso il basso attraversano le corde a intervalli regolari mentre gli accordi cambiano' },
    stages: stages('steady', [
      ['Il ritmo vive nella mano destra', 'La progressione può cambiare, ma la distanza tra i colpi resta identica. La mano destra è il tuo metronomo fisico.', ['Conta 1–2–3–4', 'Un colpo su ogni numero', 'Nessuna pausa prima del cambio']],
      ['Quattro traiettorie uguali', 'Osserva il plettro attraversare sempre la stessa porzione di corde con velocità e ampiezza costanti.', ['Movimento dal polso', 'Attacco leggermente inclinato', 'Ritorno silenzioso verso l’alto']],
      ['Cambia senza spegnere il motore', 'Tra il quarto colpo e il primo successivo la sinistra si sposta, mentre la destra continua il proprio ciclo.', ['Guarda l’accordo successivo', 'Solleva poco le dita', 'Accetta una corda aperta invece di fermarti']],
      ['Quattro colpi per accordo', 'Suona G, D, Em e C con quattro pennate in giù ciascuno. Il feedback confronta ogni attacco con la griglia.', ['Volume uniforme', 'Basso corretto', 'Riparti sul prossimo beat se sbagli']],
      ['Mano in marcia', 'Il giro completo occupa sedici impulsi: una piccola sezione musicale già pronta per accompagnare un brano.', ['Non accentare per errore il cambio', 'Respira ogni quattro colpi', 'Tieni lo sguardo avanti']],
      ['Continuità verificabile', 'Il gesto è stabile quando sedici colpi restano regolari anche se una forma richiede più attenzione.', ['Obiettivo 80%', 'Timing medio sotto 170 ms', 'Accordi uniformi almeno 70%']],
    ]),
  },
  {
    id: 'eighth-strumming-foundations', curriculumUnitId: 'eighth-note-strumming', title: 'Il motore degli ottavi',
    subtitle: 'Raddoppia gli attacchi senza raddoppiare la tensione.', estimatedMinutes: 16,
    outcomes: ['Contare 1-e-2-e', 'Alternare giù e su sugli accordi', 'Mantenere il movimento durante i cambi'],
    visual: { kind: 'eighth-strumming', caption: 'MANO DESTRA · OTTAVI', title: '↓ ↑ ↓ ↑ · due metà dello stesso ciclo', ariaLabel: 'Pennate alternate verso il basso e verso l’alto mostrano gli otto attacchi compresi in quattro battiti' },
    stages: stages('eighth', [
      ['Ogni impulso ha due metà', 'Gli ottavi dividono il battito in numero e congiunzione: 1-e-2-e-3-e-4-e.', ['Giù sui numeri', 'Su sulle e', 'Il piede continua sui quarti']],
      ['Il ritorno diventa suono', 'La pennata verso l’alto non è un gesto aggiunto: è il ritorno naturale della mano dopo il colpo in giù.', ['Sfiora soprattutto le corde acute', 'Ampiezza ridotta', 'Volume simile nelle due direzioni']],
      ['Oscilla anche nel cambio', 'Se la forma non è pronta, la mano destra continua comunque la traiettoria. Il tempo non aspetta le dita.', ['Conta senza interromperti', 'Prepara il basso per primo', 'Rallenta invece di irrigidirti']],
      ['Quattro ottavi per forma', 'Alterna giù e su su Em, C, G e D. Ogni forma riceve due battiti completi.', ['Parti al 60%', 'Ascolta la pennata in su', 'Non scavare tra le corde']],
      ['Otto cilindri', 'Sedici attacchi costruiscono un accompagnamento rock compatto e continuo.', ['Movimento pendolare', 'Accenti sui numeri', 'Forma successiva già negli occhi']],
      ['Velocità senza fretta', 'Aumenta il BPM soltanto quando giù e su restano leggibili e i cambi non deformano la pulsazione.', ['Obiettivo 82%', 'Timing sotto 150 ms', 'Ottavi leggibili almeno 72%']],
    ]),
  },
  {
    id: 'arpeggio-foundations', curriculumUnitId: 'open-chord-arpeggio', title: 'Una corda alla volta',
    subtitle: 'Mantieni la forma dell’accordo e rendi visibili le sue singole note.', estimatedMinutes: 17,
    outcomes: ['Seguire una sequenza di corde', 'Lasciare sovrapporre le note pulite', 'Conservare la forma completa della sinistra'],
    visual: { kind: 'arpeggio', caption: 'CORDE · PERCORSO VERTICALE', title: 'Basso → centro → voce alta', ariaLabel: 'Un percorso animato attraversa in sequenza quattro corde di un accordo aperto lasciando risuonare le note precedenti' },
    stages: stages('arpeggio', [
      ['Un accordo può diventare una linea', 'Nell’arpeggio le note dell’accordo non partono insieme: vengono suonate in sequenza e continuano a risuonare.', ['La forma sinistra resta ferma', 'La destra sceglie una corda', 'Le code si sovrappongono']],
      ['Segui il percorso verticale', 'Il movimento parte dalla corda di basso e sale verso le corde più acute senza saltare la destinazione.', ['Guarda una corda avanti', 'Plettro vicino al piano delle corde', 'Niente grandi archi del braccio']],
      ['Costruisci, poi attraversa', 'Forma l’accordo completo prima della prima nota. Controlla lentamente che ogni corda sia libera di vibrare.', ['Polpastrelli verticali', 'Non toccare la corda vicina', 'Pressione minima sufficiente']],
      ['Quattro note per forma', 'Attraversa Em, C, G e D con una nota per beat. RiffPath verifica corda, altezza e tempo.', ['Lascia suonare', 'Volume uniforme', 'Non smontare la forma troppo presto']],
      ['Accordi in filigrana', 'Sedici note trasformano il giro conosciuto in una trama più aperta, utile per intro e strofe pulite.', ['Ascolta le note interne', 'Cambio durante l’ultima coda', 'La precisione viene prima della velocità']],
      ['Connessione tra le corde', 'L’arpeggio è acquisito quando ogni nota resta distinguibile e il cambio non interrompe il flusso.', ['Obiettivo 82%', 'Timing sotto 155 ms', 'Note collegate almeno 72%']],
    ]),
  },
  {
    id: 'syncopation-foundations', curriculumUnitId: 'syncopated-power-groove', title: 'Dentro e fuori dal battito',
    subtitle: 'Usa i levare per dare spinta a E5–G5–A5.', estimatedMinutes: 18,
    outcomes: ['Riconoscere battere e levare', 'Contare gli spazi vuoti', 'Spostare i power chord senza perdere la griglia'],
    visual: { kind: 'syncopation', caption: 'GRIGLIA · 1 E 2 E 3 E 4 E', title: 'Il colpo tra i numeri crea la spinta', ariaLabel: 'Una griglia di ottavi evidenzia gli attacchi di power chord che cadono sia sui battiti sia sui levare' },
    stages: stages('syncopation', [
      ['Il levare è un luogo preciso', 'Tra due numeri esiste una seconda posizione, la e. Colpirla crea movimento senza cambiare la velocità.', ['Conta 1-e-2-e', 'Numeri e e hanno uguale distanza', 'Il silenzio occupa la griglia']],
      ['Osserva attacchi e spazi', 'I marcatori pieni sono colpi; gli spazi vuoti devono essere attraversati internamente senza anticipare il successivo.', ['Il piede marca i numeri', 'La mano continua sugli ottavi', 'Suona soltanto i marcatori']],
      ['Muta e prepara la forma', 'Rilascia leggermente la pressione dopo il power chord e sposta la forma durante lo spazio disponibile.', ['Non staccare la mano dal manico', 'Palmo vicino al ponte', 'Forma pronta prima del colpo']],
      ['Battere e levare separati', 'Prova prima i colpi sui numeri, poi quelli sulle e. Uniscili soltanto quando entrambi sono prevedibili.', ['Conta ad alta voce', 'Non indovinare', 'Riduci al 60% se perdi la griglia']],
      ['Controtempo pesante', 'E5, G5 e A5 entrano in un groove originale di due battute con attacchi stoppati e spazi netti.', ['Forma compatta', 'Attacco definito', 'Il silenzio fa parte del riff']],
      ['La griglia resta anche nel silenzio', 'Hai consolidato il controtempo quando puoi sentire ogni suddivisione, anche dove non suoni.', ['Obiettivo 84%', 'Timing sotto 140 ms', 'Groove stoppato almeno 74%']],
    ]),
  },
  advancedLesson({
    id: 'slide-foundations', unit: 'slide-control', title: 'Scivolare senza perdere la nota',
    subtitle: 'Collega due tasti con un unico attacco e un arrivo intonato.', minutes: 14,
    outcomes: ['Mantenere la pressione durante lo slide', 'Fermarsi sul tasto bersaglio', 'Conservare volume e timing'],
    visualKind: 'fretting', caption: 'MANO SINISTRA · SLIDE', visualTitle: 'La nota arriva sul battito',
    ariaLabel: 'Il dito resta premuto e scivola lungo la stessa corda fino al tasto bersaglio sul battito previsto',
    theory: 'Uno slide non è un rumore tra due note: la destinazione deve avere altezza, volume e istante precisi.',
    motion: 'Il dito viaggia parallelo alla corda senza sollevarsi; pollice e avambraccio accompagnano il movimento.',
    setup: 'Confronta prima le due note plettrandole separatamente, così l’orecchio conosce la destinazione.',
    drill: 'Plettra la prima nota e raggiungi la seconda senza un nuovo colpo di plettro.',
    songBridge: 'Come as You Are offre slide brevi e lenti; Killing in the Name li inserisce poi in un groove più pesante.',
    review: 'L’arrivo è valido quando la nota bersaglio viene rilevata vicino al beat senza un secondo onset forte.',
  }),
  advancedLesson({
    id: 'hammer-foundations', unit: 'hammer-on-control', title: 'Far nascere la nota con la sinistra',
    subtitle: 'Un hammer-on pulito conserva tempo e volume senza riplettrare.', minutes: 14,
    outcomes: ['Coordinare nota iniziale e dito', 'Produrre un secondo attacco chiaro', 'Evitare tensione e rumori'],
    visualKind: 'fretting', caption: 'MANO SINISTRA · HAMMER-ON', visualTitle: 'Il dito crea il secondo attacco',
    ariaLabel: 'Un dito cade rapidamente appena dietro il fret e produce la seconda nota senza una nuova pennata',
    theory: 'L’energia della seconda nota viene dalla caduta rapida del dito, non da una pressione continua più forte.',
    motion: 'Il dito percorre poca distanza e atterra appena dietro il fret con il polpastrello verticale.',
    setup: 'Tieni pronta la nota di arrivo sopra la corda e verifica che la prima nota risuoni liberamente.',
    drill: 'Alterna coppie plettrata–hammer-on sulle corde basse mantenendo uguale distanza ritmica.',
    songBridge: 'Black Night trasforma il legato in una frase pentatonica; Californication lo usa con un tocco più leggero.',
    review: 'La seconda nota deve essere corretta e leggibile senza un onset di plettro aggiuntivo.',
  }),
  advancedLesson({
    id: 'pull-off-foundations', unit: 'pull-off-control', title: 'Lasciare la corda in movimento',
    subtitle: 'Il dito si sfila e mette in vibrazione la nota inferiore.', minutes: 15,
    outcomes: ['Preparare entrambe le note', 'Ottenere volume dal rilascio', 'Tenere ferma la nota di arrivo'],
    visualKind: 'fretting', caption: 'MANO SINISTRA · PULL-OFF', visualTitle: 'Rilascia, non sollevare soltanto',
    ariaLabel: 'Il dito superiore si sfila leggermente di lato mentre il dito inferiore resta stabile sul tasto di arrivo',
    theory: 'Un pull-off efficace è una piccola pennata della mano sinistra: sollevare il dito in verticale produce poco suono.',
    motion: 'Il dito si muove leggermente verso il pavimento mentre quello che riceve la nota resta già premuto.',
    setup: 'Posiziona entrambe le dita prima dell’attacco e controlla che la corda non tocchi quelle vicine.',
    drill: 'Plettra la nota alta una volta e fai emergere la nota bassa con un rilascio laterale controllato.',
    songBridge: 'Sunshine of Your Love rende udibile il gesto in un riff lento; Windowpane è un obiettivo espressivo successivo.',
    review: 'Le due altezze devono risultare distinte, con volume simile e senza un secondo colpo di plettro.',
  }),
  advancedLesson({
    id: 'pentatonic-foundations', unit: 'minor-pentatonic-box', title: 'La prima mappa melodica',
    subtitle: 'Attraversa la pentatonica minore di Mi e riconoscila nei riff.', minutes: 18,
    outcomes: ['Memorizzare due note per corda', 'Cambiare corda senza saltare note', 'Usare la scala come materiale musicale'],
    visualKind: 'string-crossing', caption: 'SEI CORDE · PENTATONICA', visualTitle: 'Una forma, molte frasi',
    ariaLabel: 'Il plettro attraversa le sei corde mentre la mano sinistra segue la prima posizione della pentatonica minore di Mi',
    theory: 'La pentatonica è una mappa di cinque suoni, non una gara di velocità: molti riff rock ne scelgono poche note.',
    motion: 'Lo sguardo anticipa la corda successiva e la mano destra conserva una traiettoria piccola.',
    setup: 'Memorizza una coppia di corde alla volta e pronuncia il numero del tasto mentre la suoni.',
    drill: 'Sali e scendi lentamente senza fermarti sul cambio di corda e senza lasciare risuonare corde estranee.',
    songBridge: 'Smoke on the Water e Sunshine of Your Love mostrano come poche note della mappa diventino riff memorabili.',
    review: 'La scala è pronta quando salita e discesa mantengono ordine, pulizia e intervalli regolari.',
  }),
  advancedLesson({
    id: 'bend-foundations', unit: 'bend-target', title: 'Piegare verso una nota vera',
    subtitle: 'Usa l’orecchio e il rilevatore per raggiungere un bersaglio preciso.', minutes: 16,
    outcomes: ['Confrontare nota reale e nota piegata', 'Raggiungere un semitono', 'Rilasciare senza rumori'],
    visualKind: 'fretting', caption: 'CORDA 3 · BEND', visualTitle: 'Il tasto 2 raggiunge il suono del tasto 3',
    ariaLabel: 'La corda al secondo tasto viene spinta lateralmente finché raggiunge la stessa altezza della nota di riferimento al terzo tasto',
    theory: 'Il bend è intonato soltanto quando raggiunge una nota bersaglio; la quantità di movimento cambia da chitarra a chitarra.',
    motion: 'Anulare, medio e indice spingono insieme mentre il polso ruota e il pollice stabilizza il manico.',
    setup: 'Suona più volte il tasto 3 come riferimento, poi torna al tasto 2 senza perdere quel suono interno.',
    drill: 'Alterna riferimento e bend di un semitono, lasciando al software il tempo di leggere il centro della nota.',
    songBridge: 'School introduce un bend riconoscibile; Scar Tissue richiede poi maggiore sensibilità di intonazione.',
    review: 'Il giudizio usa l’altezza realmente acquisita: non basta muovere la corda, bisogna raggiungere il cent corretto.',
  }),
  advancedLesson({
    id: 'vibrato-foundations', unit: 'vibrato-control', title: 'Far respirare una nota',
    subtitle: 'Aggiungi un’oscillazione regolare senza perdere il centro.', minutes: 16,
    outcomes: ['Stabilizzare prima l’intonazione', 'Creare oscillazioni regolari', 'Controllare ampiezza e durata'],
    visualKind: 'fretting', caption: 'SUSTAIN · VIBRATO', visualTitle: 'Il centro resta fermo',
    ariaLabel: 'Il dito oscilla lentamente attorno alla nota centrale mentre la corda continua a risuonare senza nuovi attacchi',
    theory: 'Il vibrato non nasconde una nota stonata: parte da un centro stabile e oscilla in modo intenzionale.',
    motion: 'Il polso produce piccole rotazioni regolari; il dito non scorre avanti e indietro tra i tasti.',
    setup: 'Mantieni prima una nota lunga senza vibrato e ascolta il suo centro fino alla fine del sustain.',
    drill: 'Aggiungi poche oscillazioni lente nella seconda metà della nota, poi torna al centro.',
    songBridge: 'Le note lunghe di Iron Man permettono di iniziare; Scar Tissue e Windowpane richiedono più controllo espressivo.',
    review: 'Per ora note, onset e sustain sono vincolanti; la qualità fine dell’oscillazione resta un feedback, non un blocco.',
  }),
  advancedLesson({
    id: 'rests-foundations', unit: 'rests-and-muting', title: 'Suonare anche il silenzio',
    subtitle: 'Decidi con precisione quando una nota deve finire.', minutes: 16,
    outcomes: ['Arrestare il sustain', 'Contare durante le pause', 'Ripartire sul beat previsto'],
    visualKind: 'palm-muting', caption: 'ATTACCO · STOP · SPAZIO', visualTitle: 'Il silenzio ha una durata',
    ariaLabel: 'La mano ferma la corda dopo un attacco breve e conserva la pulsazione durante lo spazio prima della nota successiva',
    theory: 'Una pausa non è tempo vuoto: ha un inizio e una fine misurabili come quelli di una nota.',
    motion: 'La mano sinistra rilascia pressione e la destra può appoggiarsi sulle corde senza colpi o rimbalzi.',
    setup: 'Conta gli ottavi ad alta voce e marca con la voce anche le posizioni in cui non devi suonare.',
    drill: 'Alterna due colpi corti e uno spazio completo, ascoltando se la coda invade la pausa.',
    songBridge: 'Song 2 e Smells Like Teen Spirit fanno sentire chiaramente quanto gli stop rendano potente un riff.',
    review: 'Il software confronta onset e decadimento: la nota corretta ma troppo lunga non vale come stop pulito.',
  }),
  advancedLesson({
    id: 'mixed-riff-foundations', unit: 'mixed-technique-riff', title: 'Costruire una frase completa',
    subtitle: 'Collega tecniche già apprese senza perdere tempo e intenzione.', minutes: 20,
    outcomes: ['Studiare per micro-sezioni', 'Passare tra tecniche diverse', 'Sostenere un riff completo'],
    visualKind: 'syncopation', caption: 'RIFF · TECNICHE MISTE', visualTitle: 'Ogni gesto serve la frase',
    ariaLabel: 'Una griglia di riff combina note stoppate, hammer-on, pull-off, cambi di corda e slide in una frase completa',
    theory: 'Un riff reale non verifica una tecnica isolata: richiede di scegliere il gesto giusto senza interrompere la frase.',
    motion: 'La mano destra conserva la griglia mentre la sinistra alterna pressione, rilascio e spostamento.',
    setup: 'Dividi la frase in blocchi di due battute e identifica la tecnica richiesta da ogni nota.',
    drill: 'Ripeti ogni blocco finché note e timing sono stabili, poi sovrapponi l’ultima nota al blocco successivo.',
    songBridge: 'Paranoid è il primo ponte; Bombtrack aggiunge groove e Pull Me Under resta un obiettivo di lungo periodo.',
    review: 'Completa tre passaggi coerenti: il punteggio separa errori di nota, timing e articolazione per indicare cosa ripassare.',
  }),
]

export function guidedLessonForUnit(unitId: string) {
  return guidedLessons.find((lesson) => lesson.curriculumUnitId === unitId) ?? null
}
