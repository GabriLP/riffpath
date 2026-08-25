# Validazione locale del detector

RiffPath salva localmente una traccia strutturata delle sessioni di pratica per poter misurare il comportamento del riconoscimento quando viene collegata una chitarra reale.

## Cosa viene raccolto

- timestamp monotono di ogni frame campionato;
- sorgente (`asio` o `wasapi`), livello, MIDI rilevato, frequenza, cents e confidenza;
- onset e pitch polifonici rilevati;
- latenza dell’analisi e numero di finestre scartate;
- dispositivo, canale, sample rate, buffer e latenza del percorso audio;
- note attese della lezione e tentativi dell’utente, comprese note errate, extra e timing.

I campioni audio del microfono non vengono salvati. Il sistema conserva gli eventi numerici necessari per valutare precisione, recall, falsi attacchi, timing e latenza.

## Come usare i dati

1. Avvia una lezione con la Scarlett collegata e suona normalmente.
2. Ripeti lo stesso riff almeno tre volte, prima lentamente e poi alla velocità abituale.
3. Apri `Setup → Archivio locale → Validazione locale`.
4. Esporta il JSON per l’analisi completa oppure il CSV per grafici e fogli di calcolo.

Il JSON è versionato (`schemaVersion: 1`) e può essere archiviato insieme alla versione dell’app. Le sessioni vengono salvate in IndexedDB; se IndexedDB non è disponibile viene usato un fallback limitato a 30 sessioni in `localStorage`.

## Benchmark riproducibile

`src/domain/validationBenchmark.ts` contiene il confronto uno-a-uno tra eventi annotati e onset rilevati. Quando saranno disponibili registrazioni reali annotate, potranno essere trasformate in fixture “golden” e inserite nei test automatici. Il confronto produce precisione, recall, F1, eventi mancati, falsi positivi, errore medio di timing, confidenza media e latenza media dell’analisi.

Per ora il sistema non considera una sessione reale come ground truth: raccoglie evidenza senza modificare automaticamente soglie o curriculum.
