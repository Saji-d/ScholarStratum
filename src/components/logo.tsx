/** Strata mark: four sediment bands, the lowest offset like an exposed layer. */
export function StrataMark({ className = "size-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect x="3" y="4" width="18" height="3" rx="1.5" fill="var(--stratum-3)" />
      <rect x="3" y="8.5" width="14" height="3" rx="1.5" fill="var(--stratum-4)" />
      <rect x="6" y="13" width="15" height="3" rx="1.5" fill="var(--ochre)" />
      <rect x="3" y="17.5" width="18" height="3" rx="1.5" fill="var(--ink)" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2">
      <StrataMark />
      <span className="hidden font-serif text-[1.2rem] leading-none font-medium tracking-[-0.01em] min-[440px]:inline">
        Scholar<span className="text-ochre">Stratum</span>
      </span>
    </span>
  );
}
