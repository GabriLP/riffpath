#!/usr/bin/env python3
"""
Batch Torrent Picker V2
=======================
Workflow:
1. Paste "Artist: Track A, Track B..."
2. Resolve tracks with MusicBrainz
3. Group requested tracks by album
4. Search each album through Prowlarr
5. Manually choose a candidate
6. Add it STOPPED/PAUSED to qBittorrent
7. Wait for metadata
8. Set priority=0 on files that do not match requested tracks
9. Resume only after file selection succeeds

Use only for content you are authorized to download.
"""

from __future__ import annotations

import hashlib
import io
import json
import math
import os
import re
import threading
import time
import tkinter as tk
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from pathlib import Path
from tkinter import messagebox, ttk
from typing import Any
from urllib.parse import parse_qs, urlparse

import requests


APP_DIR = Path(__file__).resolve().parent
CONFIG_PATH = APP_DIR / "config.json"
CACHE_PATH = APP_DIR / "musicbrainz_cache.json"
CACHE_SCHEMA_VERSION = 4

AUDIO_EXTS = {
    ".flac", ".mp3", ".m4a", ".aac", ".ogg", ".opus",
    ".wav", ".ape", ".alac", ".wma", ".aiff", ".aif"
}

DEFAULT_CONFIG = {
    "prowlarr_url": "http://127.0.0.1:9696",
    "prowlarr_api_key": "PUT_YOUR_PROWLARR_API_KEY_HERE",

    "qbittorrent_url": "http://127.0.0.1:8080",
    "qbittorrent_username": "admin",
    "qbittorrent_password": "PUT_YOUR_QBITTORRENT_PASSWORD_HERE",

    "musicbrainz_user_agent": "BatchTorrentPicker/2.0 (contact: your-email@example.com)",

    "max_results_per_album": 15,
    "min_seeders": 0,
    "mix_indexer_results": True,
    "exclude_live_compilation_results": True,

    "prefer_terms": ["flac", "lossless", "24bit", "16bit", "320"],
    "penalize_terms": ["discography", "collection", "greatest hits", "remix", "karaoke"],

    "track_match_threshold": 0.72,
    "metadata_timeout_seconds": 120,
    # Safer RiffPath default: review the result in qBittorrent and start it manually.
    "resume_after_selection": False
}


@dataclass
class Track:
    artist: str
    title: str
    album: str | None = None
    album_artist: str | None = None
    release_group_id: str | None = None
    recording_id: str | None = None
    mb_score: int = 0
    resolution_note: str = ""

    @property
    def key(self) -> str:
        return f"{self.artist} - {self.title}"


@dataclass
class AlbumGroup:
    artist: str
    album: str
    tracks: list[Track] = field(default_factory=list)
    results: list[dict[str, Any]] = field(default_factory=list)
    state: str = ""
    duplicates_hidden: int = 0
    unwanted_hidden: int = 0
    already_in_qbt: bool = False

    @property
    def label(self) -> str:
        return f"{self.artist} — {self.album}"

    @property
    def query(self) -> str:
        return f"{self.artist} {self.album}"


# -----------------------------
# General helpers
# -----------------------------

def normalize(s: str) -> str:
    s = s.lower()
    s = (
        s.replace("’", "'")
        .replace("‘", "'")
        .replace("“", '"')
        .replace("”", '"')
        .replace("&", " and ")
    )
    s = re.sub(r"\b(feat|ft|featuring)\b.*$", "", s)
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def compact_normalize(s: str) -> str:
    return normalize(s).replace(" ", "")


def parse_list(text: str) -> list[Track]:
    tracks: list[Track] = []
    current_artist: str | None = None

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue

        # Accept numbered and Markdown playlist rows as well as plain text.
        line = re.sub(r"^\s*\d+\s*[\.\)]\s*", "", line)
        line = re.sub(r"^\s*[•*]\s+", "", line)

        # One song per row: "Artist - Song", including en/em dash or pipe.
        # Requiring whitespace around the separator avoids splitting names such
        # as AC/DC or hyphenated song titles.
        pair = re.match(r"^(.+?)\s+(?:-|–|—|\|)\s+(.+)$", line)
        if pair:
            artist, song = (part.strip() for part in pair.groups())
            if artist and song:
                tracks.append(Track(artist, song))
                current_artist = artist
            continue

        if ":" in line:
            artist, songs = line.split(":", 1)
            current_artist = artist.strip()

            for song in songs.split(","):
                song = song.strip(" -–—\t")
                if song:
                    tracks.append(Track(current_artist, song))
            continue

        # Tab-separated export: artist first, title second.
        tab_parts = [part.strip() for part in line.split("\t")]
        if len(tab_parts) == 2 and all(tab_parts):
            current_artist = tab_parts[0]
            tracks.append(Track(tab_parts[0], tab_parts[1]))
            continue

        if line.startswith(("-", "–", "—")) and current_artist:
            song = line.lstrip("-–— ").strip()
            if song:
                tracks.append(Track(current_artist, song))
        else:
            current_artist = line.strip()

    return tracks


def load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def save_json(path: Path, value: Any):
    path.write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding="utf-8")


def load_config() -> dict[str, Any]:
    if not CONFIG_PATH.exists():
        save_json(CONFIG_PATH, DEFAULT_CONFIG)
        return DEFAULT_CONFIG.copy()
    cfg = DEFAULT_CONFIG.copy()
    cfg.update(load_json(CONFIG_PATH, {}))
    return cfg


def human_size(value: Any) -> str:
    try:
        n = float(value or 0)
    except Exception:
        return "?"
    units = ["B", "KB", "MB", "GB", "TB"]
    for unit in units:
        if n < 1024 or unit == units[-1]:
            return f"{n:.1f} {unit}" if unit != "B" else f"{int(n)} B"
        n /= 1024
    return "?"


def escape_mb(s: str) -> str:
    # Good enough for quoted MusicBrainz Lucene fields.
    return s.replace("\\", "\\\\").replace('"', '\\"')


def require_loopback_url(value: str, service: str) -> str:
    """Only allow the local Prowlarr/qBittorrent services configured for this helper."""
    parsed = urlparse(value.strip())
    if parsed.scheme not in {"http", "https"} or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise ValueError(f"{service} must use a loopback URL (127.0.0.1 or localhost).")
    return value.rstrip("/")


