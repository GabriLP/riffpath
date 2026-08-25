# RiffPath

RiffPath è un’app desktop local-first per imparare la chitarra elettrica attraverso lezioni progressive, riff didattici originali e brani caricati dall’utente.

## Alpha 0.49.0

- `SongIdentity` combina tag, Chromaprint locale, AcoustID/MusicBrainz opzionali e catalogo, senza auto-confermare risultati ambigui;
- Internet Archive è una fonte audio integrata con stato dei diritti, conferma per licenze ignote, download `.part` annullabile, verifica MIME/checksum e fingerprint finale;
- `TabDocument v1` normalizza MusicXML/Guitar Pro e il consenso pesa identità, copertura, timing, formato e indipendenza delle fonti;
- il Repertoire Passport aggiunge 30 manifest rock/metal, micro-lezioni, speed ladder, milestone separate e coach sulle battute deboli;
- `ToneRig v1` pilota monitoring Web Audio e ASIO con calibrazione e modalità Auto/Perform; la scansione VST3 x64 è isolata e mantiene offline i plugin non ancora verificati;
- persistenza Electron SQLite e backup v2 in streaming convivono con import/export dei backup v1;
- Basic Pitch gira ora anche nel sidecar Rust tramite ONNX Runtime e usa automaticamente DirectML sulla GPU Windows, con fallback CPU e fallback TensorFlow.js;
- il modello ONNX ufficiale Spotify viene scaricato da una sorgente fissata e accettato solo se coincide con lo SHA-256 atteso;
- l'audio ASIO in cuffia usa un expander adattivo con isteresi e rilascio morbido: attenua il fruscio tra le note senza modificare il dry usato per note e timing;
- la ricerca affianca ai match Songsterr verificati i portali Ultimate Guitar, MuseScore e Soundslice, marcandoli chiaramente come ricerche non ancora validate;
- aggiunti test automatici del rumore in uscita, del modello ONNX e degli adapter multi-provider.

## Alpha 0.48.0

- aggiunto un sidecar nativo Rust per l'inferenza globale corda/tasto, compilato e incluso automaticamente nella build Windows;
- il decoder usa programmazione dinamica, accordatura, estensione massima, salti di posizione, accordi su corde distinte e preferenze apprese dalle correzioni;
- il consenso Guitar Pro/MusicXML diventa evidenza pesata: il motore ricalcola l'intera frase invece di sovrascrivere note isolate;
- il bridge Electron usa JSON tipizzato e mantiene il decoder TypeScript come fallback automatico se il motore nativo non e disponibile;
- aggiunti self-test Rust e test del bridge applicativo.

## Alpha 0.47.0

- il percorso cresce da 12 a 20 missioni e aggiunge slide, hammer-on, pull-off, pentatonica minore, bend intonato, vibrato, controllo delle pause e un riff a tecniche miste;
- ogni missione contiene sei passaggi guidati dalla spiegazione alla pratica e tre applicazioni su brani reali, graduate tra `ora`, `prossimo` e `obiettivo`;
- i brani suggeriti aprono direttamente l'import associato alla canzone scelta, senza bloccare la modalita libera;
- l'editor importa tablature semantiche Guitar Pro 3-8 e MusicXML; gli screenshot possono essere ricalcati localmente su una griglia controllata senza trasformare OCR incerto in verita;
- ogni nuova missione ha note, corde, tasti, tecniche e timing verificati automaticamente dai test del curriculum.

## Alpha 0.46.1

- la ricerca delle tab non usa più ciecamente il nome del file: prima risolve unâ€™identità canonica dal catalogo didattico o da MusicBrainz;
- Songsterr mostra solo artista e titolo esattamente coincidenti, rimuove arrangiamenti/cover/live e raggruppa i duplicati Album/Original;
- se lâ€™identità resta ambigua non vengono mostrati suggerimenti parziali; è disponibile una ricerca manuale esplicita `Artista - Titolo`.

## Alpha 0.46.0

