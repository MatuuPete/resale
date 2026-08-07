import { useState } from "react";
import { Link } from "react-router-dom";
import { Boxes, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCategories, useItems } from "@/hooks/useData";
import { supabase } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { slugify, php } from "@/lib/utils";

export default function Items() {
  const { data: items, isLoading } = useItems();
  const { data: categories } = useCategories();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    brand: "", model: "", variant: "", category_id: "",
    match_any: "", match_none: "", price_floor: "", price_ceiling: "",
  });

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const { data: auth } = await supabase.auth.getUser();
      const { error: err } = await supabase.from("items").insert({
        slug: slugify(`${form.brand} ${form.model} ${form.variant}`),
        brand: form.brand.trim(),
        model: form.model.trim(),
        variant: form.variant.trim() || null,
        category_id: form.category_id || null,
        match_any: form.match_any.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
        match_none: form.match_none.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
        price_floor: form.price_floor ? Number(form.price_floor) : null,
        price_ceiling: form.price_ceiling ? Number(form.price_ceiling) : null,
        created_by: auth.user?.id ?? null,
      });
      if (err) throw err;
      await qc.invalidateQueries({ queryKey: ["items"] });
      await qc.invalidateQueries({ queryKey: ["truth-table"] });
      setOpen(false);
      setForm({ brand: "", model: "", variant: "", category_id: "", match_any: "", match_none: "", price_floor: "", price_ceiling: "" });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Items"
        description="The canonical products everything else hangs off. Matching rules decide which listings get pulled in."
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button className="gap-2"><Plus className="h-4 w-4" /> New item</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add an item</DialogTitle>
                <DialogDescription>
                  Only add models you can actually price and flip. Five good entries beat fifty bad ones.
                </DialogDescription>
              </DialogHeader>
              <form onSubmit={create} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div><Label htmlFor="brand">Brand</Label>
                    <Input id="brand" required value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} placeholder="Apple" className="mt-1.5" /></div>
                  <div><Label htmlFor="model">Model</Label>
                    <Input id="model" required value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} placeholder="iPhone 14" className="mt-1.5" /></div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label htmlFor="variant">Variant</Label>
                    <Input id="variant" value={form.variant} onChange={(e) => setForm({ ...form, variant: e.target.value })} placeholder="128GB" className="mt-1.5" /></div>
                  <div><Label>Category</Label>
                    <Select value={form.category_id} onValueChange={(v) => setForm({ ...form, category_id: v })}>
                      <SelectTrigger className="mt-1.5"><SelectValue placeholder="Pick one" /></SelectTrigger>
                      <SelectContent>
                        {(categories ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select></div>
                </div>
                <div><Label htmlFor="any">Title must contain any of</Label>
                  <Input id="any" value={form.match_any} onChange={(e) => setForm({ ...form, match_any: e.target.value })} placeholder="iphone 14, iphone14" className="mt-1.5" />
                  <p className="mt-1 text-xs text-muted-foreground">Comma separated, lowercase.</p></div>
                <div><Label htmlFor="none">…and none of</Label>
                  <Input id="none" value={form.match_none} onChange={(e) => setForm({ ...form, match_none: e.target.value })} placeholder="pro, plus, case, for parts, icloud" className="mt-1.5" /></div>
                <div className="grid grid-cols-2 gap-3">
                  <div><Label htmlFor="floor">Price floor (₱)</Label>
                    <Input id="floor" type="number" value={form.price_floor} onChange={(e) => setForm({ ...form, price_floor: e.target.value })} placeholder="15000" className="mt-1.5" /></div>
                  <div><Label htmlFor="ceil">Price ceiling (₱)</Label>
                    <Input id="ceil" type="number" value={form.price_ceiling} onChange={(e) => setForm({ ...form, price_ceiling: e.target.value })} placeholder="50000" className="mt-1.5" /></div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Anything outside the band is treated as a parts unit or a different product and never enters the median.
                </p>
                {error && <p className="text-sm text-destructive">{error}</p>}
                <DialogFooter>
                  <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Create item"}</Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        }
      />

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32 w-full" />)}
        </div>
      ) : (items ?? []).length === 0 ? (
        <EmptyState icon={Boxes} title="No items yet" description="Add the first product you want to track." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(items ?? []).map((i) => (
            <Link key={i.id} to={`/app/items/${i.slug}`}>
              <Card className="h-full transition-colors hover:border-white/20">
                <CardContent className="p-5">
                  <p className="font-display text-base font-semibold">{i.brand} {i.model}</p>
                  <p className="mt-0.5 text-sm text-muted-foreground">{i.variant ?? "—"}</p>
                  <div className="mt-4 flex flex-wrap gap-1.5">
                    {i.match_any.slice(0, 3).map((m) => (
                      <Badge key={m} variant="muted" className="font-normal">{m}</Badge>
                    ))}
                  </div>
                  <p className="mt-4 text-xs text-muted-foreground tabular-nums">
                    Band {php(i.price_floor)} – {php(i.price_ceiling)} · needs {i.min_comps} comps
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
