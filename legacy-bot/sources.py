"""Where listings come from.

Every source returns a list[Listing]; nothing downstream knows or cares which
site it came from. Adding a new site means writing one class with one method.
"""

from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any, Optional, Protocol

import httpx

from .models import Listing

log = logging.getLogger(__name__)


class Source(Protocol):
    name: str

    def fetch(self) -> list[Listing]:
        """Return the most recent listings. Must not raise; log and return []."""
        ...


# --------------------------------------------------------------------------
# Carousell / OLX PH via an Apify actor
# --------------------------------------------------------------------------

class ApifySource:
    """Runs an Apify actor synchronously and reads its dataset.

    Carousell owns OLX Philippines, so this one source covers most of the
    non-Facebook secondhand market here. Apify actors are maintained by third
    parties -- check the actor's input schema and adjust `run_input`.
    """

    def __init__(self, token: str, actor_id: str, run_input: dict[str, Any],
                 name: str = "carousell", timeout: int = 180) -> None:
        self.token = token
        self.actor_id = actor_id.replace("/", "~")
        self.run_input = run_input
        self.name = name
        self.timeout = timeout

    def fetch(self) -> list[Listing]:
        url = (
            f"https://api.apify.com/v2/acts/{self.actor_id}/run-sync-get-dataset-items"
            f"?token={self.token}"
        )
        try:
            r = httpx.post(url, json=self.run_input, timeout=self.timeout)
            r.raise_for_status()
            rows = r.json()
        except Exception as exc:  # noqa: BLE001 - a dead source must not kill the loop
            log.warning("[%s] fetch failed: %s", self.name, exc)
            return []

        out = []
        for row in rows if isinstance(rows, list) else []:
            try:
                listing = Listing.from_dict(row, source=self.name)
                if listing.title and listing.url:
                    out.append(listing)
            except Exception as exc:  # noqa: BLE001
                log.debug("[%s] bad row: %s", self.name, exc)
        log.info("[%s] %d listings", self.name, len(out))
        return out


# --------------------------------------------------------------------------
# Facebook Marketplace, option A: a paid listings provider
# --------------------------------------------------------------------------

class HttpProviderSource:
    """Generic client for a third-party Marketplace data API.

    Meta publishes no listings API, so anything that serves you Facebook
    Marketplace data is a reseller running their own collection infrastructure.
    Before you pay anyone: ask for a live sample of Metro Manila results.
    Several of the big providers cover only US/CA/UK/AU/EU and will happily
    sell you a plan that returns nothing for the Philippines.

    Configure `results_path` to point at the array inside the JSON response,
    e.g. "data.listings".
    """

    def __init__(self, base_url: str, api_key: str, params: dict[str, Any],
                 name: str = "facebook",
                 auth_header: str = "Authorization",
                 auth_scheme: str = "Bearer",
                 results_path: str = "data",
                 timeout: int = 60) -> None:
        self.base_url = base_url
        self.api_key = api_key
        self.params = params
        self.name = name
        self.auth_header = auth_header
        self.auth_scheme = auth_scheme
        self.results_path = results_path
        self.timeout = timeout

    def _dig(self, payload: Any) -> list[dict]:
        node = payload
        for part in filter(None, self.results_path.split(".")):
            if isinstance(node, dict):
                node = node.get(part)
            else:
                return []
        return node if isinstance(node, list) else []

    def fetch(self) -> list[Listing]:
        value = f"{self.auth_scheme} {self.api_key}".strip()
        headers = {self.auth_header: value, "Accept": "application/json"}
        try:
            r = httpx.get(self.base_url, params=self.params,
                          headers=headers, timeout=self.timeout)
            r.raise_for_status()
            rows = self._dig(r.json())
        except Exception as exc:  # noqa: BLE001
            log.warning("[%s] fetch failed: %s", self.name, exc)
            return []

        out = [Listing.from_dict(row, source=self.name) for row in rows]
        out = [l for l in out if l.title and l.url]
        log.info("[%s] %d listings", self.name, len(out))
        return out


# --------------------------------------------------------------------------
# Facebook Marketplace, option B: local ingest file
# --------------------------------------------------------------------------

class JsonlInboxSource:
    """Reads listings from a newline-delimited JSON file, then truncates it.

    This is the seam. Anything that can append a line of JSON can feed the
    bot: a shortcut on your phone, a saved-search email parser, a browser
    extension, a spreadsheet export, or you pasting one in by hand while you
    scroll Marketplace over coffee. The pricing engine and Discord alerts work
    identically no matter what fills this file.

    Expected line format (only title and url are required):
        {"id": "...", "title": "iPhone 13 128gb", "url": "https://...",
         "price": "₱21,500", "location": "Taguig"}
    """

    def __init__(self, path: str | Path, name: str = "facebook",
                 consume: bool = True) -> None:
        self.path = Path(path)
        self.name = name
        self.consume = consume

    def fetch(self) -> list[Listing]:
        if not self.path.exists():
            return []
        try:
            raw_lines = self.path.read_text(encoding="utf-8").splitlines()
        except Exception as exc:  # noqa: BLE001
            log.warning("[%s] could not read inbox: %s", self.name, exc)
            return []

        out: list[Listing] = []
        for line in raw_lines:
            line = line.strip()
            if not line:
                continue
            try:
                listing = Listing.from_dict(json.loads(line), source=self.name)
                if listing.title and listing.url:
                    out.append(listing)
            except Exception as exc:  # noqa: BLE001
                log.debug("[%s] skipping bad line: %s", self.name, exc)

        if self.consume and out:
            self.path.write_text("", encoding="utf-8")
        if out:
            log.info("[%s] %d listings from inbox", self.name, len(out))
        return out


def build_sources(cfg: dict) -> list[Source]:
    """Instantiate whatever is enabled in config.yaml."""
    sources: list[Source] = []
    for entry in cfg.get("sources", []):
        if not entry.get("enabled", True):
            continue
        kind = entry.get("type")
        name = entry.get("name", kind)
        try:
            if kind == "apify":
                sources.append(ApifySource(
                    token=entry["token"], actor_id=entry["actor_id"],
                    run_input=entry.get("run_input", {}), name=name,
                ))
            elif kind == "http_provider":
                sources.append(HttpProviderSource(
                    base_url=entry["base_url"], api_key=entry.get("api_key", ""),
                    params=entry.get("params", {}), name=name,
                    auth_header=entry.get("auth_header", "Authorization"),
                    auth_scheme=entry.get("auth_scheme", "Bearer"),
                    results_path=entry.get("results_path", "data"),
                ))
            elif kind == "jsonl_inbox":
                sources.append(JsonlInboxSource(
                    path=entry["path"], name=name,
                    consume=entry.get("consume", True),
                ))
            else:
                log.warning("unknown source type: %r", kind)
        except KeyError as exc:
            log.error("source %r missing required key %s", name, exc)
    return sources