- timing basato sul clock audio: click e note guida vengono pianificati in anticipo, mentre lâ€™attacco conserva il timestamp originale catturato dalla Scarlett, senza jitter del frame UI o ritardo dellâ€™analisi;
- il loopback separa la latenza dâ€™ingresso misurata da quella dellâ€™uscita realmente usata; il punteggio sottrae una sola volta il percorso audio e non applica compensazioni della reazione umana;
- onset ASIO adattivo al rumore di fondo, associazione alla nota temporalmente più vicina e precisione basata anche su attacchi errati/extra;
- ricerca automatica di candidati Songsterr filtrati per artista, titolo, chitarra e versioni non-live/remix; i file MusicXML autorizzati nella cartella ricordata vengono caricati e confrontati automaticamente;
- guida temporale esplicita “prima / suona qui / dopo”, tab dellâ€™editor più grande, colonna di trascrizione prioritaria e dettagli delle fonti richiudibili.

## Alpha 0.45.0

- la raccolta MusicXML ora può essere automatizzata: al primo utilizzo scegli una cartella di fonti, poi RiffPath la riutilizza e cerca ricorsivamente i file pertinenti al brano;
- i candidati vengono ordinati per corrispondenza del nome, filtrati per dimensione e passati direttamente al parser e al consenso multi-fonte;
- resta possibile l'importazione manuale; RiffPath non effettua scraping o download da siti che non espongono un'autorizzazione chiara.

## Alpha 0.44.0

- il confronto MusicXML accetta piu fonti autorizzate nella stessa importazione;
- ogni fonte viene allineata con la stessa sequenza audio e il consenso a maggioranza applica solo diteggiature sostenute da piu riferimenti;
- conflitti senza maggioranza restano da verificare e non alimentano il modello locale: la singola tab non viene trattata come verita.

## Alpha 0.43.0

- MusicBrainz non viene più usato come corrispondenza cieca: la ricerca strutturata interpreta `artista - titolo`, richiede release group di tipo album, esclude compilation e scarta live, remix, demo, cover, edit e versioni simili;
- ogni risultato mostra confidenza d'identità, release album e motivo della corrispondenza; se non esiste una versione sufficientemente pulita, RiffPath non propone un falso originale.

## Alpha 0.42.0

- il trasporto del brano intero comprende anche silenzi e coda del backing, parte dall'inizio dell'audio e non si blocca se il file non è decodificabile: la pratica visiva/metronomo resta disponibile con un errore esplicito;
- l'allineamento tab usa una sequenza monotona con inserimenti/mancanze, evitando il riuso della stessa nota nei riff ripetuti e mostrando copertura, note mancanti, extra e diteggiature coincidenti;
- la scheda di trascrizione offre ricerche esterne Songsterr, Ultimate Guitar, MuseScore e Soundslice: l'import resta volontario tramite MusicXML esportato legalmente, senza scraping o download automatici;
- il modello corda/tasto apprende solo da eventi confermati dall'utente o da un confronto esterno con almeno il 90% di accordo, mantenendo separati i candidati non verificati.

## Alpha 0.41.0

- aggiunta la calibrazione hardware loopback: impulsi ASIO sull’uscita Left, ritorno sull’ingresso selezionato, mediana e jitter su otto campioni;
- lo score usa l’offset loopback verificato quando il percorso audio coincide, altrimenti ripiega sulle latenze dichiarate dai driver;
- la misura basata sulla reazione dell’utente resta esclusa dal punteggio.

Per usarla: collega **Scarlett Line Output Left/1 → Input 2/INST** con un jack mono 6,3 mm, abbassa il volume, disattiva Direct Monitor e usa la stessa uscita Scarlett come riferimento durante gli esercizi.

## Alpha 0.40.0

- il timing degli esercizi separa il delta raw catturato dalla Scarlett dalle latenze hardware d’ingresso/uscita;
- lo score corregge solo il percorso audio misurato e non applica più la reazione umana della calibrazione guidata;
- ogni tentativo conserva delta raw e offset hardware per la validazione successiva.

## Alpha 0.39.0

- la missione ora mostra separatamente precisione, timing e articolazione mancanti: il report spiega esattamente perché non è ancora “mastered”;
- il micro-riff porta sempre alla missione completa e le soglie guidano la progressione senza bloccare la modalità libera;
- il Percorso permette di provare comunque una missione successiva, mantenendo visibile lo stato non ancora consolidato;
- nei progetti importati è disponibile il selettore **Brano completo** oltre alle sezioni didattiche, con una timeline unica sincronizzata all’audio originale;
- controlli e coach sono raccolti in un pannello richiudibile per lasciare la lettura realtime in primo piano.

## Alpha 0.38.2