def audio_filename_stem(path: str) -> str:
    name = Path(path.replace("\\", "/")).name
    stem = Path(name).stem

    # Remove common leading track/disc numbering:
    # "01 - Song", "1. Song", "2-03 Song", "CD1 03 Song"
    stem = re.sub(r"^\s*(?:cd|disc)?\s*\d+\s*[-_. ]+\s*\d*\s*[-_. ]*", "", stem, flags=re.I)
    stem = re.sub(r"^\s*\d{1,3}\s*[-_. )]+\s*", "", stem)
    return stem.strip()


# -----------------------------
# MusicBrainz
# -----------------------------

class MusicBrainzClient:
    BASE = "https://musicbrainz.org/ws/2"

    def __init__(self, user_agent: str):
        self.session = requests.Session()
        self.session.headers.update({
            "User-Agent": user_agent,
            "Accept": "application/json"
        })
        self.cache: dict[str, Any] = load_json(CACHE_PATH, {})
        self._last_request = 0.0
        self._lock = threading.Lock()

    def _rate_limited_get(self, url: str, params: dict[str, Any]) -> requests.Response:
        with self._lock:
            last_error: Exception | None = None
            for attempt in range(3):
                elapsed = time.monotonic() - self._last_request
                if elapsed < 1.05:
                    time.sleep(1.05 - elapsed)
                try:
                    response = self.session.get(url, params=params, timeout=30)
                    self._last_request = time.monotonic()
                    if response.status_code not in {429, 500, 502, 503, 504}:
                        response.raise_for_status()
                        return response
                    last_error = requests.HTTPError(
                        f"MusicBrainz temporarily unavailable (HTTP {response.status_code})",
                        response=response,
                    )
                except requests.RequestException as error:
                    self._last_request = time.monotonic()
                    last_error = error
                if attempt < 2:
                    time.sleep(1.25 * (attempt + 1))
            assert last_error is not None
            raise last_error

    def resolve(self, track: Track) -> dict[str, Any]:
        # Version the key so improvements to release scoring do not preserve an
        # older, inferior choice (for example a live album).
        cache_key = f"v{CACHE_SCHEMA_VERSION}:{normalize(track.key)}"
        if cache_key in self.cache:
            return self.cache[cache_key]

        strict_query = (
            f'recording:"{escape_mb(track.title)}" AND '
            f'artist:"{escape_mb(track.artist)}" AND '
            "primarytype:album"
        )

        r = self._rate_limited_get(
            f"{self.BASE}/recording",
            {"query": strict_query, "fmt": "json", "limit": 100}
        )
        recordings = r.json().get("recordings", [])
        resolved = self._choose_best(track, recordings, allowed_only=True)

        # Incomplete MusicBrainz entries may not satisfy the strict Lucene
        # query. Widen the pool, but still reject live/compilation releases.
        if not resolved.get("album"):
            broad_query = (
                f'recording:"{escape_mb(track.title)}" AND '
                f'artist:"{escape_mb(track.artist)}"'
            )
            r = self._rate_limited_get(
                f"{self.BASE}/recording",
                {"query": broad_query, "fmt": "json", "limit": 100}
            )
            resolved = self._choose_best(
                track, r.json().get("recordings", []), allowed_only=True
            )
        self.cache[cache_key] = resolved
        save_json(CACHE_PATH, self.cache)
        return resolved

    def _choose_best(
        self,
        wanted: Track,
        recordings: list[dict[str, Any]],
        allowed_only: bool = True,
    ) -> dict[str, Any]:
        candidates: list[tuple[float, dict[str, Any]]] = []

        wanted_title = normalize(wanted.title)
        wanted_artist = normalize(wanted.artist)

        for rec in recordings:
            rec_title = normalize(rec.get("title", ""))
            credits = rec.get("artist-credit", []) or []
            artist_names = []
            for credit in credits:
                if isinstance(credit, dict):
                    artist_names.append(str(credit.get("name") or credit.get("artist", {}).get("name", "")))
            rec_artist = normalize(" ".join(artist_names))
            disambiguation = normalize(str(rec.get("disambiguation") or ""))
            if allowed_only and set(disambiguation.split()).intersection({
                "live", "demo", "rehearsal", "remix", "edit", "karaoke",
            }):
                continue

            lexical = SequenceMatcher(None, wanted_title, rec_title).ratio() * 45
            artist_score = SequenceMatcher(None, wanted_artist, rec_artist).ratio() * 35
            mb_score = int(rec.get("score", 0) or 0) * 0.20

            for release in rec.get("releases", []) or []:
                album_title = str(release.get("title", "")).strip()
                if not album_title:
                    continue

                rg = release.get("release-group", {}) or {}
                primary_type = str(rg.get("primary-type", "") or "")
                secondary_types = [str(x) for x in (rg.get("secondary-types", []) or [])]

                score = lexical + artist_score + mb_score

                # Prefer actual albums.
                if primary_type.lower() == "album":
                    score += 40
                elif primary_type.lower() == "single":
                    score -= 15
                elif primary_type.lower() == "ep":
                    score -= 4

                low_secondary = {x.lower() for x in secondary_types}
                if allowed_only and (
                    low_secondary.intersection({
                        "compilation", "live", "remix", "dj-mix",
                        "mixtape/street", "spokenword", "audiobook",
                    })
                    or is_unwanted_release_title(album_title)
                ):
                    continue
                if "compilation" in low_secondary:
                    score -= 45
                if "live" in low_secondary:
                    score -= 90
                if "remix" in low_secondary:
                    score -= 70
                if "soundtrack" in low_secondary:
                    score -= 30

                low_album = normalize(album_title)
                for bad in (
                    "greatest hits", "best of", "collection", "anthology", "karaoke",
                    "live", "concert", "unplugged", "bootleg", "bbc session",
                ):
                    if bad in low_album:
                        score -= 55
                for edition in ("remaster", "deluxe", "anniversary", "expanded edition"):
                    if edition in low_album:
                        score -= 8

                if str(release.get("status", "")).lower() == "official":
                    score += 10

                candidates.append((score, {
                    "album": album_title,
                    "album_artist": artist_names[0] if artist_names else wanted.artist,
                    "release_group_id": rg.get("id"),
                    "recording_id": rec.get("id"),
                    "mb_score": int(rec.get("score", 0) or 0),
                    "primary_type": primary_type,
                    "secondary_types": secondary_types,
                    "note": f"MusicBrainz: {primary_type or 'unknown type'}"
                }))

        if not candidates:
            return {
                "album": None,
                "album_artist": wanted.artist,
                "release_group_id": None,
                "recording_id": None,
                "mb_score": 0,
                "note": "No MusicBrainz album match"
            }

        candidates.sort(key=lambda x: x[0], reverse=True)
        return candidates[0][1]


