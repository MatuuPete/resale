"""SQLite persistence: what we've already alerted on, and price history."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterable, Optional

from .models import Listing

_SCHEMA = """
CREATE TABLE IF NOT EXISTS seen (
    uid         TEXT PRIMARY KEY,
    source      TEXT NOT NULL,
    url         TEXT,
    title       TEXT,
    first_seen  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS comps (
    uid         TEXT PRIMARY KEY,
    model_key   TEXT NOT NULL,
    price       INTEGER NOT NULL,
    source      TEXT NOT NULL,
    url         TEXT,
    seen_at     TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_comps_model ON comps(model_key, seen_at);
"""


def _now() -> str:
    return datetime.now(tz=timezone.utc).isoformat()


class Store:
    def __init__(self, path: str | Path = "deals.db") -> None:
        self.path = str(path)
        self.conn = sqlite3.connect(self.path)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(_SCHEMA)
        self.conn.commit()

    # ------------------------------------------------------------ dedupe

    def is_new(self, listing: Listing) -> bool:
        cur = self.conn.execute("SELECT 1 FROM seen WHERE uid = ?", (listing.uid,))
        return cur.fetchone() is None

    def mark_seen(self, listing: Listing) -> None:
        self.conn.execute(
            "INSERT OR IGNORE INTO seen (uid, source, url, title, first_seen) "
            "VALUES (?, ?, ?, ?, ?)",
            (listing.uid, listing.source, listing.url, listing.title, _now()),
        )
        self.conn.commit()

    def filter_new(self, listings: Iterable[Listing]) -> list[Listing]:
        return [l for l in listings if self.is_new(l)]

    # ------------------------------------------------------------ comps

    def add_comp(self, listing: Listing, model_key: str) -> None:
        """Record an asking price so future listings have something to beat.

        Note these are *asking* prices, not sold prices. They run high, which
        is why the deal threshold in config is a discount off the median
        rather than an absolute number.
        """
        if listing.price is None or listing.price <= 0:
            return
        self.conn.execute(
            "INSERT OR REPLACE INTO comps (uid, model_key, price, source, url, seen_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (listing.uid, model_key, listing.price, listing.source, listing.url, _now()),
        )
        self.conn.commit()

    def comps_for(self, model_key: str, days: int = 45,
                  floor: Optional[int] = None,
                  ceiling: Optional[int] = None) -> list[int]:
        cutoff = (datetime.now(tz=timezone.utc) - timedelta(days=days)).isoformat()
        sql = "SELECT price FROM comps WHERE model_key = ? AND seen_at >= ?"
        params: list = [model_key, cutoff]
        if floor is not None:
            sql += " AND price >= ?"
            params.append(floor)
        if ceiling is not None:
            sql += " AND price <= ?"
            params.append(ceiling)
        return [r["price"] for r in self.conn.execute(sql, params)]

    def comp_count(self, model_key: str, days: int = 45) -> int:
        return len(self.comps_for(model_key, days=days))

    # ------------------------------------------------------------ upkeep

    def prune(self, days: int = 120) -> int:
        cutoff = (datetime.now(tz=timezone.utc) - timedelta(days=days)).isoformat()
        cur = self.conn.execute("DELETE FROM seen WHERE first_seen < ?", (cutoff,))
        self.conn.execute("DELETE FROM comps WHERE seen_at < ?", (cutoff,))
        self.conn.commit()
        return cur.rowcount

    def close(self) -> None:
        self.conn.close()
