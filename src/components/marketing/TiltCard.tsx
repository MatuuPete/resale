import { cn } from "@/lib/utils";

/**
 * The tilted, overlapping gradient cards from the landing hero.
 * Deliberately rotated and stacked so they read as a deck of comparisons.
 */
export function TiltCard({
  title,
  body,
  gradient,
  rotate,
  className,
  cta = "Explore",
}: {
  title: string;
  body: string;
  gradient: string;
  rotate: string;
  className?: string;
  cta?: string;
}) {
  return (
    <div
      className={cn(
        "w-[230px] shrink-0 rounded-[26px] p-5 text-zinc-900 shadow-2xl transition-transform duration-500 hover:-translate-y-3 hover:rotate-0",
        gradient,
        rotate,
        className,
      )}
    >
      <div className="mb-4 flex h-8 w-8 items-center justify-center rounded-full bg-white/50">
        <span className="h-3 w-3 rounded-[3px] border-2 border-zinc-900/70" />
      </div>
      <h3 className="font-display text-[19px] font-bold leading-tight">{title}</h3>
      <p className="mt-2 text-[12px] leading-snug text-zinc-900/75">{body}</p>
      <span className="mt-4 inline-flex items-center rounded-full bg-white/60 px-3 py-1 text-[11px] font-semibold">
        {cta}
      </span>
    </div>
  );
}