# -----------------------------
# Prowlarr
# -----------------------------

class ProwlarrClient:
    def __init__(self, url: str, api_key: str):
        self.url = require_loopback_url(url, "Prowlarr")
        self.api_key = api_key
        self.session = requests.Session()
        self.session.headers.update({"X-Api-Key": api_key})

    def search(self, query: str, limit: int = 100) -> list[dict[str, Any]]:
        r = self.session.get(
            f"{self.url}/api/v1/search",
            params={
                "query": query,
                "type": "search",
                "limit": limit,
                "offset": 0
            },
            timeout=60
        )
        r.raise_for_status()
        data = r.json()
        if not isinstance(data, list):
            raise RuntimeError("Unexpected Prowlarr response")
        return data

    def indexers(self) -> list[dict[str, Any]]:
        r = self.session.get(f"{self.url}/api/v1/indexer", timeout=15)
        r.raise_for_status()
        data = r.json()
        if not isinstance(data, list):
            raise RuntimeError("Unexpected Prowlarr indexer response")
        return data

    def fetch_torrent_bytes(self, url: str) -> bytes:
        # Prowlarr downloadUrl is often protected by the same API key.
        if url.startswith("/"):
            url = self.url + url
        r = self.session.get(url, timeout=60, allow_redirects=True)
        r.raise_for_status()
        return r.content


def result_url(item: dict[str, Any]) -> str | None:
    for key in ("magnetUrl", "downloadUrl"):
        value = item.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return None


def result_indexer(item: dict[str, Any]) -> str:
    return str(item.get("indexerName") or item.get("indexer") or "Sconosciuto").strip()


def is_unwanted_release_title(title: str) -> bool:
    normalized = normalize(title)
    tokens = set(normalized.split())
    if tokens.intersection({"live", "bootleg", "karaoke", "tribute"}):
        return True
    return any(phrase in normalized for phrase in (
        "greatest hits", "best of", "bbc session", "radio session",
        "in concert", "unplugged", "discography", "anthology",
        "various artists", "history of", "collection", "compilation",
    ))


def diversify_by_indexer(items: list[dict[str, Any]], limit: int) -> list[dict[str, Any]]:
    """Interleave providers while preserving score order inside each provider."""
    if limit <= 0:
        return []
    buckets: dict[str, list[dict[str, Any]]] = {}
    # `items` is already globally ranked, so insertion order also ranks each
    # provider by its best result.
    for item in items:
        buckets.setdefault(result_indexer(item), []).append(item)

    mixed: list[dict[str, Any]] = []
    providers = list(buckets)
    while len(mixed) < limit:
        added = False
        for provider in providers:
            bucket = buckets[provider]
            if bucket:
                mixed.append(bucket.pop(0))
                added = True
                if len(mixed) >= limit:
                    break
        if not added:
            break
    return mixed


def result_hashes(item: dict[str, Any]) -> set[str]:
    hashes: set[str] = set()
    magnet = item.get("magnetUrl")
    if isinstance(magnet, str):
        value = magnet_hash(magnet)
        if value:
            hashes.add(value)
    for key in ("infoHash", "infohash"):
        value = str(item.get(key) or "").strip().lower()
        if re.fullmatch(r"[a-f0-9]{40}", value):
            hashes.add(value)
        elif re.fullmatch(r"[a-f0-9]{64}", value):
            hashes.add(value[:40])
    return hashes


def is_existing_qbt_result(
    item: dict[str, Any], existing_hashes: set[str], existing_names: set[str]
) -> bool:
    if result_hashes(item).intersection(existing_hashes):
        return True
    title = normalize(str(item.get("title") or ""))
    if not title:
        return False
    if title in existing_names:
        return True
    # Allow only near-identical names; looser fuzzy matching could hide a
    # genuinely different edition of the same album.
    return any(
        min(len(title), len(name)) >= 18
        and SequenceMatcher(None, title, name).ratio() >= 0.985
        for name in existing_names
    )


def rank_album_result(item: dict[str, Any], group: AlbumGroup, cfg: dict[str, Any]) -> float:
    title = str(item.get("title", ""))
    n_title = normalize(title)
    n_artist = normalize(group.artist)
    n_album = normalize(group.album)

    score = 0.0

    if n_artist and n_artist in n_title:
        score += 55
    else:
        score += 6 * sum(token in n_title for token in n_artist.split() if len(token) > 1)

    if n_album and n_album in n_title:
        score += 70
    else:
        score += 8 * sum(token in n_title for token in n_album.split() if len(token) > 1)

    seeders = item.get("seeders") or 0
    try:
        seeders = int(seeders)
    except Exception:
        seeders = 0
    score += min(28.0, math.log2(seeders + 1) * 4)

    for term in cfg.get("prefer_terms", []):
        if normalize(term) in n_title:
            score += 8

    for term in cfg.get("penalize_terms", []):
        if normalize(term) in n_title:
            score -= 18

    # Studio/original releases should outrank live recordings and broad packs,
    # even when an older config.json does not yet contain these terms.
    for term in ("live", "concert", "bootleg", "discography", "compilation"):
        if term in n_title:
            score -= 45

    size = int(item.get("size") or 0)
    if size > 30 * 1024**3:
        score -= 25
    elif size > 10 * 1024**3:
        score -= 12

    if result_url(item):
        score += 5

    return score


# -----------------------------
# qBittorrent
# -----------------------------

