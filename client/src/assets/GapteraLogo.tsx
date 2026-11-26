interface GapteraLogoProps {
  compact?: boolean;
}

export function GapteraLogo({ compact = false }: GapteraLogoProps) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-violet-border bg-surface shadow-xs">
        <svg
          aria-hidden="true"
          viewBox="0 0 28 28"
          className="h-6 w-6"
          fill="none"
        >
          {/* Top-left Violet facet */}
          <path
            d="M14 3.5 5 8.6V17.4L14 13.5V3.5Z"
            fill="var(--palette-violet)"
            fillOpacity="0.92"
          />
          {/* Top-right Blue facet */}
          <path
            d="M14 3.5 23 8.6V17.4L14 13.5V3.5Z"
            fill="var(--palette-blue)"
            fillOpacity="0.88"
          />
          {/* Bottom Mint facet */}
          <path
            d="M5 17.4 14 24.5 23 17.4 14 13.5 5 17.4Z"
            fill="var(--palette-mint)"
            fillOpacity="0.92"
          />
          {/* Center Amber spark */}
          <circle cx="14" cy="13.5" r="2.4" fill="var(--palette-amber)" />
          {/* Corner Coral accent */}
          <circle cx="21.5" cy="7.5" r="2" fill="var(--palette-coral)" />
        </svg>
      </div>
      {!compact && (
        <div className="min-w-0">
          <span className="font-display block truncate text-base font-bold tracking-tight text-text-primary">
            Gaptera
          </span>
          <span className="block truncate text-[11px] font-medium text-text-muted">
            Active Learning Studio
          </span>
        </div>
      )}
    </div>
  );
}
