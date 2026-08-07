# Marketplace Deal Bot

Watches secondhand marketplaces for gadgets priced below market and posts them to Discord.

The point isn't "a listing exists" — it's *"this one is ₱8,000 under what it actually sells for."*
The bot builds its own price baseline from every listing it sees, then scores new ones against it.

```
sources ──> dedupe ──> watchlist match ──> comps + score ──> Discord embed
```

## Setup

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp config.example.yaml config.yaml   # edit it
export DISCORD_TOKEN="your_bot_token"
python -m deal_bot.bot
```

Discord Developer Portal → your app → Bot → enable **Message Content Intent**.
Invite with the `bot` scope plus Send Messages and Embed Links.

## How scoring works

| Tier | Meaning |
|---|---|
| 🔥 STEAL | ≥30% under median, enough comps to trust it |
| 💰 DEAL | ≥18% under median |
| 🔗 NO PRICE POSTED | Matched your watchlist but the seller hid the price — **link only** |
| ⚠️ TOO CHEAP | Below every comp by a wide margin. Usually bait or a scam, not a bargain |
| *(silent)* | Market price, or not enough comps yet — recorded, not alerted |

**Unpriced listings.** `price` is nullable end to end. If a seller writes "PM for price"
or posts a range, the bot skips scoring and sends you the title, location and link so you
can decide yourself. Toggle with `alert_unpriced` in config. These are never recorded as
comps — an unknown price can't move the baseline.

**Warm-up.** The first poll records everything silently. Without this you'd get hundreds of
alerts on startup, scored against an empty baseline. Expect a day or two before a new
watchlist entry has enough comps to be useful; check with `!comps <key>`.

**Comps are asking prices, not sold prices.** Nobody publishes sold data, so the median
runs optimistic. That's why the thresholds are relative discounts rather than fixed pesos.
After a few weeks of real flips, tune `deal_pct` per item against what you actually paid.

## Commands

- `!comps iphone13` — median, range, and your current deal/steal cutoffs
- `!watchlist` — everything tracked, with comp counts
- `!scan` — force a poll now

## Sources

Adding a site means writing one class with a `fetch() -> list[Listing]` method. Three ship
in `sources.py`:

**`apify`** — Carousell / OLX PH through an Apify actor. Carousell owns OLX Philippines, so
this covers most of the non-Facebook secondhand market here. Start with this one; it works
today and won't cost you an account.

**`http_provider`** — a paid Facebook Marketplace listings API. Meta publishes no listings
API, so every vendor selling you this data runs their own collection infrastructure. Before
paying anyone, **ask for a live Metro Manila sample** — several of the big providers cover
only US/CA/UK/AU/EU and will sell you a plan that returns zero PH results.

**`jsonl_inbox`** — reads listings from a local file, one JSON object per line, then drains
it. This is the seam. Anything that can append a line can feed the bot: a phone shortcut, a
saved-search email parser, a spreadsheet export, or pasting one in by hand while you scroll
Marketplace yourself.

```json
{"id": "abc", "title": "iPhone 13 128gb", "url": "https://facebook.com/marketplace/item/abc", "price": "₱21,500", "location": "Taguig"}
```

## On scraping Facebook directly

There's no script here that logs into Facebook and scrapes it, and that's deliberate.
It's against Meta's terms, and the enforcement is an account ban. In the PH your Facebook
account *is* your reselling business — your buyer threads, your seller rating, your groups.
Losing it costs far more than this bot saves.

If you decide the tradeoff is worth it anyway, the one rule that matters: never run it on
the account you sell from, and have that account's data exported before you start.

The cheaper move most PH resellers skip: Facebook's own saved searches already push
notifications on new matches. Set one per model, let them feed this bot's inbox file, and
you get most of the coverage with none of the ban risk.

## Watchlist tuning

Five models you can genuinely price beat fifty you can't. Each entry needs:

- `any` — title must contain one of these
- `none` — and none of these. This is where the money is. `for parts`, `cracked`,
  `icloud locked`, `replica`, `clone`, `case only`, `swap` are what separate a real find
  from a wasted trip to Greenhills.
- `floor` / `ceiling` — comps outside this band are a different product and get ignored

## Notes

- `poll_seconds` minimum 60. Hammering any source gets you blocked and doesn't make listings appear faster.
- SQLite is fine here. At this volume you will not outgrow it.
- `Store.prune(days=120)` clears old rows; wire it to a cron if the DB grows.