- separata nell’interfaccia la latenza dell’uscita audio dall’offset timing facoltativo, evitando di chiamare “compensazione” una misura che non modifica l’input;
- esplicitato che pitch e timing vengono valutati sull’ingresso dry della Scarlett e che l’offset resta a zero per una misura grezza.

## Alpha 0.38.1

- corretto il drift cumulativo della tablatura live: note, linea gialla e posizione di riproduzione usano ora la stessa scala in pixel anche dopo un ridimensionamento della finestra;
- chiarito nel report che il micro-riff è una correzione mirata e che lo sblocco della missione seguente richiede il completamento della missione intera.

## Alpha 0.38

- telemetria locale di validazione versionata: frame detector ASIO/WASAPI, onset, pitch, confidenza, timing, latenza, finestre scartate e tentativi della sessione;
- archivio IndexedDB dedicato con fallback locale, esportazione JSON/CSV e privacy esplicita: nessun campione audio viene salvato;
- benchmark uno-a-uno per fixture annotate, con precisione, recall, F1, falsi positivi, eventi mancati, errore di timing e latenza media;
- documentazione operativa in `docs/validation-telemetry.md` per raccogliere sessioni reali e trasformarle in fixture “golden”.
- build Windows aggiornata con la telemetria inclusa e versioni Alpha precedenti conservate nella cartella `release/`.

## Alpha 0.36

- analisi ASIO separata dal callback realtime: il monitoring resta sul buffer Focusrite da 192 campioni mentre pitch e accordi usano ring buffer dry da 4096/8192 campioni;
- corretto il rilevamento delle corde basse, ora verificato alimentando il motore nativo con chunk hardware da 4 ms: E2 rilevato a 82,407 Hz;
- telemetria polifonica nativa per power chord e accordi aperti, riutilizzata dallo scoring degli accordi incompleti;
- timestamp di cattura e onset prodotti nel processo audio e sincronizzati con il clock dell'interfaccia, senza usare l'istante variabile di arrivo IPC;
- pitch e polifonia elaborati su un worker nativo a 20 Hz, senza bloccare il thread ASIO;
- build nativa riproducibile e autotest obbligatorio prima del packaging Windows; prova reale Focusrite USB ASIO completata a 48 kHz, 192 campioni e 10,58 ms dichiarati.

## Alpha 0.35

- importazione multipla dell'intera raccolta audio in una sola operazione;
- copia dei file nell'archivio stabile dei dati utente Windows, separato dalla cartella della singola Alpha;
- associazione automatica tra nome del file e catalogo didattico, con scelta esplicita dalla scheda del brano;
- nuova vista **File caricati** per controllare gli abbinamenti e avviare l'analisi senza ricaricare il file;
- indicatore nel catalogo per le canzoni già presenti; analisi sequenziale per proteggere RAM e GPU.

## Alpha 0.34

- nuova Playlist per me contestuale, divisa fra brani suonabili ora, progetti vicini e obiettivi futuri;
- difficoltà indipendente per riff, sezioni ritmiche, brano completo e assolo, con progressione sempre crescente;
- alternative ordinate in base al livello e alla tecnica che il coach sta allenando, senza bloccare l’importazione di nessun brano;
- accordatura, genere, punto d’ingresso e prossimo traguardo visibili su ogni proposta;
- aggiunti Dream Theater, Opeth e ulteriori progetti Parkway Drive al catalogo avanzato;
- ingressi graduali dedicati, fra cui gli arpeggi clean di Harvest e Windowpane e i riff rallentati di Pull Me Under e As I Am.

### Alpha 0.33.1

- l’header desktop rispetta dinamicamente la safe area dei controlli finestra di Windows/Linux, senza coprire XP, lingua o profilo.

## Alpha 0.33

- tutor didattico causale con priorità unica: distingue note mancate o vicine, accordi incompleti, attacchi extra, timing sistematico e problemi di articolazione;
- feedback live specifico su anticipo, ritardo, nota attesa e posizione corda/tasto, evitando di presentare come certe le informazioni che il solo audio non può determinare;
- prescrizione automatica dopo ogni sessione con velocità, modalità, loop, ripetizioni e criterio misurabile di riuscita;
- memoria dei pattern ricorrenti e andamento rispetto alle prove precedenti della stessa lezione;
- retry intelligente che configura direttamente l’esercizio consigliato;
- report Tutor responsive con causa probabile, indicazione tecnica e conteggio separato degli attacchi extra.

