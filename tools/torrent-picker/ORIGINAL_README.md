# Batch Torrent Picker V2

Local helper for authorized torrent downloads using:

- MusicBrainz: resolve individual tracks to likely albums
- Prowlarr: search album releases
- qBittorrent: add a chosen release stopped, inspect files, deselect unwanted audio tracks, then resume

## Safety behavior

The app never blindly starts a selected release.

It adds the selected torrent **stopped/paused**, waits for metadata, matches filenames against the requested tracks, and:

- if every requested track matches: unwanted audio files get priority `0`, wanted files get priority `1`, then the torrent resumes;
- if even one requested track does not match: the torrent remains stopped and nothing is auto-deselected.

Non-audio extras such as cover art, `.cue`, and logs are left untouched.

## Setup

### 1. Install Python dependencies

```powershell
py -m pip install -r requirements.txt
```

### 2. First launch

```powershell
py torrent_batch_v2.py
```

A `config.json` file will be created.

### 3. Edit config.json

Fill:

```json
{
  "prowlarr_api_key": "...",
  "qbittorrent_username": "...",
  "qbittorrent_password": "...",
  "musicbrainz_user_agent": "BatchTorrentPicker/2.0 (contact: you@example.com)"
}
```

Use a real contact address in the MusicBrainz User-Agent.

Defaults:

- Prowlarr: `http://127.0.0.1:9696`
- qBittorrent WebUI: `http://127.0.0.1:8080`

## Input

```text
1. Artist A: Track One, Track Two
2. Artist B: Track Three
```

or:

```text
Artist A
- Track One
- Track Two
```

## Workflow

1. `Parse`
2. `Resolve MusicBrainz`
3. Inspect album groups
4. `Search albums`
5. Select the preferred Prowlarr result
6. `Add + keep requested tracks only`

## MusicBrainz cache

Resolved metadata is stored in:

```text
musicbrainz_cache.json
```

Deleting it forces a fresh metadata lookup.

## Matching threshold

`track_match_threshold` defaults to `0.72`.

If filenames are unusual, lower it slightly (e.g. `0.65`).
If you want stricter matching, raise it (e.g. `0.80`).

## Important

Use only with material you are legally authorized to download.
