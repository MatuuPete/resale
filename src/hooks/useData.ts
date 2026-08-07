import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import type {
  Candidate, CandidateWithItem, Category, Item, LatestSrp,
  Retailer, RetailerProduct, ScoredListing, TruthRow,
} from "@/types/database";

// ---------------------------------------------------------------- reference

export function useCategories() {
  return useQuery({
    queryKey: ["categories"],
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase.from("categories").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 10 * 60_000,
  });
}

export function useRetailers() {
  return useQuery({
    queryKey: ["retailers"],
    queryFn: async (): Promise<Retailer[]> => {
      const { data, error } = await supabase
        .from("retailers")
        .select("*")
        .order("weight", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 10 * 60_000,
  });
}

export function useItems() {
  return useQuery({
    queryKey: ["items"],
    queryFn: async (): Promise<Item[]> => {
      const { data, error } = await supabase
        .from("items")
        .select("*")
        .eq("is_active", true)
        .order("brand")
        .order("model");
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---------------------------------------------------------------- truth table

export function useTruthTable() {
  return useQuery({
    queryKey: ["truth-table"],
    queryFn: async (): Promise<TruthRow[]> => {
      const { data, error } = await supabase
        .from("v_truth_table")
        .select("*")
        .order("brand")
        .order("model");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useTruthRow(slug: string | undefined) {
  return useQuery({
    queryKey: ["truth-row", slug],
    enabled: Boolean(slug),
    queryFn: async (): Promise<TruthRow | null> => {
      const { data, error } = await supabase
        .from("v_truth_table")
        .select("*")
        .eq("slug", slug!)
        .maybeSingle();
      if (error) throw error;
      return (data as TruthRow) ?? null;
    },
  });
}

/**
 * item_id -> a clickable brand-new product page, so every SRP in the table can
 * be traced back to the storefront it came from. Prefers the mapped retailer
 * product URL, falls back to whatever source_url a manual capture carried.
 */
export function useSrpLinks() {
  return useQuery({
    queryKey: ["srp-links"],
    queryFn: async (): Promise<Record<string, string>> => {
      const [mapped, captured] = await Promise.all([
        supabase.from("retailer_products").select("item_id, product_url").eq("is_active", true),
        supabase.from("v_latest_srp").select("item_id, source_url").not("source_url", "is", null),
      ]);

      const out: Record<string, string> = {};
      for (const r of captured.data ?? []) {
        if (r.source_url) out[r.item_id] = r.source_url;
      }
      // Mapped product pages win — they are the ones we actively keep fresh.
      for (const r of mapped.data ?? []) {
        out[r.item_id] = r.product_url;
      }
      return out;
    },
    staleTime: 5 * 60_000,
  });
}

export function useRetailerProducts(itemId: string | undefined) {
  return useQuery({
    queryKey: ["retailer-products", itemId],
    enabled: Boolean(itemId),
    queryFn: async (): Promise<RetailerProduct[]> => {
      const { data, error } = await supabase
        .from("retailer_products").select("*").eq("item_id", itemId!);
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useItemSrp(itemId: string | undefined) {
  return useQuery({
    queryKey: ["item-srp", itemId],
    enabled: Boolean(itemId),
    queryFn: async (): Promise<LatestSrp[]> => {
      const { data, error } = await supabase
        .from("v_latest_srp")
        .select("*")
        .eq("item_id", itemId!)
        .order("price");
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---------------------------------------------------------------- listings

export function useScoredListings(opts: { itemId?: string; limit?: number } = {}) {
  const { itemId, limit = 200 } = opts;
  return useQuery({
    queryKey: ["scored-listings", itemId ?? "all", limit],
    queryFn: async (): Promise<ScoredListing[]> => {
      let q = supabase
        .from("v_scored_listings")
        .select("*")
        .eq("is_sold", false)
        .order("posted_at", { ascending: false, nullsFirst: false })
        .limit(limit);
      if (itemId) q = q.eq("item_id", itemId);
      const { data, error } = await q;
      if (error) throw error;
      return data ?? [];
    },
  });
}

// ---------------------------------------------------------------- candidates

export function useCandidates() {
  return useQuery({
    queryKey: ["candidates"],
    queryFn: async (): Promise<CandidateWithItem[]> => {
      const { data, error } = await supabase
        .from("candidates")
        .select("*, item:items(id, slug, brand, model, variant, image_url)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as CandidateWithItem[];
    },
  });
}

export function useSaveCandidate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: Partial<Candidate> & { item_id: string; ask_price: number }) => {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("You need to be signed in to save a candidate.");
      const payload = { ...input, user_id: auth.user.id };
      const { data, error } = input.id
        ? await supabase.from("candidates").update(payload).eq("id", input.id).select().single()
        : await supabase.from("candidates").insert(payload).select().single();
      if (error) throw error;
      return data as Candidate;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["candidates"] }),
  });
}

export function useDeleteCandidate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("candidates").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["candidates"] }),
  });
}

// ---------------------------------------------------------------- srp writes

export function useSaveSrp() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      item_id: string;
      retailer_id: string;
      price: number;
      in_stock: boolean;
      source_url?: string | null;
      note?: string | null;
    }) => {
      const { data: auth } = await supabase.auth.getUser();
      const { data, error } = await supabase
        .from("srp_prices")
        .upsert(
          {
            ...input,
            captured_at: new Date().toISOString().slice(0, 10),
            created_by: auth.user?.id ?? null,
          },
          { onConflict: "item_id,retailer_id,captured_at" },
        )
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["truth-table"] });
      qc.invalidateQueries({ queryKey: ["item-srp"] });
      qc.invalidateQueries({ queryKey: ["truth-row"] });
    },
  });
}