class QBittorrentClient:
    def __init__(self, url: str, username: str, password: str):
        self.url = require_loopback_url(url, "qBittorrent")
        self.username = username
        self.password = password
        self.session = requests.Session()
        self.logged_in = False

    def login(self):
        r = self.session.post(
            f"{self.url}/api/v2/auth/login",
            data={"username": self.username, "password": self.password},
            headers={"Referer": self.url},
            timeout=15
        )
        r.raise_for_status()

        # qBittorrent 4.x/early 5.x returns 200 + "Ok.". Recent 5.2.x
        # releases return 204 with an empty body, so verify the authenticated
        # session against a harmless endpoint instead of relying on the body.
        if r.status_code == 200 and r.text.strip() != "Ok.":
            raise RuntimeError("qBittorrent login failed: check username and password.")
        if r.status_code not in {200, 204}:
            raise RuntimeError(f"qBittorrent login failed (HTTP {r.status_code}).")

        probe = self.session.get(
            f"{self.url}/api/v2/app/version",
            headers={"Referer": self.url},
            timeout=15
        )
        if probe.status_code != 200:
            raise RuntimeError(
                "qBittorrent did not create an authenticated session; "
                "check WebUI credentials and failed-login bans."
            )
        self.logged_in = True

    def _ensure_login(self):
        if not self.logged_in:
            self.login()

    def list_torrents(self, include_files: bool = False) -> list[dict[str, Any]]:
        self._ensure_login()
        r = self.session.get(
            f"{self.url}/api/v2/torrents/info",
            params={"includeFiles": "true"} if include_files else None,
            headers={"Referer": self.url},
            timeout=20
        )
        r.raise_for_status()
        return r.json()

    def add_magnet_stopped(self, magnet: str):
        self._ensure_login()
        # "paused" works on 4.x; "stopped" is used by newer qBittorrent.
        data = {
            "urls": magnet,
            "paused": "true",
            "stopped": "true"
        }
        r = self.session.post(
            f"{self.url}/api/v2/torrents/add",
            data=data,
            headers={"Referer": self.url},
            timeout=30
        )
        r.raise_for_status()
        if r.text.strip().lower().startswith("fails"):
            raise RuntimeError("qBittorrent rejected the magnet.")

    def add_torrent_bytes_stopped(self, data_bytes: bytes, filename: str = "release.torrent"):
        self._ensure_login()
        files = {"torrents": (filename, io.BytesIO(data_bytes), "application/x-bittorrent")}
        data = {"paused": "true", "stopped": "true"}
        r = self.session.post(
            f"{self.url}/api/v2/torrents/add",
            files=files,
            data=data,
            headers={"Referer": self.url},
            timeout=30
        )
        r.raise_for_status()
        if r.text.strip().lower().startswith("fails"):
            raise RuntimeError("qBittorrent rejected the torrent file.")

    def files(self, torrent_hash: str) -> list[dict[str, Any]]:
        self._ensure_login()
        r = self.session.get(
            f"{self.url}/api/v2/torrents/files",
            params={"hash": torrent_hash},
            headers={"Referer": self.url},
            timeout=20
        )
        if r.status_code == 409:
            return []
        r.raise_for_status()
        return r.json()

    def set_file_priority(self, torrent_hash: str, indexes: list[int], priority: int):
        if not indexes:
            return
        self._ensure_login()
        r = self.session.post(
            f"{self.url}/api/v2/torrents/filePrio",
            data={
                "hash": torrent_hash,
                "id": "|".join(str(i) for i in indexes),
                "priority": str(priority)
            },
            headers={"Referer": self.url},
            timeout=20
        )
        r.raise_for_status()

    def resume(self, torrent_hash: str):
        self._ensure_login()

        # qBT 4.x
        r = self.session.post(
            f"{self.url}/api/v2/torrents/resume",
            data={"hashes": torrent_hash},
            headers={"Referer": self.url},
            timeout=20
        )
        if r.status_code in (404, 405):
            # qBT 5.x renamed pause/resume semantics to stop/start.
            r = self.session.post(
                f"{self.url}/api/v2/torrents/start",
                data={"hashes": torrent_hash},
                headers={"Referer": self.url},
                timeout=20
            )
        r.raise_for_status()


def magnet_hash(magnet: str) -> str | None:
    try:
        parsed = urlparse(magnet)
        xt = parse_qs(parsed.query).get("xt", [])
        for value in xt:
            if value.lower().startswith("urn:btih:"):
                h = value.split(":")[-1].strip()
                if re.fullmatch(r"[A-Fa-f0-9]{40}", h):
                    return h.lower()
    except Exception:
        pass
    return None


def _bencoded_value_end(data: bytes, pos: int) -> int:
    if pos >= len(data):
        raise ValueError("Truncated bencoded data")
    token = data[pos:pos + 1]
    if token == b"i":
        end = data.find(b"e", pos + 1)
        if end < 0:
            raise ValueError("Invalid bencoded integer")
        return end + 1
    if token in {b"l", b"d"}:
        pos += 1
        while pos < len(data) and data[pos:pos + 1] != b"e":
            pos = _bencoded_value_end(data, pos)
        if pos >= len(data):
            raise ValueError("Unterminated bencoded container")
        return pos + 1
    colon = data.find(b":", pos)
    if colon < 0:
        raise ValueError("Invalid bencoded string")
    length = int(data[pos:colon])
    end = colon + 1 + length
    if end > len(data):
        raise ValueError("Truncated bencoded string")
    return end


def torrent_hash_candidates(data: bytes) -> set[str]:
    """Return qBittorrent-compatible v1/v2 IDs without fully decoding a .torrent."""
    if not data.startswith(b"d"):
        return set()
    pos = 1
    try:
        while pos < len(data) and data[pos:pos + 1] != b"e":
            colon = data.find(b":", pos)
            if colon < 0:
                return set()
            key_len = int(data[pos:colon])
            key_start = colon + 1
            key_end = key_start + key_len
            key = data[key_start:key_end]
            value_start = key_end
            value_end = _bencoded_value_end(data, value_start)
            if key == b"info":
                raw_info = data[value_start:value_end]
                # qBittorrent uses SHA-1 for v1/hybrid torrents and the first
                # 20 bytes of SHA-256 as the visible ID for pure v2 torrents.
                return {
                    hashlib.sha1(raw_info).hexdigest(),
                    hashlib.sha256(raw_info).hexdigest()[:40],
                }
            pos = value_end
    except (ValueError, TypeError):
        return set()
    return set()


# -----------------------------
# Matching torrent files
# -----------------------------

def track_file_score(track_title: str, file_path: str) -> float:
    stem = audio_filename_stem(file_path)
    a = normalize(track_title)
    b = normalize(stem)

    if not a or not b:
        return 0.0

    if a == b:
        return 1.0
    if compact_normalize(track_title) == compact_normalize(stem):
        return 0.98
    if a in b or b in a:
        return 0.92

    a_tokens = set(a.split())
    b_tokens = set(b.split())
    token_score = len(a_tokens & b_tokens) / max(1, len(a_tokens | b_tokens))
    seq_score = SequenceMatcher(None, a, b).ratio()

    return max(seq_score, token_score * 0.95)