## Alpha 0.32

- post-processing specifico per chitarra: rimozione degli eventi impossibili, fusione dei frammenti e raggruppamento degli attacchi simultanei;
- diteggiatura ottimizzata globalmente sull’intera frase e sugli accordi, con vincolo di una nota per corda e penalità per salti o allungamenti innaturali;
- accordi polifonici conservati dalla trascrizione fino alla missione, senza ridurli alla sola nota più forte;
- affidabilità per evento e revisione guidata di segnali deboli, note troppo brevi, pitch instabile o posizioni non suonabili;
- confronto con tablature MusicXML esportate legalmente: allineamento delle note, percentuale di accordo e applicazione selettiva delle sole diteggiature verificate;
- ricerca esterna di tablature su Songsterr dalla scheda MusicBrainz, senza scraping o download automatico di materiale protetto;
- active learning locale: ogni correzione manuale viene conservata sul PC e pesa sulle scelte corda/tasto delle trascrizioni successive;
- flusso demo completo verificato in browser reale fino alla creazione e apertura della missione.

## Alpha 0.31

- backend **ASIO nativo** opzionale tramite helper isolato .NET/NAudio e IPC Electron;
- rilevamento automatico dei driver installati, con Focusrite USB ASIO selezionato di default;
- percorso reale Scarlett Input 2 → DSP → Scarlett Output 1–2, separato dal renderer;
- preset Clean, Crunch e High Gain elaborati nel callback ASIO con gate, preamp, saturazione, filtri cabinet, delay/room e limiter morbido;
- telemetria dry monofonica inviata al motore didattico per pitch, onset, meter e accordatore;
- controllo live di preset, volume, monitoring e pannello del driver Focusrite;
- fallback WASAPI conservato per il percorso Scarlett → FiiO, che non può condividere lo stream del driver Focusrite;
- prova hardware riuscita: 48 kHz, buffer 192 campioni / 4,0 ms, latenza playback dichiarata 10,58 ms, Input 2 e Output 1–2.

## Alpha 0.30

- profilo **Ultra bassa latenza** che richiede un percorso da 5 ms a input, monitoring, backing e metronomo;
- fallback **Più compatibile** selezionabile anche durante l’ascolto, con riavvio controllato del grafo audio;
- diagnostica completa del percorso: latenza input, quantum del grafo, base/output e totale stimato;
- identificazione esplicita di WASAPI condiviso nell’app Windows e dei percorsi split Scarlett → FiiO;
- punteggio di salute con suggerimenti contestuali su latenza, ricampionamento e finestre perse;
- preferenza audio persistente e inclusa nei backup portatili;
- laboratorio virtuale e cambio profilo verificati senza errori console; 129 test automatici superati.

## Alpha 0.29

- rallentamento 50–110% con pitch lock: la velocità cambia senza trasporre il brano;
- loop A–B affidato al clock Web Audio, indipendente dagli FPS dell’interfaccia;
- crossfade equal-power ai confini del loop per evitare click e discontinuità;
- seek diretto sulla timeline, disponibile anche durante la riproduzione;
- cache locale delle sezioni elaborate per cambi velocità e ripetizioni più rapidi;
- diagnostica della deriva residua fra clock audio e animazioni;
- 126 test automatici superati e flusso reale verificato senza errori console.

## Alpha 0.28

- nuovo **Studio Brani** senza blocchi didattici, con progetti raggruppati e sezioni apribili immediatamente;
- rallentamento, loop A–B preciso e stato di pratica persistenti per ogni estratto;
- Tone Match automatico indipendente per ogni sezione, con confidenza e correzione manuale;
- cambio del preset quando si apre una nuova sezione, mantenendo separata l’analisi dry;
- coach adattivo anche sui brani personali: obiettivi su pitch/timing, loop suggeriti e incremento del tempo a passi del 5%;
- generazione automatica di micro-riff dai punti deboli e ritorno guidato alla sezione originale;
- avanzamento alla sezione successiva e priorità automatica a parti nuove o meno accurate;
- velocità, loop e progressi dei brani inclusi nel backup portatile;
- flusso demo completo verificato in browser reale a 1440 e 700 px senza errori console;
- 123 test automatici superati.

## Alpha 0.25

