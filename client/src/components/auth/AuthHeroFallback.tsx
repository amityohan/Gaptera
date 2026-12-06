interface AuthHeroFallbackProps {
  loading?: boolean;
  compact?: boolean;
}

/**
 * Static isometric study-room illustration used as:
 * - Suspense loading placeholder while the lazy 3D scene chunk loads
 * - WebGL unavailable / ErrorBoundary fallback
 * - Compact mobile branded visual accent
 */
export function AuthHeroFallback({
  loading = false,
  compact = false,
}: AuthHeroFallbackProps) {
  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center select-none ${
        compact ? 'py-2' : 'p-6'
      }`}
      aria-label={loading ? 'Loading 3D study room' : 'Gaptera study room illustration'}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 360 250"
        className={compact ? 'h-24 w-auto' : 'h-full max-h-[340px] w-full max-w-[420px]'}
        fill="none"
      >
        {/* Isometric floor diamond */}
        <path
          d="M180 218 L48 152 L180 86 L312 152 Z"
          fill="var(--theme-surface)"
          stroke="var(--theme-border-strong)"
          strokeWidth="2"
        />
        {/* Left cutaway wall */}
        <path
          d="M48 152 L48 64 L180 0 L180 86 Z"
          fill="var(--surface-violet)"
          stroke="var(--theme-border-strong)"
          strokeWidth="2"
        />
        {/* Back cutaway wall */}
        <path
          d="M180 86 L180 0 L312 64 L312 152 Z"
          fill="var(--theme-surface-elevated)"
          stroke="var(--theme-border-strong)"
          strokeWidth="2"
        />
        {/* Window on left wall */}
        <path
          d="M84 106 L84 62 L132 38 L132 82 Z"
          fill="var(--surface-blue)"
          stroke="var(--palette-blue)"
          strokeWidth="2"
        />
        {/* Wall clock on back wall */}
        <circle
          cx="256"
          cy="78"
          r="15"
          fill="var(--theme-surface)"
          stroke="var(--palette-blue)"
          strokeWidth="2.2"
        />
        <path
          d="M256 78 L256 69 M256 78 L263 81"
          stroke="var(--palette-violet)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Study desk */}
        <path
          d="M180 176 L116 144 L168 118 L232 150 Z"
          fill="var(--palette-amber-soft)"
          stroke="var(--palette-amber-ink)"
          strokeWidth="1.8"
        />
        {/* Open notebook on desk */}
        <path
          d="M174 152 L152 141 L168 133 L190 144 Z"
          fill="var(--theme-surface)"
          stroke="var(--palette-violet)"
          strokeWidth="1.8"
        />
        {/* Stacked books */}
        <path
          d="M204 158 L188 150 L202 143 L218 151 Z"
          fill="var(--palette-mint)"
        />
        <path
          d="M204 153 L190 146 L202 140 L216 147 Z"
          fill="var(--palette-coral)"
        />
        {/* Stylized student silhouette */}
        <circle cx="176" cy="108" r="11" fill="var(--palette-violet)" />
        <path
          d="M160 138 C160 124, 192 124, 192 138"
          fill="var(--palette-violet-soft)"
          stroke="var(--palette-violet)"
          strokeWidth="2"
        />
        {/* Globe on side table */}
        <circle
          cx="260"
          cy="126"
          r="13"
          fill="var(--palette-blue-soft)"
          stroke="var(--palette-blue)"
          strokeWidth="2"
        />
        <circle cx="258" cy="124" r="5" fill="var(--palette-mint)" />
        {/* Potted plant */}
        <circle cx="104" cy="160" r="11" fill="var(--palette-mint-soft)" stroke="var(--palette-mint)" strokeWidth="2" />
      </svg>

      {loading && !compact && (
        <p className="mt-2 text-xs font-medium text-text-muted">
          Preparing interactive study room…
        </p>
      )}
    </div>
  );
}
