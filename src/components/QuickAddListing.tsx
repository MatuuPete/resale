import { useMemo, useState } from "react";
import { Check, Link2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TierBadge } from "@/components/TierBadge";
import { useItems, useTruthTable } from "@/hooks/useData";
import { supabase } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { listingUid, matchItem, parsePrice } from "@/lib/matching";
import { scoreTier, CONDITION_LABEL } from "@/lib/pricing";
import { php, cn } from "@/lib/utils";
import type { ListingCondition, ListingSource } from "@/types/database";

/** Guess the platform from the URL so you don't have to pick it every time. */
function detectSource(url: string): ListingSource {
  const u = url.toLowerCase();
  if (u.includes("carousell")) return "carousell";
  if (u.includes("facebook") || u.includes("fb.com")) return "facebook";
  if (u.includes("shopee")) return "shopee";
  if (u.includes("lazada")) return "lazada";
  return "other";
}

/**
 * The fastest route from "I'm looking at a listing" to "it's in the database".
 * Paste, glance at the match, save. No CSV, no scraper, no API token.
 */
export function QuickAddListing({ defaultItemId }: { defaultItemId?: string }) {
  const { data: items } = useItems();
  const { data: rows } = useTruthTable();
  const qc = useQueryClient();

  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [condition, setCondition] = useState<ListingCondition>("used");
  const [location, setLocation] = useState("");
  const [overrideItem, setOverrideItem] = useState<string>(defaultItemId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState(0);

  const source = useMemo(() => detectSource(url), [url]);
  const parsedPrice = useMemo(() => parsePrice(price), [price]);

  // Title decides the match, unless you override it.
  const autoMatch = useMemo(
    () => (items && title ? matchItem(title, items) : null),
    [items, title],
  );
  const itemId = overrideItem || autoMatch?.id || "";
  const matchedItem = items?.find((i) => i.id === itemId) ?? null;
  const row = rows?.find((r) => r.item_id === itemId) ?? null;

  // Live verdict, using the same engine the rest of the app uses.
  const verdict = useMemo(() => {
    if (!row || parsedPrice === null) return null;
    const shape = [row.resale_min, row.resale_p25, row.resale_median, row.resale_p75, row.resale_max]
      .filter((v): v is number => v !== null);
    if (!shape.length) return null;
    const reps = Math.max(1, Math.ceil(row.comp_count / shape.length));
    const comps = Array.from({ length: reps }).flatMap(() => shape);
    return scoreTier({
      price: parsedPrice,
      median: row.resale_median,
      comps,
      minComps: row.min_comps,
      dealPct: row.deal_pct,
      stealPct: row.steal_pct,
    });
  }, [row, parsedPrice]);

  function reset(keepOpen: boolean) {
    setUrl(""); setTitle(""); setPrice(""); setLocation("");
    setOverrideItem(defaultItemId ?? "");
    setError(null);
    if (!keepOpen) setOpen(false);
  }

  async function save(addAnother: boolean) {
    setError(null);
    if (!url.trim() || !title.trim()) { setError("URL and title are both needed."); return; }
    if (!itemId) { setError("No item matched. Pick one manually below."); return; }

    setSaving(true);
    try {
      const { error: err } = await supabase.from("listings").upsert({
        uid: await listingUid(source, "", url.trim()),
        source,
        native_id: null,
        item_id: itemId,
        title: title.trim(),
        url: url.trim(),
        price: parsedPrice,
        condition,
        location: location.trim() || null,
        posted_at: new Date().toISOString(),
        raw: { added_by: "quick-add" },
      }, { onConflict: "uid" });
      if (err) throw err;

      await Promise.all([
        qc.invalidateQueries({ queryKey: ["truth-table"] }),
        qc.invalidateQueries({ queryKey: ["scored-listings"] }),
        qc.invalidateQueries({ queryKey: ["truth-row"] }),
      ]);
      setSavedCount((n) => n + 1);
      reset(addAnother);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const compsNeeded = row ? Math.max(0, row.min_comps - row.comp_count) : null;

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) setSavedCount(0); }}>
      <DialogTrigger asChild>
        <Button className="gap-2"><Plus className="h-4 w-4" /> Add listing</Button>
      </DialogTrigger>

      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a listing you found</DialogTitle>
          <DialogDescription>
            Paste it straight off Carousell or Marketplace. Six of these on one item and
            you have a real median to price against.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label htmlFor="qa-url">Listing URL</Label>
            <div className="relative mt-1.5">
              <Link2 className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="qa-url" value={url} onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.carousell.ph/p/..." className="pl-9"
              />
            </div>
            {url && (
              <p className="mt-1.5 text-xs capitalize text-muted-foreground">
                Detected as <span className="text-foreground">{source}</span>
              </p>
            )}
          </div>

          <div>
            <Label htmlFor="qa-title">Listing title</Label>
            <Input
              id="qa-title" value={title} onChange={(e) => setTitle(e.target.value)}
              placeholder="iPhone 16 128GB complete with box" className="mt-1.5"
            />
            <p className={cn("mt-1.5 text-xs", matchedItem ? "text-lime" : "text-muted-foreground")}>
              {matchedItem
                ? `Matched: ${matchedItem.brand} ${matchedItem.model}${matchedItem.variant ? ` ${matchedItem.variant}` : ""}`
                : "No item matched yet — the title drives matching."}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="qa-price">Asking price</Label>
              <Input
                id="qa-price" value={price} onChange={(e) => setPrice(e.target.value)}
                placeholder="₱26,500 or 'PM'" className="mt-1.5 tabular-nums"
              />
              <p className="mt-1.5 text-xs text-muted-foreground">
                {parsedPrice === null ? "No price — saved for review" : `Reads as ${php(parsedPrice)}`}
              </p>
            </div>
            <div>
              <Label>Condition</Label>
              <Select value={condition} onValueChange={(v) => setCondition(v as ListingCondition)}>
                <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(CONDITION_LABEL) as ListingCondition[]).map((c) => (
                    <SelectItem key={c} value={c}>{CONDITION_LABEL[c]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="qa-loc">Location</Label>
              <Input
                id="qa-loc" value={location} onChange={(e) => setLocation(e.target.value)}
                placeholder="Quezon City" className="mt-1.5"
              />
            </div>
            <div>
              <Label>Item {autoMatch && !overrideItem ? "(auto)" : "(override)"}</Label>
              <Select value={overrideItem} onValueChange={setOverrideItem}>
                <SelectTrigger className="mt-1.5"><SelectValue placeholder="Auto from title" /></SelectTrigger>
                <SelectContent>
                  {(items ?? []).map((i) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.brand} {i.model}{i.variant ? ` · ${i.variant}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {row && (
            <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm">
              {verdict ? (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-muted-foreground">
                      Median {php(row.resale_median)} · SRP {php(row.srp_reference)}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{verdict.note}</p>
                  </div>
                  <TierBadge tier={verdict.tier} />
                </div>
              ) : (
                <p className="text-muted-foreground">
                  {compsNeeded && compsNeeded > 0
                    ? `${row.comp_count} of ${row.min_comps} comps so far. ${compsNeeded} more and this item starts giving verdicts.`
                    : "Add a price to see the verdict."}
                </p>
              )}
            </div>
          )}

          {error && <p className="text-sm text-destructive">{error}</p>}
          {savedCount > 0 && (
            <p className="flex items-center gap-2 text-sm text-lime">
              <Check className="h-4 w-4" /> {savedCount} saved this session
            </p>
          )}

          <div className="flex gap-2">
            <Button onClick={() => save(true)} disabled={saving} className="flex-1">
              {saving ? "Saving…" : "Save and add another"}
            </Button>
            <Button variant="outline" onClick={() => save(false)} disabled={saving}>
              Save and close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
