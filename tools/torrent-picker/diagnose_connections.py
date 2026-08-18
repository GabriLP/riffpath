"""Read-only connection diagnostics. Never prints credentials or adds torrents."""

from __future__ import annotations

import json
from pathlib import Path

import requests


ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / "config.json"


def result(name: str, ok: bool, detail: str) -> None:
    print(f"{'OK' if ok else 'FAIL'} | {name} | {detail}")


def main() -> int:
    if not CONFIG.exists():
        result("config", False, f"file mancante: {CONFIG}")
        return 1
    try:
        cfg = json.loads(CONFIG.read_text(encoding="utf-8"))
    except Exception as error:
        result("config", False, f"JSON non valido: {error}")
        return 1

    prowlarr_url = str(cfg.get("prowlarr_url", "")).rstrip("/")
    prowlarr_key = str(cfg.get("prowlarr_api_key", ""))
    qbit_url = str(cfg.get("qbittorrent_url", "")).rstrip("/")
    qbit_user = str(cfg.get("qbittorrent_username", ""))
    qbit_password = str(cfg.get("qbittorrent_password", ""))

    failures = 0
    try:
        response = requests.get(
            f"{prowlarr_url}/api/v1/system/status",
            headers={"X-Api-Key": prowlarr_key}, timeout=8,
        )
        response.raise_for_status()
        result("Prowlarr", True, f"HTTP {response.status_code}")
        indexers = requests.get(
            f"{prowlarr_url}/api/v1/indexer",
            headers={"X-Api-Key": prowlarr_key}, timeout=8,
        )
        indexers.raise_for_status()
        enabled = [
            item for item in indexers.json()
            if item.get("enableInteractiveSearch", item.get("enable", True))
        ]
        result(
            "Prowlarr indexer",
            bool(enabled),
            f"{len(enabled)} abilitati per Interactive Search",
        )
        if not enabled:
            failures += 1
    except Exception as error:
        failures += 1
        status = getattr(getattr(error, "response", None), "status_code", "nessuna risposta")
        result("Prowlarr", False, f"HTTP {status}: {type(error).__name__}")

    try:
        session = requests.Session()
        response = session.post(
            f"{qbit_url}/api/v2/auth/login",
            data={"username": qbit_user, "password": qbit_password},
            headers={"Referer": qbit_url}, timeout=8,
        )
        response.raise_for_status()
        if response.status_code == 200 and response.text.strip() != "Ok.":
            failures += 1
            result("qBittorrent login", False, "credenziali rifiutate")
        else:
            version = session.get(f"{qbit_url}/api/v2/app/version", headers={"Referer": qbit_url}, timeout=8)
            version.raise_for_status()
            result("qBittorrent login", True, f"versione {version.text.strip()}")
    except Exception as error:
        failures += 1
        status = getattr(getattr(error, "response", None), "status_code", "nessuna risposta")
        detail = getattr(getattr(error, "response", None), "text", "")[:80].strip()
        result("qBittorrent login", False, f"HTTP {status}: {detail or type(error).__name__}")

    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
