import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-[19px] font-bold tracking-[0.16em] text-foreground", className)}>
      RE<span className="text-lime">SALE</span>
    </span>
  );
}
