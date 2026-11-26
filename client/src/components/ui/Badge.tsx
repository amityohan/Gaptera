import type { ReactNode } from 'react';
import type { AccentKey } from '../../types/dashboard';
import { ACCENT_STYLES } from '../../utils/accentStyles';

type BadgeTone = AccentKey | 'neutral';

interface BadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export function Badge({
  tone = 'neutral',
  children,
  className = '',
}: BadgeProps) {
  const toneClasses =
    tone === 'neutral'
      ? 'border-border-subtle bg-surface-elevated text-text-secondary'
      : `${ACCENT_STYLES[tone].border} ${ACCENT_STYLES[tone].softBg} ${ACCENT_STYLES[tone].inkText}`;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${toneClasses} ${className}`}
    >
      {children}
    </span>
  );
}
