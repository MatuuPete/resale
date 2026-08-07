import { createContext, useContext, useMemo, useState, useEffect, type ReactNode } from "react";
import { computeMargin } from "@/lib/pricing";
import type { ScoredListing, TruthRow } from "@/types/database";

export interface BudgetState {
  /** Most you're willing to hand a seller for one unit. */
  maxSpend: number | null;
  /** Below this a flip isn't worth the trip, however good the margin looks. */
  minSpend: number | null;
  /** Minimum net pesos after fees and logistics. */
  minProfit: number | null;
  /** Assumed selling costs, used when projecting profit. */
  feesPct: number;
  logisticsCost: number;
  enabled: boolean;
}

export const DEFAULT_BUDGET: BudgetState = {
  maxSpend: null,
  minSpend: null,
  minProfit: null,
  feesPct: 0.05,
  logisticsCost: 300,
  enabled: false,
};

interface BudgetValue extends BudgetState {
  set: (patch: Partial<BudgetState>) => void;
  reset: () => void;
  /** True when at least one constraint is actually doing something. */
  active: boolean;
}

const STORAGE_KEY = "resale.budget.v1";
const BudgetContext = createContext<BudgetValue | undefined>(undefined);

export function BudgetProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<BudgetState>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...DEFAULT_BUDGET, ...JSON.parse(raw) } : DEFAULT_BUDGET;
    } catch {
      return DEFAULT_BUDGET;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Private browsing or a full quota. Filtering still works this session.
    }
  }, [state]);

  const value = useMemo<BudgetValue>(() => ({
    ...state,
    set: (patch) => setState((s) => ({ ...s, ...patch })),
    reset: () => setState(DEFAULT_BUDGET),
    active:
      state.enabled &&
      (state.maxSpend !== null || state.minSpend !== null || state.minProfit !== null),
  }), [state]);

  return <BudgetContext.Provider value={value}>{children}</BudgetContext.Provider>;
}

export function useBudget(): BudgetValue {
  const ctx = useContext(BudgetContext);
  if (!ctx) throw new Error("useBudget must be used inside <BudgetProvider>");
  return ctx;
}

// ---------------------------------------------------------------- filtering

/**
 * What you'd realistically pay for this item: the 25th percentile of the
 * resale market. Buying at the median is not a flip, it's shopping.
 */
export function entryPrice(row: TruthRow): number | null {
  return row.resale_p25 ?? row.resale_median ?? null;
}

/** Net pesos if you bought at the entry price and sold at the median. */
export function projectedNet(row: TruthRow, budget: BudgetState): number | null {
  const buy = entryPrice(row);
  if (buy === null || row.resale_median === null) return null;
  return computeMargin({
    buyPrice: buy,
    sellPrice: row.resale_median,
    feesPct: budget.feesPct,
    logisticsCost: budget.logisticsCost,
  }).net;
}

export function rowPassesBudget(row: TruthRow, b: BudgetState): boolean {
  if (!b.enabled) return true;

  const entry = entryPrice(row);
  // An item with no market yet can't be judged. Keep it visible rather than
  // silently hiding things you might still want to price up.
  if (entry === null) return b.maxSpend === null && b.minSpend === null && b.minProfit === null;

  if (b.maxSpend !== null && entry > b.maxSpend) return false;
  if (b.minSpend !== null && entry < b.minSpend) return false;

  if (b.minProfit !== null) {
    const net = projectedNet(row, b);
    if (net === null || net < b.minProfit) return false;
  }
  return true;
}

export function listingPassesBudget(l: ScoredListing, b: BudgetState): boolean {
  if (!b.enabled) return true;

  // "PM for price" listings survive the filter — you can't rule out what you
  // can't see, and hiding them would quietly shrink your deal flow.
  if (l.price === null) return true;

  if (b.maxSpend !== null && l.price > b.maxSpend) return false;
  if (b.minSpend !== null && l.price < b.minSpend) return false;

  if (b.minProfit !== null) {
    if (l.resale_median === null) return false;
    const net = computeMargin({
      buyPrice: l.price,
      sellPrice: l.resale_median,
      feesPct: b.feesPct,
      logisticsCost: b.logisticsCost,
    }).net;
    if (net < b.minProfit) return false;
  }
  return true;
}
