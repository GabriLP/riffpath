# RiffPath su Linux e CachyOS

La build Linux mantiene lo stesso renderer, database e formato di backup della build Windows. I componenti specifici della piattaforma sono:

- audio nativo Rust tramite PipeWire, con callback realtime e buffer preallocati;
- trascrizione Rust/ONNX su CPU (DirectML rimane disponibile soltanto su Windows);
- `fpcalc` fornito dal pacchetto di sistema `chromaprint`;
- Demucs in un virtualenv Linux separato (`demucs-runtime/bin/python`).

## Prerequisiti CachyOS

```bash
sudo pacman -S --needed base-devel nodejs npm rust pipewire pipewire-audio wireplumber dbus chromaprint alsa-lib clang pkgconf
```

Per compilare CPAL con PipeWire servono gli header di sviluppo. Su Arch/CachyOS sono inclusi nei pacchetti `pipewire` e `dbus`; `clang` e `pkgconf` sono usati dai binding Rust.

Verificare prima della build:

```bash
systemctl --user --now enable pipewire pipewire-pulse wireplumber
pw-cli info 0
rustc --version
node --version
```

## Sviluppo

```bash
npm ci
npm run build:linux-audio
npm run build:transcription
npm run dev:desktop
```

L'host nativo usa ingresso e uscita PipeWire predefiniti a 48 kHz. Il buffer richiesto è 128 frame; si può cambiare senza ricompilare:

```bash
RIFFPATH_AUDIO_BUFFER_FRAMES=64 npm run dev:desktop
```

Usare 64 frame solo se `pw-top` non mostra `ERR` o xrun. Il valore 128 equivale a 2,67 ms per quantum a 48 kHz; RiffPath mantiene due quantum nel ring di monitoring per assorbire la sincronizzazione tra cattura e riproduzione. Con input, ring e output la stima iniziale è circa 10,7 ms, da confermare con un loopback fisico.

Per selezionare l'eseguibile Chromaprint manualmente:

```bash
RIFFPATH_FPCALC=/usr/bin/fpcalc npm run dev:desktop
```

## Pacchetto

```bash
npm run package:linux
```

Produce un'AppImage in `release/`. Per un pacchetto Arch/CachyOS:

```bash
npm run package:linux:pacman
```

## Controllo della latenza

Durante una sessione aprire un altro terminale:

```bash
pw-top
```

Controllare `RATE=48000`, il quantum richiesto e l'assenza di errori. La latenza mostrata da RiffPath è una stima software; prima di confrontarla con ASIO va eseguita una misura round-trip reale. Il loopback automatico esistente usa l'host ASIO ed è quindi ancora Windows-only.

## Migrazione dei dati

Esportare un backup `.riffpath` v2 su Windows e ripristinarlo su Linux. Non copiare direttamente la cartella Electron `userData`: la sua posizione cambia tra i sistemi operativi e il backup gestisce i percorsi portabili.

## Limiti della prima build

- selezione avanzata delle porte PipeWire: usare temporaneamente `wpctl` o `qpwgraph` per cambiare i dispositivi predefiniti;
- loopback hardware automatico non ancora implementato nell'host PipeWire;
- ONNX usa CPU su Linux; CUDA/ROCm saranno backend successivi;
- i VST3 Linux vengono indicizzati, ma restano metadata-only finché non viene aggiunto un probe nativo Linux.
