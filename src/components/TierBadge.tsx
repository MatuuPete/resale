import { TIER_META } from "@/lib/pricing";
import type { DealTier } from "@/types/database";
import { cn } from "@/lib/utils";

export function TierBadge({ tier, className }: { tier: DealTier; className?: string }) {
  const meta = TIER_META[tier];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
        meta.className,
        className,
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}