- backup portatile `.riffpath` di missioni personali, preferenze e backing audio collegate;
- anteprima del contenuto e conferma esplicita prima del ripristino;
- validazione di struttura, lezioni, impostazioni, indici e dimensioni audio prima di modificare i dati locali;
- ripristino non distruttivo: i progetti vengono uniti al profilo esistente;
- flusso export/import/ripristino verificato in browser reale senza errori console;
- 120 test automatici superati.

## Alpha 0.24

- banco automatico con 13 controlli deterministici su pitch E2–E4, soglie, clipping, rumore e timing;
- tecniche modificabili per ogni evento: palm mute, hammer-on, pull-off, slide, bend e vibrato;
- simboli tecnici conservati nelle missioni e mostrati in tablatura;
- istruzioni contestuali nel pannello della prossima azione;
- 117 test automatici superati.

## Alpha 0.23

- laboratorio virtuale che riproduce un riff nel percorso real-time senza chitarra o permesso microfono;
- analisi, pitch, articolazione, meter e Tone Engine esercitati dalla stessa pipeline usata dall'hardware;
- test indipendente dell'uscita selezionata con tono a 440 Hz;
- prova browser end-to-end: segnale pulito, E2 rilevato a 82,4 Hz e monitoring effetti attivato senza errori;
- 115 test automatici superati.

## Alpha 0.22

- hotfix 0.22.1: acquisizione stereo della Scarlett, selezione automatica o manuale Input 1/Input 2 e meter diagnostici separati;
- monitoring effetti real-time separato dall'analisi dry, con noise gate, preamp, saturazione, EQ, cabinet, room/delay e limiter;
- tre preset iniziali Clean, Crunch e High Gain modificabili durante la sessione;
- selezione separata di Scarlett come ingresso e FiiO/altro DAC come uscita, condivisa anche da backing track e metronomo;
- monitor disarmato a ogni connessione e avviso esplicito di spegnere Direct Monitor sulla Scarlett;
- stima della latenza del percorso cuffie e volume d'uscita conservato localmente;
- profilo timbrico stimato automaticamente dal brano o dallo stem di chitarra, modificabile nell'editor e associato alla missione importata;
- modalità libera esplicita: curriculum e coach consigliano, ma non bloccano brani personali o importazione;
- pannello Suono verificato in browser reale senza errori in console; 112 test automatici superati.

## Alpha 0.21

- curriculum ampliato da 8 a 12 missioni e organizzato in tre capitoli progressivi;
- nuova missione di pennata in quarti su G–D–Em–C, con indipendenza tra mano destra e cambio di forma;
- nuova missione di strumming in ottavi su Em–C–G–D, con griglia 1-e-2-e e alternanza giù/su;
- primo arpeggio completo: sedici note su quattro accordi, dalla corda di basso alla voce alta;
- primo groove rock sincopato E5–G5–A5, con battere, levare, spazi contati e palm muting;
- quattro lezioni teorico-pratiche in sei fasi e quattro nuove animazioni vettoriali controllabili;
- coach esteso a strumming, arpeggio e sincopi con brani compatibili selezionati automaticamente;
- sessione sincopata verificata end-to-end: 11/11 attacchi, 100% precisione, 0 ms medi e articolazione 100%;
- layout verificato a 680 px senza overflow e 108 test automatici superati.

## Alpha 0.20

- accordatore ad alta precisione accessibile dalla navigazione e dal pannello timing, senza entrare in una lezione;
- modalità accordatura standard e cromatica, riferimento A4 regolabile da 436 a 444 Hz e frequenze bersaglio aggiornate in tempo reale;
- analisi dedicata su finestra da 8192 campioni, in parallelo al percorso di scoring a bassa latenza, con mediana robusta, confidenza e controllo del jitter;
- indicazione a 0,1 cent, soglia verde a ±3 cent e conferma della corda solo dopo circa mezzo secondo di stabilità;
- checklist interattiva delle sei corde E–A–D–G–B–E, diagnostica del livello e selezione dell'ingresso audio;
- secondo capitolo del percorso con progressione G–D–Em–C, diagrammi animati delle quattro forme e indicazione della corretta corda di basso;
- riff didattico di 16 beat a 64 BPM che porta direttamente dalla spiegazione alla pratica sincronizzata;
- 104 test automatici e verifica browser desktop/responsive senza errori in console.

## Alpha 0.19

