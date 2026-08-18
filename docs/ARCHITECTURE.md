# Architettura

## Scelta iniziale

Electron ospita una UI React/TypeScript. Web Audio gestisce il primo percorso di acquisizione e analisi monofonica. L’architettura mantiene separati il motore real-time e il processo offline di analisi dei brani.

```text
Interfaccia audio
      │
      ├── percorso real-time ──► pitch + forma/onset ──► scoring ──► UI React
      │
      └── monitoring ──► amp/effects ──► uscita cuffie

File locale ──► analisi leggera ──► IPC Electron ──► Demucs 6 stem ──► guitar.wav
                                                                    │
             tab ◄── MIDI ◄── worker Basic Pitch ◄──────────────────┘
```

## Moduli

- `src/audio`: acquisizione e analisi del segnale.
- `useGuitarInput` divide il `MediaStreamSource` prima di qualsiasi effetto: un ramo alimenta il worklet di analisi e viene silenziato in uscita; il secondo attraversa `toneEngine` e raggiunge esclusivamente il dispositivo di ascolto selezionato.
- `toneEngine` implementa noise gate nel worklet audio, preamp, waveshaper, EQ a quattro bande, filtri, cabinet e room a convoluzione, delay, feedback e limiter. Il master parte sempre a zero e viene disarmato quando l'ingresso viene chiuso.
- L'uscita selezionata tramite `setSinkId` è condivisa dal monitor effetti e dal clock di pratica, quindi chitarra processata, backing e metronomo arrivano allo stesso DAC.
- Il worker real-time mantiene due finestre: 2048 campioni per il pitch monofonico a bassa latenza e 8192 campioni, analizzati ogni quattro hop, per power chord, accordi aperti e accordatore. La finestra lunga viene attivata per il tuner solo quando il pannello è aperto e non modifica la latenza del percorso di scoring.
- L'accordatore converte la frequenza rispetto a un riferimento A4 configurabile, sceglie la corda standard o la nota cromatica più vicina e stabilizza fino a nove letture con mediana, deviazione assoluta mediana, soglie di livello e confidenza. Una corda è confermata soltanto dopo una misura stabile entro ±3 cent.
- I power chord richiedono MIDI esatti; gli accordi aperti richiedono le pitch class di radice, terza e quinta. In questo modo le duplicazioni di ottava e le diverse intensità delle sei corde non falsano lo scoring.
- `src/domain`: modello di lezione indipendente dalla UI.
- Il curriculum è una sequenza ordinata di unità raggruppate per capitolo. Ogni unità dichiara soglie di precisione, timing e articolazione; la lezione guidata associata usa sempre sei fasi, dalla spiegazione al riff e al consolidamento.
- Quarti, ottavi e sincopi condividono lo stesso modello di eventi a beat frazionari. Gli arpeggi restano monofonici, mentre strumming e power chord passano al matcher polifonico: timeline, tablatura, manico e scoring non richiedono percorsi UI separati.
- `src/components`: visualizzazioni sincronizzate.
- `electron`: shell desktop e permessi.
- worker Basic Pitch TypeScript/TensorFlow.js: trascrizione offline, oggi su backend CPU.
- worker Demucs 4.1: runtime Python 3.12 isolato, modello `htdemucs_6s`, CUDA automatica e fallback CPU; il job a due stem restituisce `guitar` alla trascrizione e `no_guitar` alla backing track.
- bridge Electron: converte il `File` scelto in un percorso solo nel preload, valida formato e percorso nel main process e restituisce al renderer esclusivamente i byte dello stem.
- I file integrati o creati in memoria attraversano un canale separato: massimo 512 MB, estensione validata e copia temporanea confinata nel job Demucs.
- `transcriptionEditing`: normalizza la sezione scelta, converte secondi e beat e applica la griglia ritmica selezionata senza dipendere dalla UI.
- `songSections`: risolve sezioni nominate in intervalli musicali, impedisce sovrapposizioni e conserva tipo, nome, posizione e numero di battute.
- `lessonFromTranscription`: estrae una linea guida monofonica nella sezione scelta, risolve gli eventi concorrenti per intensità e la converte nel modello `Lesson` condiviso dalle tre viste.
- `personalLessons`: valida e conserva fino a 30 missioni importate nel profilo locale, con sostituzione per ID ed eliminazione esplicita.
- `storageInventory`: unisce l'inventario dei blob IndexedDB alle missioni persistite e classifica progetti condivisi, orfani e riferimenti mancanti senza dipendere dalla UI.
- `StorageStudio`: presenta utilizzo, quota stimata e relazioni progetto-missione; espone solo eliminazioni di blob non referenziati, con conferma in due passaggi.
- `coachEngine`: aggrega i report per unità didattica, individua la dimensione debole, isola la cronologia della missione e decide tra apprendimento, recupero, consolidamento e ripasso dilazionato. La selezione del brano usa tecnica, livello, data e unità come seed deterministico.

- `remediation`: risolve gli ID deboli nella lezione sorgente, seleziona un breve contesto adiacente, compatta i vuoti e ripete la frase tre volte. Gli eventi conservano `sourceNoteId`, così il report del micro-riff aggiorna l'abilità originale senza essere scambiato per un tentativo completo del curriculum.

## Evoluzione audio

Il monitoring Web Audio/WASAPI è ora operativo e mostra una stima prudente di latenza combinando input, base/output latency e quantum di rendering. La verifica strumentale round-trip con la Scarlett resta necessaria. Se il percorso Scarlett → FiiO non soddisferà la soglia, verrà aggiunto un backend nativo Windows/ASIO mantenendo invariati modello dei preset e protocollo di eventi verso la UI. NAM/VST3 restano motori opzionali futuri, non dipendenze del riconoscimento.

## Persistenza

- Alpha: `localStorage` per XP, preferenze e metadati delle missioni; IndexedDB per i blob audio associati.
- La backing track viene decodificata al bisogno e programmata con `AudioBufferSourceNode` sullo stesso `AudioContext` del clock. Offset, count-in, playback rate e loop derivano dalla timeline musicale, non dai render React.
- Le missioni generate dallo stesso progetto condividono un `audioId`. La cancellazione usa il conteggio delle referenze nelle missioni persistite prima di rimuovere il blob da IndexedDB.
- L'inventario locale legge dimensione e metadati dei blob senza caricarne i byte in memoria; la pulizia bulk deduplica gli ID, usa una sola transazione e chiude sempre la connessione al database.
- La cronologia conserva fino a 100 report. Il coach usa il report più recente della singola abilità; una padronanza con margine ridotto scade dopo quattro giorni, una solida dopo sette, mentre un ripasso fallito torna immediatamente prioritario.
- MVP: SQLite locale per profilo, curriculum, tentativi, trascrizioni e cache di analisi.

## Sicurezza e privacy

- Elaborazione locale predefinita.
- Nessun upload automatico dei brani.
- Electron con `contextIsolation`, sandbox e Node disabilitato nel renderer.
- Permessi audio concessi solo alla cattura multimediale richiesta dall’utente.
- Asset e modello ML distribuiti con un protocollo `riffpath://` standard e sicuro; il resolver blocca i percorsi fuori dal bundle.
- I job Demucs usano directory temporanee univoche, eliminate al termine dopo una verifica del percorso.
