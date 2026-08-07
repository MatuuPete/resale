import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Bookmark, Trash2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCandidates, useDeleteCandidate, useSaveCandidate } from "@/hooks/useData";
import { computeMargin, CONDITION_LABEL } from "@/lib/pricing";
import { php, pct, relativeDate, cn } from "@/lib/utils";
import type { CandidateStatus } from "@/types/database";

const STATUSES: CandidateStatus[] = ["watching", "contacted", "negotiating", "bought", "passed", "sold"];

const STATUS_STYLE: Record<CandidateStatus, string> = {
  watching:    "text-sky-400",
  contacted:   "text-amber-400",
  negotiating: "text-amber-400",
  bought:      "text-lime",
  sold:        "text-lime",
  passed:      "text-zinc-500",
};

export default function Candidates() {
  const { data, isLoading } = useCandidates();
  const del = useDeleteCandidate();
  const save = useSaveCandidate();
  const [filter, setFilter] = useState<string>("open");

  const visible = useMemo(() => {
    const all = data ?? [];
    if (filter === "all") return all;
    if (filter === "open") return all.filter((c) => ["watching", "contacted", "negotiating"].includes(c.status));
    return all.filter((c) => c.status === filter);
  }, [data, filter]);

  const totals = useMemo(() => {
    return visible.reduce(
      (acc, c) => {
        const m = computeMargin({
          buyPrice: c.target_buy ?? c.ask_price,
          sellPrice: c.expected_sell ?? 0,
          feesPct: c.fees_pct,
          logisticsCost: c.logistics_cost,
        });
        acc.outlay += c.target_buy ?? c.ask_price;
        acc.net += c.expected_sell ? m.net : 0;
        return acc;
      },
      { outlay: 0, net: 0 },
    );
  }, [visible]);

  return (
    <div>
      <PageHeader
        title="Candidates"
        description="The items you're actually considering, with the margin math attached to each one."
        action={
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open only</SelectItem>
              <SelectItem value="all">All</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {visible.length > 0 && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2">
          <Card><CardContent className="p-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Capital committed</p>
            <p className="font-display text-2xl font-semibold tabular-nums">{php(totals.outlay)}</p>
          </CardContent></Card>
          <Card className="border-lime/25"><CardContent className="p-5">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Projected net</p>
            <p className="font-display text-2xl font-semibold tabular-nums text-lime">{php(totals.net)}</p>
          </CardContent></Card>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Bookmark}
          title="No candidates saved"
          description="Open an item, run the margin calculator on a real asking price, and save it here."
          action={<Button asChild><Link to="/app/truth-table">Browse the truth table</Link></Button>}
        />
      ) : (
        <div className="rounded-2xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Ask</TableHead>
                <TableHead className="text-right">Target buy</TableHead>
                <TableHead className="text-right">Expected sell</TableHead>
                <TableHead className="text-right">Net</TableHead>
                <TableHead className="text-right">ROI</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((c) => {
                const m = computeMargin({
                  buyPrice: c.target_buy ?? c.ask_price,
                  sellPrice: c.expected_sell ?? 0,
                  feesPct: c.fees_pct,
                  logisticsCost: c.logistics_cost,
                });
                const good = c.expected_sell !== null && m.net > 0;
                return (
                  <TableRow key={c.id}>
                    <TableCell className="min-w-[200px]">
                      {c.item ? (
                        <Link to={`/app/items/${c.item.slug}`} className="font-medium hover:text-lime">
                          {c.item.brand} {c.item.model}
                        </Link>
                      ) : <span className="text-muted-foreground">Deleted item</span>}
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {CONDITION_LABEL[c.condition]} · added {relativeDate(c.created_at)}
                      </p>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{php(c.ask_price)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{php(c.target_buy)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{php(c.expected_sell)}</TableCell>
                    <TableCell className={cn("text-right font-medium tabular-nums", good ? "text-lime" : "text-muted-foreground")}>
                      {c.expected_sell ? php(m.net) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {c.expected_sell ? pct(m.roi) : "—"}
                    </TableCell>
                    <TableCell>
                      <Select
                        value={c.status}
                        onValueChange={(v) =>
                          save.mutate({ id: c.id, item_id: c.item_id, ask_price: c.ask_price, status: v as CandidateStatus })}
                      >
                        <SelectTrigger className={cn("h-8 w-36 border-0 bg-transparent px-2 text-xs capitalize", STATUS_STYLE[c.status])}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {STATUSES.map((s) => (
                            <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" onClick={() => del.mutate(c.id)} aria-label="Remove candidate">
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
