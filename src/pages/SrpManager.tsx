import { useMemo, useState } from "react";
import { Check, Store } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useItems, useItemSrp, useRetailers, useSaveSrp } from "@/hooks/useData";
import { php, relativeDate } from "@/lib/utils";

/**
 * Where brand-new prices get entered. SRP rows are append-only per day, so this
 * builds a price history rather than overwriting yesterday's capture.
 */
export default function SrpManager() {
  const { data: items } = useItems();
  const { data: retailers } = useRetailers();
  const save = useSaveSrp();

  const [itemId, setItemId] = useState<string>("");
  const [retailerId, setRetailerId] = useState<string>("");
  const [price, setPrice] = useState<string>("");
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [done, setDone] = useState(false);

  const { data: existing } = useItemSrp(itemId || undefined);
  const selectedItem = useMemo(() => items?.find((i) => i.id === itemId), [items, itemId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(price);
    if (!itemId || !retailerId || !Number.isFinite(value) || value <= 0) return;
    await save.mutateAsync({
      item_id: itemId,
      retailer_id: retailerId,
      price: Math.round(value),
      in_stock: true,
      source_url: url.trim() || null,
      note: note.trim() || null,
    });
    setPrice(""); setUrl(""); setNote("");
    setDone(true);
    setTimeout(() => setDone(false), 2500);
  }

  return (
    <div>
      <PageHeader
        title="SRP Manager"
        description="Brand-new retail prices from Philippine stores. This is the anchor every resale number is measured against — keep it current."
      />

      <div className="grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Record a price</CardTitle>
            <CardDescription>One capture per item, per store, per day.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="space-y-4">
              <div>
                <Label>Item</Label>
                <Select value={itemId} onValueChange={setItemId}>
                  <SelectTrigger className="mt-1.5"><SelectValue placeholder="Pick an item" /></SelectTrigger>
                  <SelectContent>
                    {(items ?? []).map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.brand} {i.model} {i.variant ? `· ${i.variant}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label>Retailer</Label>
                <Select value={retailerId} onValueChange={setRetailerId}>
                  <SelectTrigger className="mt-1.5"><SelectValue placeholder="Pick a store" /></SelectTrigger>
                  <SelectContent>
                    {(retailers ?? []).map((r) => (
                      <SelectItem key={r.id} value={r.id}>{r.name} · {r.kind}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="price">Price (₱)</Label>
                <Input id="price" type="number" min={1} value={price} onChange={(e) => setPrice(e.target.value)}
                       placeholder="40990" className="mt-1.5 tabular-nums" required />
              </div>

              <div>
                <Label htmlFor="url">Source link (optional)</Label>
                <Input id="url" type="url" value={url} onChange={(e) => setUrl(e.target.value)}
                       placeholder="https://kimstore.com/…" className="mt-1.5" />
              </div>

              <div>
                <Label htmlFor="note">Note (optional)</Label>
                <Input id="note" value={note} onChange={(e) => setNote(e.target.value)}
                       placeholder="Sale price, ends Sunday" className="mt-1.5" />
              </div>

              <Button type="submit" className="w-full gap-2" disabled={save.isPending || !itemId || !retailerId}>
                {done ? <><Check className="h-4 w-4" /> Saved</> : "Save capture"}
              </Button>
              {save.isError && <p className="text-xs text-destructive">{(save.error as Error).message}</p>}
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              {selectedItem ? `${selectedItem.brand} ${selectedItem.model}` : "Current SRPs"}
            </CardTitle>
            <CardDescription>
              {selectedItem
                ? "Latest capture per store for this item."
                : "Pick an item on the left to see what's already recorded."}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-0">
            {!itemId ? (
              <div className="flex flex-col items-center gap-3 py-16 text-center">
                <Store className="h-6 w-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">No item selected.</p>
              </div>
            ) : !existing || existing.length === 0 ? (
              <p className="px-6 py-14 text-center text-sm text-muted-foreground">
                Nothing recorded for this item yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead>Store</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">Captured</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {existing.map((s) => (
                    <TableRow key={s.retailer_id}>
                      <TableCell className="font-medium">{s.retailer_name}</TableCell>
                      <TableCell><Badge variant="muted" className="capitalize">{s.retailer_kind}</Badge></TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{php(s.price)}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{relativeDate(s.captured_at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
