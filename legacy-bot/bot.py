"""Discord front end: polls every source, scores, posts what's worth your time."""

from __future__ import annotations

import asyncio
import logging
import os
import statistics
import sys
from pathlib import Path

import discord
import yaml
from discord.ext import commands, tasks

from .models import Listing
from .pricing import Engine, Tier, Verdict, WatchItem
from .sources import build_sources
from .store import Store

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
)
log = logging.getLogger("dealbot")

TIER_STYLE = {
    Tier.STEAL:      (0x2ECC71, "🔥 STEAL"),
    Tier.DEAL:       (0x3498DB, "💰 DEAL"),
    Tier.REVIEW:     (0x95A5A6, "🔗 NO PRICE POSTED"),
    Tier.SUSPICIOUS: (0xE67E22, "⚠️ TOO CHEAP — VERIFY"),
}


def load_config(path: str = "config.yaml") -> dict:
    p = Path(path)
    if not p.exists():
        sys.exit(f"config not found: {p.resolve()}  (copy config.example.yaml)")
    return yaml.safe_load(p.read_text(encoding="utf-8")) or {}


def build_embed(listing: Listing, verdict: Verdict) -> discord.Embed:
    colour, label = TIER_STYLE[verdict.tier]
    title = listing.title if len(listing.title) <= 240 else listing.title[:237] + "..."

    embed = discord.Embed(
        title=title,
        url=listing.url or None,
        colour=colour,
        description=verdict.note or None,
    )
    embed.set_author(name=f"{label} · {verdict.item.label if verdict.item else '?'}")
    embed.add_field(name="Asking", value=listing.price_display(), inline=True)

    if verdict.median:
        embed.add_field(name="Market median", value=f"₱{verdict.median:,}", inline=True)

    saved = verdict.savings(listing.price)
    if saved is not None and verdict.discount is not None and saved > 0:
        embed.add_field(
            name="Spread",
            value=f"₱{saved:,} ({verdict.discount:.0%})",
            inline=True,
        )

    footer = f"{listing.source}"
    if listing.location:
        footer += f" · {listing.location}"
    if verdict.comp_count:
        footer += f" · {verdict.comp_count} comps"
    embed.set_footer(text=footer)

    if listing.image_url:
        embed.set_thumbnail(url=listing.image_url)
    return embed


class DealBot(commands.Bot):
    def __init__(self, cfg: dict) -> None:
        intents = discord.Intents.default()
        intents.message_content = True  # also enable this in the Dev Portal
        super().__init__(command_prefix=cfg.get("prefix", "!"), intents=intents)

        self.cfg = cfg
        self.channel_id = int(cfg["discord"]["channel_id"])
        self.store = Store(cfg.get("db_path", "deals.db"))
        self.watchlist = [WatchItem.from_config(w) for w in cfg.get("watchlist", [])]
        self.engine = Engine(
            self.watchlist, self.store,
            comp_window_days=cfg.get("comp_window_days", 45),
        )
        self.sources = build_sources(cfg)
        self.interval = max(60, int(cfg.get("poll_seconds", 300)))
        self.warmup = bool(cfg.get("warmup_first_run", True))
        self._first_run = True

    async def setup_hook(self) -> None:
        self.poll.change_interval(seconds=self.interval)
        self.poll.start()

    async def on_ready(self) -> None:
        log.info("connected as %s | %d sources | %d watch items",
                 self.user, len(self.sources), len(self.watchlist))

    # ---------------------------------------------------------------- loop

    @tasks.loop(seconds=300)
    async def poll(self) -> None:
        channel = self.get_channel(self.channel_id)
        if channel is None:
            log.error("channel %s not visible to the bot", self.channel_id)
            return

        # Sources are blocking HTTP; keep them off the event loop.
        results = await asyncio.gather(
            *(asyncio.to_thread(s.fetch) for s in self.sources),
            return_exceptions=True,
        )

        listings: list[Listing] = []
        for src, res in zip(self.sources, results):
            if isinstance(res, Exception):
                log.warning("[%s] raised: %s", src.name, res)
            else:
                listings.extend(res)

        fresh = self.store.filter_new(listings)
        log.info("%d fetched, %d new", len(listings), len(fresh))

        # First run: absorb everything into comps without spamming the channel,
        # otherwise you get 300 alerts on startup against an empty baseline.
        silent = self._first_run and self.warmup
        self._first_run = False

        alerts = 0
        for listing in fresh:
            verdict = self.engine.evaluate(listing)
            self.store.mark_seen(listing)

            if silent or not verdict.alertable:
                continue
            if verdict.tier is Tier.REVIEW and not self.cfg.get("alert_unpriced", True):
                continue

            try:
                await channel.send(embed=build_embed(listing, verdict))
                alerts += 1
                await asyncio.sleep(1)  # stay clear of Discord rate limits
            except discord.HTTPException as exc:
                log.warning("send failed: %s", exc)

        if silent:
            log.info("warm-up run: recorded %d listings as baseline, no alerts", len(fresh))
        else:
            log.info("posted %d alerts", alerts)

    @poll.before_loop
    async def _wait(self) -> None:
        await self.wait_until_ready()


def setup_commands(bot: DealBot) -> None:
    @bot.command(name="comps")
    async def comps(ctx: commands.Context, key: str) -> None:
        """!comps iphone13 — show the current baseline for a watch item."""
        item = next((w for w in bot.watchlist if w.key == key), None)
        if item is None:
            keys = ", ".join(w.key for w in bot.watchlist) or "(none configured)"
            await ctx.send(f"Unknown key. Try one of: {keys}")
            return

        prices = bot.store.comps_for(
            item.key, days=bot.engine.comp_window_days,
            floor=item.floor, ceiling=item.ceiling,
        )
        if not prices:
            await ctx.send(f"**{item.label}** — no comps yet.")
            return

        median = int(statistics.median(prices))
        await ctx.send(
            f"**{item.label}** — {len(prices)} comps\n"
            f"median ₱{median:,} · range ₱{min(prices):,}–₱{max(prices):,}\n"
            f"deal under ₱{int(median * (1 - item.deal_pct)):,} · "
            f"steal under ₱{int(median * (1 - item.steal_pct)):,}"
        )

    @bot.command(name="watchlist")
    async def watchlist(ctx: commands.Context) -> None:
        if not bot.watchlist:
            await ctx.send("Watchlist is empty.")
            return
        lines = [
            f"`{w.key}` — {w.label} ({bot.store.comp_count(w.key)} comps)"
            for w in bot.watchlist
        ]
        await ctx.send("\n".join(lines[:25]))

    @bot.command(name="scan")
    async def scan(ctx: commands.Context) -> None:
        """Force a poll now instead of waiting for the interval."""
        await ctx.send("Scanning...")
        await bot.poll()


def main() -> None:
    cfg = load_config(os.environ.get("DEALBOT_CONFIG", "config.yaml"))
    token = os.environ.get("DISCORD_TOKEN") or cfg.get("discord", {}).get("token")
    if not token:
        sys.exit("Set DISCORD_TOKEN in your environment.")

    bot = DealBot(cfg)
    setup_commands(bot)
    bot.run(token)


if __name__ == "__main__":
    main()
