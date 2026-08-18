# RiffPath — specifica prodotto alpha

## Visione

Trasformare la pratica della chitarra in un percorso leggibile, misurabile e motivante, mantenendo il gusto musicale dell’utente al centro. L’app insegna le fondamenta senza dare nulla per scontato e usa progressivamente riff e brani affini a rock classico, alternative, funk rock e metal.

## Utente iniziale

- Destrorso: mano sinistra sul manico, destra per pennata.
- Chitarra elettrica tipo Stratocaster.
- Conosce alcuni power chord ma riparte dalle fondamenta.
- Usa Windows e cuffie tramite DAC; aggiungerà un’interfaccia audio dedicata.

## Principi

1. Una sola azione primaria per schermata.
2. Feedback utile entro pochi millisecondi, giudizio didattico entro la fine della nota.
3. Il suono pulito alimenta il riconoscimento; il suono processato alimenta il monitoring.
4. Le tre viste — tab, manico, highway — condividono la stessa timeline.
5. La gamification premia costanza, pulizia e recupero dagli errori, non solo velocità.
6. Ogni trascrizione automatica è modificabile.

## Vertical slice 0.1

- Esercizio originale su una corda.
- Trasporto sincronizzato a BPM.
- Ingresso audio selezionabile.
- Pitch detection per note singole.
- Matching nota-obiettivo.
- Precisione, streak e XP persistente.
- Vista tab, manico e highway.
- Simulazione senza hardware.

## Curriculum iniziale

1. Postura, plettro, corde e accordatura.
2. Note pulite su corde libere e primi tasti.
3. Tempo, pause e pennata verso il basso.
4. Power chord e muting delle corde inutilizzate.
5. Cambi di posizione e ottavi.
6. Pennata alternata.
7. Accordi aperti essenziali.
8. Palm muting, sincopi e dinamica.
9. Riff completi a difficoltà adattiva.

## Importazione brani — milestone 0.2+

1. File MP3/WAV/FLAC locale.
2. Analisi di BPM, tonalità e sezioni.
3. Separazione stem della chitarra.
4. Trascrizione audio-MIDI.
5. Ottimizzazione MIDI → corde/tasti.
6. Editor di correzione.
7. Generazione backing track e lezione.

### Stato alpha 0.22

- Completati: file locale e demo integrato, decodifica, waveform, BPM, separazione guitar/no-guitar con Demucs, trascrizione Basic Pitch, mappa di sezioni nominate, quantizzazione, editor, missioni personali e backing sincronizzata. Il percorso real-time mantiene ora analisi dry e monitoring effetti separati, instrada chitarra/backing/metronomo verso la stessa uscita e associa un preset timbrico stimato a ogni brano importato. Il curriculum conta 12 missioni, ma la modalità libera non applica blocchi ai contenuti personali.
- Prossimi: misura round-trip su hardware reale, backend ASIO se necessario, NAM/VST3 opzionali, dinamica e accenti misurabili, nuovi accordi e backup/ripristino portabile.

## Metriche MVP

- Input visibile entro 50 ms dalla cattura.
- Accuratezza pitch ≥ 95% su note isolate pulite E2–E5 in ambiente controllato.
- Sessione avviabile senza configurazione tecnica dopo il primo setup.
- Un principiante comprende la nota successiva senza leggere un manuale.
