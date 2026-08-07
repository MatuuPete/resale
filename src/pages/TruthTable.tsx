import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpDown, ExternalLink, Search, Table2 } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyState } from "@/components/EmptyState";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTruthTable, useCategories, useSrpLinks } from "@/hooks/useData";
import { BudgetFilter } from "@/components/BudgetFilter";
import { QuickAddListing } from "@/components/QuickAddListing";
import { useBudget, rowPassesBudget, projectedNet, entryPrice } from "@/hooks/useBudget";
import { CONFIDENCE_META } from "@/lib/pricing";
import { php, pct, cn } from "@/lib/utils";
import type { TruthRow } from "@/types/database";

type SortKey = "item" | "srp" | "resale" | "depreciation" | "spread" | "net" | "comps";

const HEADERS: { key: SortKey; label: string; align?: string; hint?: string }[] = [
  { key: "item",         label: "Item" },
  { key: "srp",          label: "Brand new (SRP)", align: "text-right", hint: "Weighted reference across PH retailers" },
  { key: "resale",       label: "Resale median",   align: "text-right", hint: "Median asking price, last 45 days" },
  { key: "depreciation", label: "Depreciation",    align: "text-right", hint: "How far the used market sits below new" },
  { key: "spread",       label: "Buy→sell spread", align: "text-right", hint: "25th percentile up to the median" },
  { key: "net",          label: "Net after costs", align: "text-right", hint: "Projected profit using your fee and logistics assumptions" },
  { key: "comps",        label: "Comps",           align: "text-right", hint: "Priced listings behind the median" },
];

export default function TruthTable() {
  const { data: rows, isLoading, error } = useTruthTable();
  const { data: categories } = useCategories();
  const [q, setQ] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({ key: "spread", dir: "desc" });
  const budget = useBudget();
  const { data: srpLinks } = useSrpLinks();

  const visible = useMemo(() => {
    let out = rows ?? [];
    out = out.filter((r) => rowPassesBudget(r, budget));
    if (q.trim()) {
      const needle = q.toLowerCase();
      out = out.filter((r) =>
        `${r.brand} ${r.model} ${r.variant ?? ""}`.toLowerCase().includes(needle));
    }
    if (category !== "all") out = out.filter((r) => r.category_id === category);

    const num = (v: number | null) => (v === null ? Number.NEGATIVE_INFINITY : v);
    return [...out].sort((a, b) => {
      const dir = sort.dir === "asc" ? 1 : -1;
      switch (sort.key) {
        case "item":         return dir * `${a.brand} ${a.model}`.localeCompare(`${b.brand} ${b.model}`);
        case "srp":          return dir * (num(a.srp_reference) - num(b.srp_reference));
        case "resale":       return dir * (num(a.resale_median) - num(b.resale_median));
        case "depreciation": return dir * (num(a.depreciation_pct) - num(b.depreciation_pct));
        case "spread":       return dir * (num(a.spread_pct) - num(b.spread_pct));
        case "net":          return dir * (num(projectedNet(a, budget)) - num(projectedNet(b, budget)));
        case "comps":        return dir * (a.comp_count - b.comp_count);
      }
    });
  }, [rows, q, category, sort, budget]);

  function toggleSort(key: SortKey) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: "desc" }));
  }

  return (
    <div>
      <PageHeader
        title="Truth Table"
        description="Brand-new retail price on one side, the live resale market on the other. The spread column is the only one that pays."
        action={<QuickAddListing />}
      />

      <BudgetFilter resultCount={visible.length} totalCount={rows?.length} />

      <div className="mb-5 flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search iPhone, RTX, PS5…"
            className="pl-10"
          />
        </div>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="sm:w-56"><SelectValue placeholder="All categories" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {(categories ?? []).map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {error && (
        <div className="mb-5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive-foreground">
          Could not load the table: {(error as Error).message}
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
        </div>
      ) : visible.length === 0 ? (
        <EmptyState
          icon={Table2}
          title="Nothing to compare yet"
          description="Add items and at least one brand-new SRP capture, then let listings come in through the ingest endpoint."
        />
      ) : (
        <div className="rounded-2xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {HEADERS.map((h) => (
                  <TableHead key={h.key} className={h.align}>
                    <button
                      onClick={() => toggleSort(h.key)}
                      title={h.hint}
                      className={cn(
                        "inline-flex items-center gap-1.5 transition-colors hover:text-foreground",
                        sort.key === h.key && "text-lime",
                      )}
                    >
                      {h.label}
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((r) => (
                <Row key={r.item_id} row={r} srpUrl={srpLinks?.[r.item_id] ?? null} />
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        Depreciation compares the resale median against the weighted brand-new reference.
        Spread is the 25th percentile up to the median — the realistic buy and sell points,
        not the best and worst listing you can find.
      </p>
    </div>
  );
}

function Row({ row, srpUrl }: { row: TruthRow; srpUrl: string | null }) {
  const budget = useBudget();
  const conf = CONFIDENCE_META[row.confidence];
  const thin = row.comp_count < row.min_comps;
  const net = projectedNet(row, budget);
  const entry = entryPrice(row);

  return (
    <TableRow>
      <TableCell className="min-w-[220px]">
        <Link to={`/app/items/${row.slug}`} className="group block">
          <p className="font-medium leading-tight group-hover:text-lime">
            {row.brand} {row.model}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {row.variant ?? "—"}
            {row.category_name && <span className="ml-2 opacity-60">{row.category_name}</span>}
          </p>
        </Link>
      </TableCell>

      <TableCell className="text-right">
        <p className="font-medium tabular-nums">{php(row.srp_reference)}</p>
        {srpUrl ? (
          <a
            href={srpUrl} target="_blank" rel="noreferrer noopener"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-lime"
          >
            {row.srp_sources} store{(row.srp_sources ?? 0) > 1 ? "s" : ""}
            <ExternalLink className="h-3 w-3" />
          </a>
        ) : (
          <p className="text-xs text-muted-foreground tabular-nums">
            {row.srp_sources ? `${row.srp_sources} stores` : "no SRP"}
          </p>
        )}
      </TableCell>

      <TableCell className="text-right">
        <p className="font-medium tabular-nums">{php(row.resale_median)}</p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {row.resale_p25 !== null ? `${php(row.resale_p25)} – ${php(row.resale_p75)}` : "—"}
        </p>
      </TableCell>

      <TableCell className="text-right">
        <p className={cn("font-medium tabular-nums", (row.depreciation_pct ?? 0) > 0.3 ? "text-amber-400" : "")}>
          {pct(row.depreciation_pct)}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">{php(row.depreciation_php)}</p>
      </TableCell>

      <TableCell className="text-right">
        <p className={cn("font-medium tabular-nums", (row.spread_pct ?? 0) >= 0.15 ? "text-lime" : "")}>
          {thin ? "—" : pct(row.spread_pct)}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">{thin ? "need comps" : php(row.spread_php)}</p>
      </TableCell>

      <TableCell className="text-right">
        <p className={cn("font-medium tabular-nums", net !== null && net > 0 ? "text-lime" : "text-muted-foreground")}>
          {net === null ? "—" : php(net)}
        </p>
        <p className="text-xs text-muted-foreground tabular-nums">
          {entry === null ? "no entry price" : `buy ~${php(entry)}`}
        </p>
      </TableCell>

      <TableCell className="text-right">
        <p className="font-medium tabular-nums">{row.comp_count}</p>
        <p className={cn("text-xs", conf.className)}>{conf.label}</p>
      </TableCell>
    </TableRow>
  );
}
