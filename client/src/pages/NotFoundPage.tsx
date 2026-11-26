import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router';
import { Card } from '../components/ui/Card';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page Not Found');

  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <Card
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="bg-dot-pattern relative w-full max-w-md overflow-hidden border-coral-border bg-surface-coral p-8 text-center"
      >
        <div
          className="mx-auto mb-5 flex h-24 w-48 items-center justify-center rounded-2xl border border-border-subtle bg-surface p-2 shadow-xs"
          aria-hidden="true"
        >
          <svg viewBox="0 0 180 84" className="h-full w-full" fill="none">
            <path
              d="M32 54 L 74 30"
              stroke="var(--palette-mint)"
              strokeWidth="2.2"
            />
            <path
              d="M74 30 L 106 44"
              stroke="var(--palette-coral)"
              strokeWidth="2.2"
              strokeDasharray="4 4"
            />
            <path
              d="M126 52 L 150 28"
              stroke="var(--palette-amber)"
              strokeWidth="2.2"
              strokeDasharray="4 4"
            />
            <circle
              cx="32"
              cy="54"
              r="11"
              fill="var(--palette-mint-soft)"
              stroke="var(--palette-mint)"
              strokeWidth="2"
            />
            <circle
              cx="74"
              cy="30"
              r="12"
              fill="var(--palette-violet-soft)"
              stroke="var(--palette-violet)"
              strokeWidth="2"
            />
            <circle
              cx="126"
              cy="52"
              r="10"
              fill="var(--palette-coral-soft)"
              stroke="var(--palette-coral)"
              strokeWidth="2"
            />
            <circle
              cx="150"
              cy="28"
              r="9"
              fill="var(--palette-amber-soft)"
              stroke="var(--palette-amber)"
              strokeWidth="2"
            />
          </svg>
        </div>

        <p className="text-xs font-bold tracking-widest text-coral-ink uppercase">
          404 · Unmapped Landmark
        </p>
        <h1 className="font-display mt-2 text-2xl font-bold tracking-tight text-text-primary">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-text-secondary">
          This pathway isn&apos;t connected to your workspace yet. Head back to
          the dashboard to keep exploring.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex min-h-10 items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-violet px-5 py-2 text-sm font-medium text-white shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-violet-hover"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>
      </Card>
    </div>
  );
}
