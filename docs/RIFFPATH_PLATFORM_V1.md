# RiffPath Platform v1

## Runtime locale

- `riffpath.db` vive nella directory Electron `userData`, usa SQLite con WAL, foreign key e migrazioni versionate.
- Audio, tab e altri binari restano nel filesystem; il database conserva percorso relativo, SHA-256, dimensione e provenienza.
- Il main process importa il song vault legacy in modo idempotente. Il renderer invia una copia delle chiavi `riffpath-*` a SQLite e mantiene localStorage finché la migrazione non è confermata.

## Identificazione

`identifySong(file)` usa tag, `fpcalc` Chromaprint 1.6.1, AcoustID/MusicBrainz opzionale, catalogo locale e nome file. Per attivare AcoustID impostare `RIFFPATH_ACOUSTID_CLIENT_ID` con il client registrato per l’applicazione. Senza client ID il flusso resta operativo offline con confidenza inferiore.

La build Windows include `fpcalc.exe` x64 fissato e i relativi checksum in `tools/chromaprint/THIRD_PARTY_NOTICES.md`.

## Internet Archive

Il main process interroga Advanced Search e Metadata API, poi ispeziona i file reali dell’item. La priorità è FLAC, WAV, MP3, OGG, M4A; item metadata-only e file oltre 1 GB sono esclusi.

I download usano un file `.part`, eventi di avanzamento, cancellazione, magic bytes, checksum MD5/SHA-1 Archive, SHA-256 locale e rename atomico. I `.part` rimasti da un arresto del processo vengono rimossi al successivo avvio. Licenze aperte e pubblico dominio non richiedono conferma; diritti non dichiarati richiedono conferma per il singolo file.

## Tablature

`TabDocument v1` normalizza MusicXML e score AlphaTab/Guitar Pro: tempi, metri, ripetizioni, capo, accordatura, tracce, voci, accordi simultanei, legature e tecniche. I candidati dichiarano provider, versione, access mode, licenza e qualità. Songsterr, Ultimate Guitar, MuseScore e Soundslice restano discovery esterna: RiffPath non scarica arrangiamenti protetti.

Il consenso deduplica le fonti derivate e pesa identità, copertura, timing, formato e indipendenza. Ogni nota verificata conserva le fonti decisionali; soltanto conferme manuali ascoltate o consenso esterno forte sono marcati come apprendibili.

## Repertoire Passport

Il catalogo pilota contiene 30 manifest curati. Le soglie predefinite sono:

- Riff: due take, 75% tempo, 80% precisione, timing ≤160 ms.
- Accompagnamento: sezioni richieste, 85%, 82%, ≤140 ms.
- Brano completo: take completo, 95%, 85%, ≤130 ms.
- Performance: due take complete in memoria, 90%, ≤110 ms, articolazione richiesta.

La speed ladder usa 60/70/80/90/100 e cambia gradino dopo due esiti consecutivi. Le ripetizioni già padroneggiate hanno XP decrescente. Tutte le tecniche dei manifest hanno una micro-lezione locale.

## ToneRig e VST3

`ToneRig v1` è il contratto comune per Web Audio e ASIO. Il rig agisce soltanto sul monitoring; detector, pitch e timing restano dry. La UI offre calibrazione pickup/livello e automazioni Auto o Perform/MIDI CC11.

La scansione VST3 x64 avviene in un processo Node isolato e legge `moduleinfo.json` senza caricare il binario in Electron. Nessun percorso locale viene restituito al renderer. Un plugin resta candidato offline finché un probe nativo non ne verifica class ID, bus mono→stereo e latenza; catene non verificate non entrano nel percorso live. RiffPath non distribuisce plugin di terze parti.

## Backup v2

Il backup desktop v2 esegue checkpoint WAL e copia database, manifest e asset in streaming con indice e SHA-256. Il ripristino estrae e verifica prima in staging, viene applicato al riavvio e conserva i file precedenti in una directory `pre-restore-*` recuperabile. Il decoder v1 nel renderer resta disponibile per i backup legacy e per l’audio IndexedDB non ancora migrato.