def choose_files_for_tracks(
    files: list[dict[str, Any]],
    tracks: list[Track],
    threshold: float
) -> tuple[set[int], dict[str, tuple[str, float] | None]]:
    audio_files = []
    for pos, f in enumerate(files):
        name = str(f.get("name", ""))
        ext = Path(name).suffix.lower()
        if ext in AUDIO_EXTS:
            index = int(f.get("index", pos))
            audio_files.append((index, name))

    chosen: set[int] = set()
    report: dict[str, tuple[str, float] | None] = {}

    for track in tracks:
        best: tuple[int, str, float] | None = None

        for index, name in audio_files:
            score = track_file_score(track.title, name)
            if best is None or score > best[2]:
                best = (index, name, score)

        if best and best[2] >= threshold:
            chosen.add(best[0])
            report[track.title] = (best[1], best[2])
        else:
            report[track.title] = None

    return chosen, report


def file_indexes_to_disable(
    files: list[dict[str, Any]], chosen: set[int]
) -> list[int]:
    """Disable everything except explicitly matched requested audio files."""
    return [
        int(item.get("index", pos))
        for pos, item in enumerate(files)
        if int(item.get("index", pos)) not in chosen
    ]


def tracks_already_available(
    tracks: list[Track], audio_files: list[str], threshold: float
) -> bool:
    return bool(tracks) and all(
        any(track_file_score(track.title, path) >= threshold for path in audio_files)
        for track in tracks
    )


# -----------------------------
# GUI
# -----------------------------