- il coach trasforma automaticamente le note deboli dell'ultima missione in un micro-riff originale e locale;
- ogni esercizio conserva il gesto problematico, aggiunge il contesto musicale adiacente e ripete la frase tre volte;
- percorso guidato completo **teoria → micro-riff mirato → missione intera**, con CTA e motivazione esplicite;
- tablatura, manico e highway usano gli stessi eventi generati e restano sincronizzati al clock Web Audio;
- i risultati del micro-riff alimentano la cronologia dell'abilità originale, ma non sbloccano da soli la missione successiva;
- report dedicato con verdetto di riparazione e ritorno diretto alla missione completa;
- generazione, mapping delle note deboli e sicurezza della progressione coperti da test automatici;
- flusso a 15 eventi verificato in browser reale al 110%, con 100% di precisione, report adattivo e layout responsive senza overflow.

## Alpha 0.18

- coach giornaliero realmente adattivo, basato sulla cronologia della singola abilità e non soltanto sull'ultima sessione globale;
- decisioni distinte per nuova abilità, consolidamento, recupero di precisione, timing o articolazione e ripasso intelligente;
- ripasso dilazionato dopo 4–7 giorni in base al margine di padronanza, con priorità immediata se un ripasso fallisce;
- composizione della sessione modificata automaticamente: riscaldamento, spiegazione e velocità rispondono alla debolezza rilevata;
- brano del giorno deterministico e compatibile con tecnica e livello, mantenendo la ricerca su fonti autorizzate o file personali;
- pannello **Decisione del coach** con evidenza, metriche, trend e affidabilità del profilo;
- cronologia locale estesa a 100 sessioni per sostenere i richiami nel tempo;
- controllo velocità corretto a passi del 5%, così prescrizioni come 65% e 85% corrispondono alla riproduzione reale;
- 9 scenari adattivi coperti da test automatici e profili nuovo/recupero/ripasso verificati in browser reale.

## Alpha 0.17

- nuovo pannello **Archivio locale** accessibile da Setup, con inventario dei backing audio conservati in IndexedDB;
- spazio occupato da RiffPath, quota locale stimata, file, collegamenti e spazio recuperabile visibili a colpo d'occhio;
- raggruppamento delle missioni che condividono lo stesso progetto audio, con nomi delle sezioni collegate;
- file referenziati marcati come protetti e privi di azioni distruttive;
- rilevamento esplicito di backing mancanti, senza impedire la pratica con tablatura e metronomo;
- eliminazione singola e pulizia globale degli orfani entrambe protette da doppia conferma;
- layout responsive verificato a 680 px senza overflow orizzontale;
- classificazione inventario coperta da test automatici e flussi IndexedDB verificati in browser reale.

## Alpha 0.16

- mappa del brano direttamente sulla waveform, con un massimo di otto sezioni nominate;
- tipi didattici per intro, strofa, ritornello, riff, bridge, assolo, outro e sezioni personalizzate;
- posizione, nome e durata in battute modificabili per ogni sezione;
- validazione immediata di nomi, durata e sovrapposizioni, rappresentate anche visivamente sulla waveform;
- creazione in blocco di più missioni dallo stesso progetto, oppure salvataggio della sola sezione attiva;
- metadati della sezione conservati nella missione e mostrati nella libreria personale;
- tutte le missioni del progetto condividono una sola copia del backing audio in IndexedDB;
- cancellazione referenziale: l’audio viene eliminato soltanto dopo la rimozione dell’ultima sezione collegata;
- flusso demo verificato con Intro 00:08–00:12 e Ritornello 00:12–00:16, due missioni e un solo blob audio.

## Alpha 0.15

- nuova missione progressiva **Due mondi aperti**, dedicata al cambio Em–G su tutte e sei le corde;
- lezione teorico-pratica in sei fasi su radice, terza, quinta, diteggiatura, corde libere e cambio di forma;
- diagramma vettoriale animato Em ⇄ G con controllo manuale, velocità ridotta e supporto `prefers-reduced-motion`;
- accordi completi valutati per funzione armonica essenziale, indipendentemente dall'ottava rilevata;
- tablatura, manico e highway rappresentano ora simultaneamente l'intera forma a sei corde;
- feedback live separato per radice, terza e quinta, con suggerimento mirato sulla componente mancante;
- stabilizzazione post-attacco: la finestra polifonica non può più valutare un ibrido tra accordo precedente e successivo;
- cambio sintetico Em→G verificato end-to-end con due eventi centrati consecutivi e forma G valutata a +109 ms.

