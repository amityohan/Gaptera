import {
  AlertCircle,
  Loader2,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { PublicMaterial } from '../../types/material';
import { getProcessingErrorMessage } from '../../utils/materialFormatters';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface ProcessingControlPanelProps {
  material: PublicMaterial;
  isProcessing: boolean;
  errorMessage: string | null;
  noticeMessage: string | null;
  onProcess: () => void;
  onRefreshStatus: () => void;
}

export function ProcessingControlPanel({
  material,
  isProcessing,
  errorMessage,
  noticeMessage,
  onProcess,
  onRefreshStatus,
}: ProcessingControlPanelProps) {
  if (material.status === 'ready') {
    return null;
  }

  if (isProcessing || material.status === 'processing') {
    const activeRequest = isProcessing;
    return (
      <Card
        aria-live="polite"
        className="border-amber-border bg-surface-amber p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-border bg-surface text-amber-ink">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-text-primary">
                {activeRequest
                  ? 'Extracting text from PDF…'
                  : 'Text extraction is in progress'}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-text-secondary">
                {noticeMessage ??
                  (activeRequest
                    ? 'Reading pages and preserving page structure. Larger PDFs can take up to 30 seconds.'
                    : 'Another request is currently processing this PDF. Duplicate extraction requests are disabled.')}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {!activeRequest ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={onRefreshStatus}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh Status</span>
              </Button>
            ) : (
              <Button variant="primary" disabled>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Extracting…</span>
              </Button>
            )}
          </div>
        </div>
      </Card>
    );
  }

  if (material.status === 'failed') {
    const displayError = getProcessingErrorMessage(
      material.processingErrorCode,
      errorMessage ?? undefined,
    );

    return (
      <Card className="border-coral-border bg-surface-coral p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-coral-border bg-surface text-coral-ink">
              <AlertCircle className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-text-primary">
                Text extraction failed
              </h2>
              <p role="alert" className="mt-1 text-sm leading-relaxed text-coral-ink">
                {displayError}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <Button
              variant="primary"
              disabled={isProcessing}
              onClick={onProcess}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Retry Extraction</span>
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="border-violet-border bg-surface-violet p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-violet-border bg-surface text-violet-ink">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-text-primary">
              Ready for text extraction
            </h2>
            <p className="mt-1 text-sm leading-relaxed text-text-secondary">
              Extract text page by page from this PDF so you can read through
              every section inside Gaptera.
            </p>
            {errorMessage ? (
              <p
                role="alert"
                className="mt-2 text-sm font-medium text-coral-ink"
              >
                {errorMessage}
              </p>
            ) : null}
          </div>
        </div>

        <div className="shrink-0">
          <Button
            data-tour-id="material-extract-btn"
            variant="primary"
            disabled={isProcessing}
            onClick={onProcess}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>Extract Text</span>
          </Button>
        </div>
      </div>
    </Card>
  );
}
