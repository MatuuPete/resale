"""Turns 'a listing exists' into 'this one is worth ₱4,000 below market'."""

from __future__ import annotations

import re
import statistics
from dataclasses import dataclass
from enum import Enum
from typing import Optional

from .models import Listing
from .store import Store

# Consistent scale factor to make MAD comparable to a standard deviation.
_MAD_TO_SIGMA = 1.4826


class Tier(str, Enum):
    STEAL = "STEAL"            # big discount, enough comps to trust it
    DEAL = "DEAL"              # solid discount
    REVIEW = "REVIEW"          # matched the watchlist but has no posted price
    THIN = "THIN"              # matched, but not enough comps to judge yet
    SUSPICIOUS = "SUSPICIOUS"  # too cheap to be real -- usually bait or a scam
    SKIP = "SKIP"              # not interesting


@dataclass(slots=True)
class WatchItem:
    """One thing you know how to price and resell."""

    key: str
    label: str
    any_of: list[str]                 # title must contain at least one
    none_of: list[str]                # ...and none of these
    floor: Optional[int] = None       # comps below this are junk/parts/scam
    ceiling: Optional[int] = None     # comps above this are a different item
    min_comps: int = 6
    deal_pct: float = 0.18            # >=18% under median
    steal_pct: float = 0.30           # >=30% under median

    @classmethod
    def from_config(cls, d: dict) -> "WatchItem":
        return cls(
            key=d["key"],
            label=d.get("label", d["key"]),
            any_of=[s.lower() for s in d.get("any", [])],
            none_of=[s.lower() for s in d.get("none", [])],
            floor=d.get("floor"),
            ceiling=d.get("ceiling"),
            min_comps=d.get("min_comps", 6),
            deal_pct=d.get("deal_pct", 0.18),
            steal_pct=d.get("steal_pct", 0.30),
        )

    def matches(self, title: str) -> bool:
        t = re.sub(r"\s+", " ", title.lower())
        if not any(term in t for term in self.any_of):
            return False
        return not any(term in t for term in self.none_of)


@dataclass(slots=True)
class Verdict:
    tier: Tier
    item: Optional[WatchItem] = None
    median: Optional[int] = None
    discount: Optional[float] = None   # 0.25 == 25% under median
    comp_count: int = 0
    note: str = ""

    @property
    def alertable(self) -> bool:
        return self.tier in (Tier.STEAL, Tier.DEAL, Tier.REVIEW, Tier.SUSPICIOUS)

    def savings(self, price: Optional[int]) -> Optional[int]:
        if self.median is None or price is None:
            return None
        return self.median - price


class Engine:
    def __init__(self, watchlist: list[WatchItem], store: Store,
                 comp_window_days: int = 45,
                 suspicious_sigma: float = 3.5,
                 suspicious_pct: float = 0.55) -> None:
        self.watchlist = watchlist
        self.store = store
        self.comp_window_days = comp_window_days
        self.suspicious_sigma = suspicious_sigma
        self.suspicious_pct = suspicious_pct

    def match(self, listing: Listing) -> Optional[WatchItem]:
        for item in self.watchlist:
            if item.matches(listing.title):
                return item
        return None

    def evaluate(self, listing: Listing) -> Verdict:
        item = self.match(listing)
        if item is None:
            return Verdict(Tier.SKIP)

        # Feed the comps table first so the model learns even from listings
        # that aren't deals themselves.
        in_band = (
            listing.price is not None
            and (item.floor is None or listing.price >= item.floor)
            and (item.ceiling is None or listing.price <= item.ceiling)
        )
        if in_band:
            self.store.add_comp(listing, item.key)

        comps = self.store.comps_for(
            item.key, days=self.comp_window_days,
            floor=item.floor, ceiling=item.ceiling,
        )

        # No published price -> can't score it, but you still want the link.
        if listing.price is None:
            median = int(statistics.median(comps)) if len(comps) >= item.min_comps else None
            return Verdict(
                Tier.REVIEW, item, median=median, comp_count=len(comps),
                note="Seller didn't post a price - message them to find out.",
            )

        if len(comps) < item.min_comps:
            return Verdict(
                Tier.THIN, item, comp_count=len(comps),
                note=f"Only {len(comps)}/{item.min_comps} comps so far. Still learning this model.",
            )

        median = int(statistics.median(comps))
        if median <= 0:
            return Verdict(Tier.SKIP, item, comp_count=len(comps))

        discount = (median - listing.price) / median

        # Absurdly-low outlier check. On PH marketplaces a price far below the
        # rest of the market is far more often bait, a scam, or a parts unit
        # than a real bargain -- so flag it rather than hiding or trusting it.
        # Two bounds, and the price must clear both. Tightly clustered comps
        # make MAD tiny, so the sigma test alone would brand every real
        # bargain a scam; the percentage bound keeps it honest.
        mad = statistics.median([abs(c - median) for c in comps])
        sigma = mad * _MAD_TO_SIGMA
        sigma_bound = median - self.suspicious_sigma * sigma if sigma > 0 else 0
        pct_bound = median * (1 - self.suspicious_pct)
        if listing.price < min(sigma_bound, pct_bound):
            return Verdict(
                Tier.SUSPICIOUS, item, median=median, discount=discount,
                comp_count=len(comps),
                note="Priced far below every comp. Verify before sending any deposit.",
            )

        if discount >= item.steal_pct:
            tier = Tier.STEAL
        elif discount >= item.deal_pct:
            tier = Tier.DEAL
        else:
            tier = Tier.SKIP

        return Verdict(tier, item, median=median, discount=discount, comp_count=len(comps))