class App(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Batch Torrent Picker V2")
        self.geometry("1280x820")
        self.minsize(1050, 700)

        self.cfg = load_config()
        self._create_clients()

        self.tracks: list[Track] = []
        self.groups: list[AlbumGroup] = []
        self.current_group_index = 0
        self.selected_result_by_group: dict[int, int] = {}
        self.existing_qbt_hashes: set[str] = set()
        self.existing_qbt_names: set[str] = set()
        self.existing_qbt_audio_files: list[str] = []

        self._build_ui()

    def _create_clients(self):
        self.mb = MusicBrainzClient(self.cfg["musicbrainz_user_agent"])
        self.prowlarr = ProwlarrClient(
            self.cfg["prowlarr_url"],
            self.cfg["prowlarr_api_key"]
        )
        self.qbt = QBittorrentClient(
            self.cfg["qbittorrent_url"],
            self.cfg["qbittorrent_username"],
            self.cfg["qbittorrent_password"]
        )

    def _build_ui(self):
        root = ttk.Frame(self, padding=10)
        root.pack(fill="both", expand=True)

        titlebar = ttk.Frame(root)
        titlebar.pack(fill="x")
        ttk.Label(
            titlebar,
            text="Batch Torrent Picker V2 — track → album → selected files",
            font=("", 12, "bold")
        ).pack(side="left")
        ttk.Button(titlebar, text="Reload config", command=self.reload_config).pack(side="right")

        self.input_text = tk.Text(root, height=8, wrap="word")
        self.input_text.pack(fill="x", pady=(8, 6))
        ttk.Label(
            root,
            text="Formati: Artista: Brano 1, Brano 2  •  oppure una riga per brano: Artista — Brano",
        ).pack(anchor="w", pady=(0, 6))

        buttons = ttk.Frame(root)
        buttons.pack(fill="x", pady=(0, 8))

        ttk.Button(buttons, text="1. Parse", command=self.parse_clicked).pack(side="left")
        ttk.Button(buttons, text="2. Resolve MusicBrainz", command=self.resolve_clicked).pack(side="left", padx=5)
        ttk.Button(buttons, text="3. Search albums", command=self.search_all_clicked).pack(side="left")
        ttk.Button(buttons, text="Search current album", command=self.search_current_clicked).pack(side="left", padx=5)

        self.progress = ttk.Progressbar(buttons, mode="determinate", length=280)
        self.progress.pack(side="right")
        self.summary_label = ttk.Label(buttons, text="0 tracks")
        self.summary_label.pack(side="right", padx=10)

        paned = ttk.PanedWindow(root, orient="horizontal")
        paned.pack(fill="both", expand=True)

        left = ttk.Frame(paned, padding=5)
        right = ttk.Frame(paned, padding=5)
        paned.add(left, weight=1)
        paned.add(right, weight=3)

        ttk.Label(left, text="Album groups", font=("", 10, "bold")).pack(anchor="w")
        self.group_list = tk.Listbox(left, exportselection=False)
        self.group_list.pack(fill="both", expand=True, pady=(5, 5))
        self.group_list.bind("<<ListboxSelect>>", self.on_group_select)

        self.track_preview = tk.Text(left, height=12, state="disabled", wrap="word")
        self.track_preview.pack(fill="x")

        self.current_label = ttk.Label(right, text="No album selected", font=("", 11, "bold"))
        self.current_label.pack(anchor="w")
        self.results_summary_label = ttk.Label(right, text="0 risultati")
        self.results_summary_label.pack(anchor="w")

        columns = ("score", "seeders", "size", "indexer", "title")
        self.tree = ttk.Treeview(right, columns=columns, show="headings", selectmode="browse")
        for col, text in zip(columns, ("Score", "Seeds", "Size", "Indexer", "Title")):
            self.tree.heading(col, text=text)

        self.tree.column("score", width=65, anchor="center")
        self.tree.column("seeders", width=65, anchor="center")
        self.tree.column("size", width=90, anchor="e")
        self.tree.column("indexer", width=130)
        self.tree.column("title", width=640)
        self.tree.pack(fill="both", expand=True, pady=6)
        self.tree.bind("<<TreeviewSelect>>", self.on_result_select)

        actionbar = ttk.Frame(right)
        actionbar.pack(fill="x")
        self.result_selection_label = ttk.Label(actionbar, text="Nessuna release selezionata")
        self.result_selection_label.pack(side="left", fill="x", expand=True)
        self.add_button = ttk.Button(
            actionbar,
            text="Add + keep requested tracks only",
            command=self.add_selected,
            state="disabled",
        )
        self.add_button.pack(side="right")
        ttk.Button(actionbar, text="Skip album", command=self.skip_current).pack(side="right", padx=6)

        self.log = tk.Text(root, height=9, state="disabled", wrap="word")
        self.log.pack(fill="x", pady=(8, 0))

    def log_line(self, text: str):
        self.log.configure(state="normal")
        self.log.insert("end", text + "\n")
        self.log.see("end")
        self.log.configure(state="disabled")

    def reload_config(self):
        self.cfg = load_config()
        self._create_clients()
        self.log_line("Config reloaded.")

    def parse_clicked(self):
        self.tracks = parse_list(self.input_text.get("1.0", "end"))
        self.groups = []
        self.selected_result_by_group.clear()
        self.group_list.delete(0, "end")
        self.summary_label.config(text=f"{len(self.tracks)} tracks")
        self.log_line(f"Parsed {len(self.tracks)} tracks.")
        if not self.tracks:
            messagebox.showwarning(
                "Nessun brano riconosciuto",
                "Usa uno di questi formati:\n\n"
                "Nirvana: Lithium, Come As You Are\n\n"
                "oppure:\n\n"
                "Nirvana — Lithium\n"
                "Deep Purple — Smoke on the Water"
            )

    def resolve_clicked(self):
        if not self.tracks:
            self.parse_clicked()
        if not self.tracks:
            return

        def work():
            self.after(0, lambda: self.progress.configure(maximum=len(self.tracks), value=0))

            for i, track in enumerate(self.tracks):
                try:
                    self.after(0, lambda t=track: self.log_line(f"MusicBrainz: {t.key}"))
                    resolved = self.mb.resolve(track)

                    track.album = resolved.get("album")
                    track.album_artist = resolved.get("album_artist") or track.artist
                    track.release_group_id = resolved.get("release_group_id")
                    track.recording_id = resolved.get("recording_id")
                    track.mb_score = int(resolved.get("mb_score") or 0)
                    track.resolution_note = resolved.get("note", "")
                except Exception as e:
                    track.album = None
                    track.resolution_note = f"ERROR: {e}"
                    self.after(0, lambda t=track, e=e: self.log_line(f"ERROR {t.key}: {e}"))

                self.after(0, lambda v=i+1: self.progress.configure(value=v))

            self._build_groups()
            self.after(0, self.refresh_groups)
            self.after(0, lambda: self.log_line(f"Resolved into {len(self.groups)} album groups."))
            failed = [t for t in self.tracks if t.resolution_note.startswith("ERROR:")]
            if failed:
                self.after(0, lambda failed=failed: self.log_line(
                    f"{len(failed)} brani non raggruppati per errore MusicBrainz; "
                    "premi nuovamente Resolve MusicBrainz per riprovare."
                ))

        threading.Thread(target=work, daemon=True).start()

    def _build_groups(self):
        mapping: dict[tuple[str, str], AlbumGroup] = {}

        for track in self.tracks:
            # A service/network failure is not an album lookup result. Keeping
            # it out avoids generating a misleading one-song search group.
            if track.resolution_note.startswith("ERROR:"):
                continue
            # If MB couldn't resolve it, keep a fallback one-track pseudo group.
            album = track.album or track.title
            artist = track.album_artist or track.artist
            key = (normalize(artist), normalize(album))

            if key not in mapping:
                mapping[key] = AlbumGroup(artist=artist, album=album)

            mapping[key].tracks.append(track)

        self.groups = sorted(
            mapping.values(),
            key=lambda g: (normalize(g.artist), normalize(g.album))
        )

    def refresh_groups(self):
        self.group_list.delete(0, "end")
        for i, g in enumerate(self.groups):
            state = f" [{g.state}]" if g.state else ""
            unresolved = any(t.album is None for t in g.tracks)
            fallback = " ⚠" if unresolved else ""
            self.group_list.insert(
                "end",
                f"{i+1:03d}  {g.artist} — {g.album} ({len(g.tracks)}){fallback}{state}"
            )

        self.summary_label.config(text=f"{len(self.tracks)} tracks / {len(self.groups)} albums")
        if self.groups:
            self.group_list.selection_set(0)
            self.group_list.activate(0)
            self.show_group(0)

    def on_group_select(self, _event=None):
        sel = self.group_list.curselection()
        if sel:
            self.show_group(sel[0])

    def on_result_select(self, _event=None):
        selected = self.tree.selection()
        if not selected or not (0 <= self.current_group_index < len(self.groups)):
            self.result_selection_label.config(text="Nessuna release selezionata")
            self.add_button.config(state="disabled")
            return

        pos = int(selected[0])
        g = self.groups[self.current_group_index]
        if not (0 <= pos < len(g.results)):
            return
        self.selected_result_by_group[self.current_group_index] = pos
        title = str(g.results[pos].get("title") or "Release senza titolo")
        self.result_selection_label.config(text=f"Selezionata: {title}")
        self.add_button.config(state="normal")

    def show_group(self, index: int):
        if not (0 <= index < len(self.groups)):
            return

        self.current_group_index = index
        g = self.groups[index]
        suffix = f" [{g.state}]" if g.state else ""
        self.current_label.config(text=f"{g.label}{suffix}")

        self.track_preview.configure(state="normal")
        self.track_preview.delete("1.0", "end")
        for t in g.tracks:
            mark = "✓" if t.album else "?"
            self.track_preview.insert("end", f"{mark} {t.title}\n")
        self.track_preview.configure(state="disabled")

        for row in self.tree.get_children():
            self.tree.delete(row)

        for pos, item in enumerate(g.results):
            self.tree.insert(
                "",
                "end",
                iid=str(pos),
                values=(
                    f'{item.get("_score", 0):.1f}',
                    item.get("seeders") or 0,
                    human_size(item.get("size")),
                    result_indexer(item),
                    item.get("title") or ""
                )
            )

        if g.results:
            providers = {result_indexer(item) for item in g.results}
            hidden = f" · {g.duplicates_hidden} già presenti nascosti" if g.duplicates_hidden else ""
            self.results_summary_label.config(
                text=(f"{len(g.results)} risultati mescolati da {len(providers)} provider{hidden}"
                      + (f" · {g.unwanted_hidden} live/compilation esclusi" if g.unwanted_hidden else ""))
            )
            pos = self.selected_result_by_group.get(index, 0)
            if not (0 <= pos < len(g.results)):
                pos = 0
            self.selected_result_by_group[index] = pos
            iid = str(pos)
            self.tree.selection_set(iid)
            self.tree.focus(iid)
            self.tree.see(iid)
            self.on_result_select()
        else:
            hidden = f" · {g.duplicates_hidden} già presenti nascosti" if g.duplicates_hidden else ""
            unwanted = f" · {g.unwanted_hidden} live/compilation esclusi" if g.unwanted_hidden else ""
            self.results_summary_label.config(text=f"0 risultati nuovi{hidden}{unwanted}")
            if g.already_in_qbt:
                self.result_selection_label.config(
                    text="Tutti i brani richiesti sono già presenti in qBittorrent"
                )
            elif g.duplicates_hidden:
                self.result_selection_label.config(text="Tutte le release trovate sono già in qBittorrent")
            else:
                self.result_selection_label.config(text="Nessun risultato Prowlarr per questo album")
            self.add_button.config(state="disabled")

    def show_group_if_current(self, index: int):
        """Refresh search results without switching away from the album chosen by the user."""
        if index == self.current_group_index:
            self.show_group(index)

    def _search_group(self, i: int):
        g = self.groups[i]
        threshold = max(0.85, float(self.cfg.get("track_match_threshold", 0.72)))
        g.already_in_qbt = tracks_already_available(
            g.tracks, self.existing_qbt_audio_files, threshold
        )
        if g.already_in_qbt:
            g.results = []
            g.state = "GIÀ PRESENTE"
            g.duplicates_hidden = 0
            g.unwanted_hidden = 0
            return
        raw = self.prowlarr.search(g.query, limit=100)

        ranked = []
        min_seeders = int(self.cfg.get("min_seeders", 0))

        for item in raw:
            try:
                seeders = int(item.get("seeders") or 0)
            except Exception:
                seeders = 0

            if seeders < min_seeders:
                continue

            if bool(self.cfg.get("exclude_live_compilation_results", True)) \
                    and is_unwanted_release_title(str(item.get("title") or "")):
                continue

            if is_existing_qbt_result(
                item, self.existing_qbt_hashes, self.existing_qbt_names
            ):
                continue

            item = dict(item)
            item["_score"] = rank_album_result(item, g, self.cfg)
            ranked.append(item)

        g.duplicates_hidden = sum(
            is_existing_qbt_result(item, self.existing_qbt_hashes, self.existing_qbt_names)
            for item in raw
        )
        g.unwanted_hidden = sum(
            bool(self.cfg.get("exclude_live_compilation_results", True))
            and is_unwanted_release_title(str(item.get("title") or ""))
            for item in raw
        )

        ranked.sort(
            key=lambda x: (x.get("_score", 0), x.get("seeders") or 0),
            reverse=True
        )
        limit = int(self.cfg.get("max_results_per_album", 15))
        if bool(self.cfg.get("mix_indexer_results", True)):
            g.results = diversify_by_indexer(ranked, limit)
        else:
            g.results = ranked[:limit]

    def search_all_clicked(self):
        if not self.groups:
            messagebox.showinfo(
                "Resolve first",
                "Run 'Resolve MusicBrainz' first so tracks can be grouped by album."
            )
            return
        if not self.ensure_prowlarr_indexers():
            return

        def work():
            self.after(0, lambda: self.progress.configure(maximum=len(self.groups), value=0))
            self.refresh_existing_qbt_snapshot()

            for i, g in enumerate(self.groups):
                try:
                    self.after(0, lambda g=g: self.log_line(f"Prowlarr: {g.query}"))
                    self._search_group(i)
                except Exception as e:
                    g.results = []
                    self.after(0, lambda g=g, e=e: self.log_line(f"ERROR {g.label}: {e}"))

                self.after(0, lambda v=i+1: self.progress.configure(value=v))
                if i == self.current_group_index:
                    self.after(0, lambda i=i: self.show_group_if_current(i))

            self.after(0, lambda: self.log_line("Album search complete."))

        threading.Thread(target=work, daemon=True).start()

    def search_current_clicked(self):
        if not self.groups:
            return
        if not self.ensure_prowlarr_indexers():
            return
        i = self.current_group_index

        def work():
            try:
                self.refresh_existing_qbt_snapshot()
                g = self.groups[i]
                self.after(0, lambda: self.log_line(f"Prowlarr: {g.query}"))
                self._search_group(i)
                self.after(0, lambda: self.show_group_if_current(i))
            except Exception as e:
                self.after(0, lambda: messagebox.showerror("Search failed", str(e)))

        threading.Thread(target=work, daemon=True).start()

    def refresh_existing_qbt_snapshot(self):
        try:
            torrents = self.qbt.list_torrents(include_files=True)
            self.existing_qbt_hashes = {
                str(item.get("hash") or "").lower()
                for item in torrents if item.get("hash")
            }
            self.existing_qbt_names = {
                normalize(str(item.get("name") or ""))
                for item in torrents if normalize(str(item.get("name") or ""))
            }
            self.existing_qbt_audio_files = [
                str(file_item.get("name") or "")
                for torrent in torrents
                for file_item in (torrent.get("files") or [])
                if Path(str(file_item.get("name") or "")).suffix.lower() in AUDIO_EXTS
                and float(file_item.get("progress") or 0) >= 0.999
            ]
            count = len(torrents)
            self.after(0, lambda: self.log_line(
                f"qBittorrent: {count} torrent già presenti esclusi dai risultati."
            ))
        except Exception as error:
            self.existing_qbt_hashes = set()
            self.existing_qbt_names = set()
            self.existing_qbt_audio_files = []
            self.after(0, lambda error=error: self.log_line(
                f"WARNING: impossibile filtrare i duplicati qBittorrent: {error}"
            ))

    def ensure_prowlarr_indexers(self) -> bool:
        try:
            enabled = [
                item for item in self.prowlarr.indexers()
                if item.get("enableInteractiveSearch", item.get("enable", True))
            ]
        except Exception as error:
            messagebox.showerror("Prowlarr non disponibile", str(error))
            return False
        if enabled:
            return True
        self.log_line("Prowlarr: nessun indexer abilitato per la ricerca interattiva.")
        messagebox.showwarning(
            "Prowlarr non ha indexer",
            "La connessione a Prowlarr funziona, ma sono configurati 0 indexer.\n\n"
            "Apri Prowlarr > Indexers e aggiungi almeno una fonte che sei "
            "autorizzato a utilizzare, abilitando Interactive Search."
        )
        return False

    def _wait_for_new_torrent_hash(
        self,
        before_hashes: set[str],
        expected_hashes: set[str],
        timeout: int
    ) -> str:
        deadline = time.time() + timeout

        while time.time() < deadline:
            torrents = self.qbt.list_torrents()
            by_hash = {str(t.get("hash", "")).lower(): t for t in torrents}

            matching = expected_hashes.intersection(by_hash)
            if len(matching) == 1:
                return next(iter(matching))

            new_hashes = set(by_hash) - before_hashes
            if len(new_hashes) == 1:
                return next(iter(new_hashes))

            time.sleep(1)

        raise TimeoutError("Could not identify the newly added torrent in qBittorrent.")

    def _wait_for_files(self, torrent_hash: str, timeout: int) -> list[dict[str, Any]]:
        deadline = time.time() + timeout
        while time.time() < deadline:
            files = self.qbt.files(torrent_hash)
            if files:
                return files
            time.sleep(1)
        raise TimeoutError("Torrent metadata/file list did not become available in time.")

    def add_selected(self):
        if not self.groups:
            return

        selected = self.tree.selection()
        g = self.groups[self.current_group_index]
        if not selected and g.results:
            # A late GUI refresh can clear Treeview's visual selection. Keep the
            # explicit per-album choice, falling back to the top-ranked result.
            pos = self.selected_result_by_group.get(self.current_group_index, 0)
            selected = (str(pos),)
        if not selected:
            messagebox.showinfo("Select result", "Select a Prowlarr result first.")
            return

        pos = int(selected[0])
        if not (0 <= pos < len(g.results)):
            messagebox.showinfo("Select result", "The selected Prowlarr result is no longer available.")
            return
        item = g.results[pos]

        title = str(item.get("title", ""))
        wanted = "\n".join(f"• {t.title}" for t in g.tracks)

        if not messagebox.askyesno(
            "Confirm",
            f"Add this release STOPPED and keep only the requested audio files?\n\n"
            f"{title}\n\nRequested:\n{wanted}"
        ):
            return

        def work():
            try:
                self.after(0, lambda: self.log_line(f"Adding stopped: {title}"))

                before = {
                    str(t.get("hash", "")).lower()
                    for t in self.qbt.list_torrents()
                    if t.get("hash")
                }

                magnet = item.get("magnetUrl")
                download_url = item.get("downloadUrl")
                expected_hashes: set[str] = set()
                torrent_bytes: bytes | None = None

                if isinstance(magnet, str) and magnet.strip():
                    parsed_hash = magnet_hash(magnet.strip())
                    if parsed_hash:
                        expected_hashes.add(parsed_hash)
                elif isinstance(download_url, str) and download_url.strip():
                    torrent_bytes = self.prowlarr.fetch_torrent_bytes(download_url.strip())
                    expected_hashes = torrent_hash_candidates(torrent_bytes)
                else:
                    raise RuntimeError("This Prowlarr result has no usable magnet/download URL.")

                duplicate = expected_hashes.intersection(before)
                if duplicate:
                    self.after(0, lambda: self.log_line(
                        "Release already present in qBittorrent; using the stopped existing torrent."
                    ))
                elif isinstance(magnet, str) and magnet.strip():
                    self.qbt.add_magnet_stopped(magnet.strip())
                elif torrent_bytes is not None:
                    self.qbt.add_torrent_bytes_stopped(torrent_bytes)

                timeout = int(self.cfg.get("metadata_timeout_seconds", 120))
                torrent_hash = self._wait_for_new_torrent_hash(before, expected_hashes, timeout)
                self.after(0, lambda: self.log_line(f"Torrent hash: {torrent_hash}"))

                files = self._wait_for_files(torrent_hash, timeout)

                threshold = float(self.cfg.get("track_match_threshold", 0.72))
                chosen, report = choose_files_for_tracks(files, g.tracks, threshold)

                missing = [title_ for title_, match in report.items() if match is None]

                # Safety: don't auto-resume if we couldn't match every requested track.
                if missing:
                    lines = []
                    for track_title, match in report.items():
                        if match:
                            lines.append(f"✓ {track_title} -> {match[0]} ({match[1]:.2f})")
                        else:
                            lines.append(f"✗ {track_title} -> NO MATCH")

                    g.state = "NEEDS REVIEW"
                    self.after(0, self.refresh_groups)
                    self.after(0, lambda: self.log_line(
                        "File matching incomplete; torrent left stopped.\n" + "\n".join(lines)
                    ))
                    self.after(0, lambda: messagebox.showwarning(
                        "Needs manual review",
                        "Not every requested track could be matched.\n"
                        "The torrent has been left STOPPED and priorities were not changed.\n\n"
                        + "\n".join(lines)
                    ))
                    return

                # Download only the explicitly matched requested audio files:
                # covers, cue sheets, logs, lyrics and every other extra are disabled.
                disable = file_indexes_to_disable(files, chosen)
                self.qbt.set_file_priority(torrent_hash, disable, 0)
                self.qbt.set_file_priority(torrent_hash, sorted(chosen), 1)

                # Non-audio extras (cover art, cue, logs) are left untouched deliberately.
                lines = []
                for track_title, match in report.items():
                    if match:
                        lines.append(f"✓ {track_title} -> {match[0]} ({match[1]:.2f})")

                if bool(self.cfg.get("resume_after_selection", False)):
                    self.qbt.resume(torrent_hash)
                    final_state = "ADDED"
                else:
                    final_state = "READY/STOPPED"

                g.state = final_state
                self.after(0, self.refresh_groups)
                self.after(0, lambda: self.log_line(
                    f"{final_state}: {g.label}\n" + "\n".join(lines)
                ))
                self.after(400, self.go_next)

            except Exception as e:
                self.after(0, lambda: messagebox.showerror("Add/select error", str(e)))
                self.after(0, lambda: self.log_line(f"ERROR: {e}"))

        threading.Thread(target=work, daemon=True).start()

    def skip_current(self):
        if not self.groups:
            return
        self.groups[self.current_group_index].state = "SKIPPED"
        self.refresh_groups()
        self.go_next()

    def go_next(self):
        if not self.groups:
            return
        next_i = min(self.current_group_index + 1, len(self.groups) - 1)
        self.group_list.selection_clear(0, "end")
        self.group_list.selection_set(next_i)
        self.group_list.activate(next_i)
        self.group_list.see(next_i)
        self.show_group(next_i)


if __name__ == "__main__":
    App().mainloop()
