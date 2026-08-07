"""Core data types shared by every source."""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional


# ---------------------------------------------------------------- price parsing

# Matches "₱4,500" / "PHP 4500" / "P 4.5k" / "4500 pesos" / "12,999.00"
_PRICE_RE = re.compile(
    r"(?:₱|php|p)?\s*"
    r"(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)"
    r"\s*(k)?",
    re.IGNORECASE,
)

_FREE_TOKENS = {"free", "libre", "giveaway", "0"}


def parse_price(raw: Any) -> Optional[int]:
    """Best-effort parse of a marketplace price into whole pesos.

    Returns None when there is genuinely no usable price ("Please message",
    "Ask for price", empty, or a range we shouldn't guess at). None is a
    first-class value here -- those listings still get alerted, just in a
    separate tier.
    """
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        return int(raw) if raw > 0 else None

    text = str(raw).strip().lower()
    if not text:
        return None
    if text in _FREE_TOKENS:
        return 0

    # A range ("5000-7000") is ambiguous; treat as unpriced rather than guess.
    if re.search(r"\d\s*(?:-|–|to)\s*\d", text):
        return None

    m = _PRICE_RE.search(text)
    if not m:
        return None

    number = m.group(1).replace(",", "")
    try:
        value = float(number)
    except ValueError:
        return None

    if m.group(2):  # trailing "k"
        value *= 1000

    value = int(round(value))
    return value if value > 0 else None


# ---------------------------------------------------------------- listing

@dataclass(slots=True)
class Listing:
    """One marketplace listing, normalised across sources."""

    source: str                      # "facebook", "carousell", ...
    native_id: str                   # id as given by the source
    title: str
    url: str
    price: Optional[int] = None      # whole pesos; None == price not published
    location: Optional[str] = None
    posted_at: Optional[datetime] = None
    image_url: Optional[str] = None
    raw: dict[str, Any] = field(default_factory=dict)

    @property
    def uid(self) -> str:
        """Stable cross-run identity.

        Some sources rotate their ids, so we fall back to hashing the URL,
        which is the one thing that stays put.
        """
        base = f"{self.source}:{self.native_id}" if self.native_id else f"{self.source}:{self.url}"
        return hashlib.sha1(base.encode("utf-8")).hexdigest()[:20]

    @property
    def has_price(self) -> bool:
        return self.price is not None

    def price_display(self) -> str:
        if self.price is None:
            return "No price posted"
        if self.price == 0:
            return "Free"
        return f"₱{self.price:,}"

    @classmethod
    def from_dict(cls, d: dict[str, Any], source: str) -> "Listing":
        """Tolerant constructor for provider payloads with varying key names."""

        def pick(*keys, default=None):
            for k in keys:
                if d.get(k) not in (None, ""):
                    return d[k]
            return default

        posted = pick("posted_at", "createdAt", "created_at", "listedAt")
        if isinstance(posted, str):
            try:
                posted = datetime.fromisoformat(posted.replace("Z", "+00:00"))
            except ValueError:
                posted = None
        elif isinstance(posted, (int, float)):
            posted = datetime.fromtimestamp(posted, tz=timezone.utc)

        return cls(
            source=source,
            native_id=str(pick("id", "listing_id", "itemId", "native_id", default="")),
            title=str(pick("title", "name", "marketplace_listing_title", default="")).strip(),
            url=str(pick("url", "link", "permalink", "listingUrl", default="")).strip(),
            price=parse_price(pick("price", "amount", "listing_price", "formatted_price")),
            location=pick("location", "city", "locationText"),
            posted_at=posted,
            image_url=pick("image_url", "image", "thumbnail", "primary_photo"),
            raw=d,
        )
