import type { AccentKey } from '../types/dashboard';

export interface AccentStyleSet {
  softBg: string;
  surfaceBg: string;
  border: string;
  inkText: string;
  solidBg: string;
  cssVar: string;
}

export const ACCENT_STYLES: Record<AccentKey, AccentStyleSet> = {
  violet: {
    softBg: 'bg-violet-soft',
    surfaceBg: 'bg-surface-violet',
    border: 'border-violet-border',
    inkText: 'text-violet-ink',
    solidBg: 'bg-violet',
    cssVar: 'var(--palette-violet)',
  },
  coral: {
    softBg: 'bg-coral-soft',
    surfaceBg: 'bg-surface-coral',
    border: 'border-coral-border',
    inkText: 'text-coral-ink',
    solidBg: 'bg-coral',
    cssVar: 'var(--palette-coral)',
  },
  amber: {
    softBg: 'bg-amber-soft',
    surfaceBg: 'bg-surface-amber',
    border: 'border-amber-border',
    inkText: 'text-amber-ink',
    solidBg: 'bg-amber',
    cssVar: 'var(--palette-amber)',
  },
  mint: {
    softBg: 'bg-mint-soft',
    surfaceBg: 'bg-surface-mint',
    border: 'border-mint-border',
    inkText: 'text-mint-ink',
    solidBg: 'bg-mint',
    cssVar: 'var(--palette-mint)',
  },
  blue: {
    softBg: 'bg-blue-soft',
    surfaceBg: 'bg-surface-blue',
    border: 'border-blue-border',
    inkText: 'text-blue-ink',
    solidBg: 'bg-blue',
    cssVar: 'var(--palette-blue)',
  },
};
