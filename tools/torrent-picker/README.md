# RiffPath Torrent Picker

Modulo separato per ricercare e selezionare torrent che sei legalmente autorizzato a scaricare. Non è collegato automaticamente al catalogo commerciale di RiffPath.

## Servizi locali

- Prowlarr: `http://127.0.0.1:9696`
- qBittorrent: `http://127.0.0.1:8080`

Lo script rifiuta endpoint non locali. Le credenziali rimangono in `config.json`, escluso da Git.

## Primo avvio

1. Avvia `run.ps1` con PowerShell.
2. Il launcher crea immediatamente `config.json` copiando `config.example.json`, prima di preparare Python.
3. Al termine del primo avvio, chiudi l'applicazione e inserisci in `config.json`:
   - API key di Prowlarr;
   - utente e password della WebUI qBittorrent;
   - un User-Agent MusicBrainz con un contatto valido.
4. Avvia nuovamente `run.ps1`.

Il launcher crea un ambiente Python isolato in `.venv` e installa soltanto `requests`.
Se vuoi preparare tutto senza aprire l'interfaccia, esegui `run.ps1 -SetupOnly`.

## Flusso prudente

1. Incolla l'elenco `Artista: Brano 1, Brano 2` oppure una riga per brano
   (`Artista - Brano`, `Artista — Brano`, `Artista | Brano`). Sono accettati
   anche elenchi numerati, punti Markdown e righe tab-separate.
2. Risolvi album e metadata tramite MusicBrainz.
3. Cerca manualmente la release in Prowlarr.
4. Scegli esplicitamente un risultato.
5. Il torrent viene aggiunto a qBittorrent **fermo**.
6. Solo se tutte le tracce richieste corrispondono, lo script mantiene attivi
   esclusivamente gli audio richiesti e disabilita copertine, CUE, log, testi e
   qualunque altro file.
7. In questa versione `resume_after_selection` è `false`: controlla il risultato e avvialo manualmente in qBittorrent.

I risultati dei diversi indexer vengono alternati automaticamente, mantenendo
l'ordine per score all'interno di ciascun provider. Puoi disattivare questo
comportamento impostando `mix_indexer_results` a `false` in `config.json`.
Prima di ogni ricerca l'app legge i torrent già presenti in qBittorrent e
nasconde le release duplicate tramite infohash o titolo quasi identico; edizioni
realmente diverse dello stesso album restano visibili.
Il controllo include anche i nomi dei file audio già elencati nei torrent: se
tutti i brani richiesti sono presenti, l'album viene marcato `GIÀ PRESENTE` e
la ricerca non viene eseguita.
Live, bootleg, compilation, raccolte e tribute vengono esclusi prima del
ranking. Se MusicBrainz non trova un album studio affidabile, la ricerca usa
`artista + brano` invece di assegnare una compilation arbitraria.

Per eseguire i test:

```powershell
.\.venv\Scripts\python.exe -m unittest -v test_torrent_batch_v2.py
```

Per controllare configurazione e login senza cercare o aggiungere torrent:

```powershell
.\.venv\Scripts\python.exe diagnose_connections.py
```

Il login supporta sia la risposta storica `200 Ok.` sia la risposta vuota
`204` di qBittorrent 5.2.x, verificando sempre la sessione con una chiamata
API in sola lettura.

Il file originale ricevuto è documentato in `ORIGINAL_README.md`.
