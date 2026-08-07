import { useRef, useState } from "react";
import Papa from "papaparse";
import { Check, FileUp, Terminal, Upload } from "lucide-react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useItems } from "@/hooks/useData";
import { supabase } from "@/lib/supabase";
import { listingUid, matchItem, parsePrice } from "@/lib/matching";
import { php } from "@/lib/utils";
import type { ListingSource } from "@/types/database";

interface Row {
  title: string;
  url: string;
  price: number | null;
  source: ListingSource;
  location: string | null;
  itemLabel: string | null;
  itemId: string | null;
}

const TEMPLATE = `title,url,price,source,location,posted_at
iPhone 13 128GB complete with box,https://facebook.com/marketplace/item/123,26500,facebook,Quezon City,2026-08-01
RTX 3060 12GB smooth no issues,https://carousell.ph/p/456,9800,carousell,Makati,2026-08-03`;

export default function Import() {
  const { data: items } = useItems();
  const [rows, setRows] = useState<Row[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function handleFile(file: File) {
    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      complete: (result) => {
        const parsed: Row[] = result.data.map((r) => {
          const title = (r.title ?? r.name ?? "").trim();
          const match = items ? matchItem(title, items) : null;
          return {
            title,
            url: (r.url ?? r.link ?? "").trim(),
            price: parsePrice(r.price ?? r.amount),
            source: ((r.source ?? "manual").trim().toLowerCase() as ListingSource) || "manual",
            location: (r.location ?? "").trim() || null,
            itemLabel: match ? `${match.brand} ${match.model}` : null,
            itemId: match?.id ?? null,
          };
        }).filter((r) => r.title && r.url);
        setRows(parsed);
        setStatus(`${parsed.length} rows parsed, ${parsed.filter((r) => r.itemId).length} matched to an item.`);
      },
    });
  }

  async function commit() {
    setBusy(true);
    setStatus(null);
    try {
      const payload = await Promise.all(
        rows.filter((r) => r.itemId).map(async (r) => ({
          uid: await listingUid(r.source, "", r.url),
          source: "manual" as const,   // RLS only lets the browser write manual rows
          native_id: null,
          item_id: r.itemId,
          title: r.title,
          url: r.url,
          price: r.price,
          location: r.location,
          raw: { imported_from: r.source },
        })),
      );
      if (payload.length === 0) {
        setStatus("Nothing to import — no rows matched an item.");
        return;
      }
      const { error } = await supabase.from("listings").upsert(payload, { onConflict: "uid" });
      if (error) throw error;
      setStatus(`Imported ${payload.length} listings.`);
      setRows([]);
      if (fileRef.current) fileRef.current.value = "";
    } catch (e) {
      setStatus(`Failed: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Import listings"
        description="Two ways in: drop a CSV by hand, or point your Carousell / Facebook scraper at the ingest endpoint."
      />

      <Tabs defaultValue="csv">
        <TabsList>
          <TabsTrigger value="csv">CSV upload</TabsTrigger>
          <TabsTrigger value="api">Ingest endpoint</TabsTrigger>
        </TabsList>

        <TabsContent value="csv">
          <Card>
            <CardHeader>
              <CardTitle>Upload a CSV</CardTitle>
              <CardDescription>
                Columns: <code className="text-foreground">title, url, price, source, location, posted_at</code>.
                Titles are matched to items using each item's own rules — anything that doesn't match is skipped.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap gap-3">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                />
                <Button onClick={() => fileRef.current?.click()} className="gap-2">
                  <FileUp className="h-4 w-4" /> Choose CSV
                </Button>
                <Button
                  variant="outline"
                  className="gap-2"
                  onClick={() => {
                    const blob = new Blob([TEMPLATE], { type: "text/csv" });
                    const a = document.createElement("a");
                    a.href = URL.createObjectURL(blob);
                    a.download = "resale-listings-template.csv";
                    a.click();
                    URL.revokeObjectURL(a.href);
                  }}
                >
                  Download template
                </Button>
                {rows.length > 0 && (
                  <Button onClick={commit} disabled={busy} className="gap-2">
                    {busy ? "Importing…" : <><Upload className="h-4 w-4" /> Import {rows.filter((r) => r.itemId).length}</>}
                  </Button>
                )}
              </div>

              {status && (
                <p className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Check className="h-4 w-4 text-lime" /> {status}
                </p>
              )}

              {rows.length > 0 && (
                <div className="rounded-xl border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead>Title</TableHead>
                        <TableHead className="text-right">Price</TableHead>
                        <TableHead>Source</TableHead>
                        <TableHead>Matched item</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.slice(0, 25).map((r, i) => (
                        <TableRow key={i}>
                          <TableCell className="max-w-[320px] truncate text-sm">{r.title}</TableCell>
                          <TableCell className="text-right tabular-nums">{php(r.price, "PM")}</TableCell>
                          <TableCell className="capitalize text-muted-foreground">{r.source}</TableCell>
                          <TableCell className={r.itemLabel ? "text-lime" : "text-muted-foreground"}>
                            {r.itemLabel ?? "no match — skipped"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {rows.length > 25 && (
                    <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
                      Showing 25 of {rows.length}.
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="api">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Terminal className="h-4 w-4" /> POST /functions/v1/ingest-listings</CardTitle>
              <CardDescription>
                Run your Carousell / Facebook scraper wherever you like, then POST the results here.
                The function matches each listing to an item, parses the price and upserts by stable id.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <pre className="overflow-x-auto rounded-xl bg-secondary/60 p-4 text-xs leading-relaxed scrollbar-thin">
{`curl -X POST "$SUPABASE_URL/functions/v1/ingest-listings" \\
  -H "content-type: application/json" \\
  -H "x-ingest-key: $RESALE_INGEST_KEY" \\
  -d '{
    "source": "carousell",
    "listings": [
      {
        "native_id": "1234567",
        "title": "iPhone 13 128GB complete with box",
        "url": "https://www.carousell.ph/p/1234567",
        "price": "₱26,500",
        "location": "Quezon City",
        "condition": "used",
        "posted_at": "2026-08-01T09:12:00Z",
        "image_url": "https://…"
      }
    ]
  }'`}
              </pre>
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.06] p-4 text-sm text-muted-foreground">
                <p className="font-medium text-foreground">One thing worth knowing up front</p>
                <p className="mt-1.5 leading-relaxed">
                  Facebook Marketplace and Carousell both block automated scraping in their terms, and
                  both actively fight it. The endpoint above takes listings from whatever collector you
                  choose — a paid listings API, an Apify actor, or your own browser session — rather than
                  scraping from inside Supabase, where an edge function would be blocked within minutes.
                  Check each platform's terms before you point anything at them.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
