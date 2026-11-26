import type { CSSProperties } from 'react';
import type { AccentKey } from '../../types/dashboard';
import { ACCENT_STYLES } from '../../utils/accentStyles';

interface ProgressBarProps {
  value: number;
  label: string;
  accent?: AccentKey;
  showValue?: boolean;
}

export function ProgressBar({
  value,
  label,
  accent = 'violet',
  showValue = true,
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, value));
  const style = {
    '--progress-fill': ACCENT_STYLES[accent].cssVar,
  } as CSSProperties;

  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <progress
          className="gaptera-progress"
          style={style}
          value={clamped}
          max={100}
          aria-label={label}
        />
      </div>
      {showValue && (
        <span className="w-10 shrink-0 text-right text-xs font-semibold tabular-nums text-text-primary">
          {clamped}%
        </span>
      )}
    </div>
  );
}
