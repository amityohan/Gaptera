import { AlertCircle, RefreshCw } from 'lucide-react';
import { GapteraLogo } from '../../assets/GapteraLogo';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface SessionErrorViewProps {
  message: string;
  onRetry: () => void;
}

export function SessionErrorView({ message, onRetry }: SessionErrorViewProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-8 text-text-primary">
      <div className="mb-6">
        <GapteraLogo />
      </div>

      <Card
        role="alert"
        style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
        className="w-full max-w-md border-coral-border bg-surface-coral p-6 text-center sm:p-8"
      >
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-coral-border bg-surface text-coral-ink shadow-xs">
          <AlertCircle className="h-6 w-6" aria-hidden="true" />
        </div>

        <h1 className="font-display mt-4 text-xl font-bold tracking-tight text-text-primary">
          Unable to verify your session
        </h1>
        <p className="mt-2 text-sm text-text-secondary">{message}</p>

        <Button
          variant="primary"
          onClick={onRetry}
          className="mt-6 w-full sm:w-auto"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Retry</span>
        </Button>
      </Card>
    </main>
  );
}