## Alpha 0.14

- riconoscimento polifonico real-time dedicato ai power chord, eseguito nel worker audio senza rallentare il pitch monofonico;
- verifica simultanea di fondamentale e quinta, con ottava facoltativa e tolleranza per armoniche aggiuntive;
- attacchi degli accordi stabilizzati su più finestre conservando il timestamp originale per uno scoring accurato;
- power chord rappresentati come forme complete e sincronizzate in tablatura, manico, istruzioni e pannello live;
- indicatori separati per radice e quinta e messaggi mirati quando manca una componente;
- E5 sintetico verificato end-to-end come E2 + B2 + E3; analisi polifonica media 2,75 ms, massimo 4 ms.

## Alpha 0.13

- Demucs restituisce ora sia `guitar.wav` per la trascrizione sia `no_guitar.wav` per la pratica;
- lo stem senza chitarra viene salvato automaticamente come backing della missione;
- fallback trasparente al mix originale quando uno stem complementare non è disponibile;
- pipeline di importazione esplicita: **Chitarra isolata + backing pulita**;
- controllo di pratica distinto tra **Backing senza chitarra** e **Brano originale**;
- eliminazione del progetto applicata anche allo stem complementare persistito;
- flusso RTX 5070 Ti verificato realmente attraverso Electron, IPC, Demucs, editor e IndexedDB.

## Alpha 0.12

- audio sorgente delle missioni personali archiviato localmente in IndexedDB, separato dai dati del profilo;
- backing track ripristinata automaticamente dopo il riavvio e collegata tramite ID stabile;
- riproduzione programmata sullo stesso clock Web Audio di metronomo e viste, non tramite timer della UI;
- count-in, velocità, pausa, reset e loop applicati anche alla backing track;
- volume dedicato, interruttore e stato esplicito `SINCRONO` nella schermata di pratica;
- fallback senza blocchi quando il blob audio manca: la tablatura rimane utilizzabile;
- eliminazione della missione estesa al relativo audio locale;
- calcoli di offset, durata e count-in coperti da test automatici.

## Alpha 0.11

- editor ritmico per scegliere liberamente un estratto di 2, 4 o 8 battute sulla waveform;
- quantizzazione selezionabile a quarti, ottavi, sedicesimi oppure timing libero;
- correzione diretta di beat e durata, oltre a corda e tasto, per ogni evento trascritto;
- anteprima della tablatura posizionata secondo il tempo reale dell'estratto invece che per semplice indice;
- missioni importate salvate localmente e riapribili dalla nuova sezione **Le mie missioni**;
- eliminazione protetta da un secondo passaggio di conferma;
- trasformazioni ritmiche e persistenza coperte da test automatici.

## Alpha 0.10

- analisi dell'articolazione in tempo reale: durata, sustain e decadimento di ogni attacco;
- obiettivi distinti per note lasciate risuonare, power chord e palm muting corto;
- associazione automatica dell'inviluppo audio alla nota valutata, senza doppi conteggi;
- report di fine sessione con precisione dell'articolazione, durata media, decadimento e regolarità degli attacchi;
- padronanza e avanzamento ora richiedono anche la tecnica corretta nelle missioni pertinenti;
- timestamp del pitch centrato sull'intera finestra di analisi, eliminando circa 16 ms di errore sistematico;
- simulazione didattica completa anche senza chitarra collegata, inclusi gli indicatori di articolazione.
- isteresi sul pitch: un salto isolato o un errore d'ottava non spezza più la nota misurata;
- inseguimento dell'inviluppo anche quando il pitch svanisce durante la coda del suono;
- diagnostica live del segnale con indicazioni per gain debole, troppo alto o pitch instabile.

## Alpha 0.9

- sei lezioni guidate complete, una per ogni missione fondamentale;
- sequenza didattica coerente: comprendi, osserva, controlla, imita, riff e consolida;
- atlante vettoriale animato per pulsazione, diteggiatura, cambio corda, pennata alternata, power chord e palm muting;
- controlli manuali dell’animazione, velocità dimezzabile, navigazione con frecce ed `Esc`;
- criteri di padronanza specifici per missione, basati contemporaneamente su precisione e timing;
- coach contestuale che cambia spiegazione, suggerimento e obiettivo con la missione attiva;
- percorso aggiornato con soglie di precisione e timing sempre visibili.

## Alpha 0.8

- acquisizione live tramite `AudioWorklet`, con analisi del pitch in un Web Worker separato;
- timestamp dell’ingresso ricondotti al clock Web Audio per valutare la nota nel momento in cui è stata suonata;
- matching univoco delle note e scoring di pitch e timing senza doppi conteggi;
- calibrazione reale su sei impulsi, stima robusta della compensazione e misura del jitter;
- diagnostica di sample rate, finestra, hop, cadenza, latenza e frame scartati;
- lezione guidata completa sui power chord: teoria, illustrazione vettoriale, animazione controllabile, preparazione, esercizio e riff;
- supporto a `prefers-reduced-motion`, controlli da tastiera e layout responsive;
- ricerca dei metadati tramite MusicBrainz e collegamenti alle fonti ufficiali per ascoltare o acquistare il file;
- download diretto da Openverse e Internet Archive con licenza/provenienza visibili e conferma obbligatoria per i diritti non dichiarati.

## Funzioni già disponibili

- percorso progressivo con missioni sbloccabili, piano giornaliero adattivo, XP, serie e report;
- catalogo didattico di oltre 50 brani rock e metal, collegabile ai file locali dell’utente;
- clock musicale indipendente dagli FPS, metronomo, count-in, loop e velocità 50–110%;
- tablatura, manico e note highway sincronizzati;
- importazione MP3/WAV/FLAC/OGG/M4A, waveform e stima BPM;
- separazione locale della chitarra con Demucs `htdemucs_6s` e CUDA su GPU NVIDIA;
- trascrizione offline con Basic Pitch, editor iniziale corda/tasto e conversione in missione;
- riff demo originale utilizzabile senza file personali.

## Avvio

```powershell
npm install
npm run dev
```

Per avviare la finestra desktop:

```powershell
npm run dev:desktop
```

Nel pannello di importazione, **Installa motore chitarra** crea un runtime isolato nei dati locali dell’app. Su RTX 50 la configurazione usa PyTorch CUDA 13; il download iniziale è di circa 2 GB e il modello Demucs viene poi memorizzato in cache.

Se non hai ancora un file audio, scegli **Demo chitarra isolata**, avvia la trascrizione, correggi la bozza se necessario e premi **Crea la missione**.

Test e build:

```powershell
npm test
npm run build
```

## Controlli

- `Spazio`: avvia o mette in pausa la sessione.
- `Invio`: simula la nota corretta, utile senza chitarra collegata.
- `Attiva chitarra`: richiede l’accesso all’ingresso audio selezionato.

## Musica online e diritti

RiffPath non estrae file dalle cache protette dei servizi streaming. Spotify e YouTube Music vengono usati come destinazioni d’ascolto; Bandcamp e Qobuz come possibili negozi di file; MusicBrainz fornisce metadati. Il file acquistato o già posseduto viene poi associato localmente al brano. Openverse e Internet Archive sono le fonti integrate per download diretti: Archive mostra uploader, provenienza e stato dei diritti, richiede una conferma per ogni file privo di dichiarazione e non associa automaticamente un download il cui fingerprint non coincide con il brano richiesto.

## Limitazioni note

- Il rilevatore live combina pitch monofonico e analisi polifonica euristica: power chord e accordi aperti sono supportati, ma voicing densi, forte distorsione e tecniche sovrapposte richiederanno un modello polifonico più avanzato.
- La calibrazione e la qualità del rilevamento dipendono da driver, buffer e segnale dell’interfaccia audio e vanno verificate con hardware reale.
- Lo stem `guitar` di Demucs è sperimentale e può contenere bleed o artefatti nei mix densi.
- Il primo avvio del modello richiede connessione; le elaborazioni successive sono locali.
- Diteggiatura e trascrizione sono bozze assistite: l’editor permette già correzioni, ma ritmo, durata e sezioni richiedono ulteriori strumenti.
- La beta VST3 esegue una scansione isolata dei metadata, ma non carica ancora plugin di terze parti nel sidecar: finché non esiste un probe nativo di bus, latenza e stabilità, i candidati restano offline e il monitoring usa l’equivalente `ToneRig` integrato.
