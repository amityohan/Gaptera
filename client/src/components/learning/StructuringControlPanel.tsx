import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../services/api';
import {
  getMaterialStructuringStatus,
  startMaterialStructuring,
} from '../../services/learning.service';
import type {
  MaterialStructuringStatusResponse,
  PublicMaterialStructuringJob,
  StructuringJobStage,
} from '../../types/learning';
import type { PublicMaterial } from '../../types/material';
import { formatMaterialDate } from '../../utils/materialFormatters';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface StructuringControlPanelProps {
  material: PublicMaterial;
  onStructuringComplete: () => void;
  onOpenExplorer?: () => void;
  onOpenLearning?: () => void;
}

const POLL_INTERVAL_MS = 2500;

function formatStageLabel(stage: StructuringJobStage): string {
  switch (stage) {
    case 'queued':
      return 'Queued for processing';
    case 'chunking':
      return 'Preparing content';
    case 'text_analysis':
      return 'Analyzing text';
    case 'visual_selection':
      return 'Identifying visual material';
    case 'visual_analysis':
      return 'Analyzing diagrams';
    case 'reconciling':
    case 'validating':
      return 'Organizing concepts';
    case 'persisting':
      return 'Finalizing learning content';
    case 'completed':
      return 'Completed';
    case 'failed':
      return 'Failed';
  }
}

function getStageProgressDetail(job: PublicMaterialStructuringJob): string | null {
  if (job.stage === 'text_analysis' && job.totalChunks > 0) {
    return `${job.completedChunks} of ${job.totalChunks} text chunks analyzed`;
  }
  if (job.stage === 'visual_analysis' && job.visualCandidatesTotal > 0) {
    return `${job.visualsAnalyzed} of ${job.visualCandidatesTotal} visuals analyzed`;
  }
  if (job.stage === 'chunking' && job.totalPages > 0) {
    return `Preparing ${job.totalPages} extracted pages`;
  }
  return null;
}

export function StructuringControlPanel({
  material,
  onStructuringComplete,
  onOpenExplorer,
  onOpenLearning,
}: StructuringControlPanelProps) {
  const [statusData, setStatusData] =
    useState<MaterialStructuringStatusResponse | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmOverwrite, setConfirmOverwrite] = useState<{
    editedCount: number;
  } | null>(null);

  const isMountedRef = useRef(true);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasActiveRef = useRef(false);

  const clearPollTimer = useCallback(() => {
    if (pollTimerRef.current !== null) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      clearPollTimer();
    };
  }, [clearPollTimer]);

  const effectiveStatus =
    statusData?.structuringStatus ?? material.structuringStatus ?? 'idle';
  const activeVersion =
    statusData?.activeStructuringVersion ??
    material.activeStructuringVersion ??
    0;
  const activeJob = statusData?.activeJob ?? null;
  const latestJob = statusData?.latestJob ?? null;

  const isJobRunning =
    effectiveStatus === 'structuring' ||
    activeJob?.status === 'queued' ||
    activeJob?.status === 'running';

  const fetchStatus = useCallback(async () => {
    if (material.status !== 'ready' || material.hasExtractableText === false) {
      return;
    }

    try {
      const next = await getMaterialStructuringStatus(material.id);
      if (!isMountedRef.current) {
        return;
      }
      setStatusData(next);

      const runningNow =
        next.structuringStatus === 'structuring' ||
        next.activeJob?.status === 'queued' ||
        next.activeJob?.status === 'running';

      if (runningNow) {
        wasActiveRef.current = true;
        clearPollTimer();
        pollTimerRef.current = setTimeout(() => {
          void fetchStatus();
        }, POLL_INTERVAL_MS);
      } else {
        clearPollTimer();
        if (wasActiveRef.current) {
          wasActiveRef.current = false;
          onStructuringComplete();
        }
      }
    } catch {
      // Stop polling silently on transient status fetch failure; user can refresh manually.
      clearPollTimer();
    }
  }, [
    clearPollTimer,
    material.hasExtractableText,
    material.id,
    material.status,
    onStructuringComplete,
  ]);

  // Hydrate structuring status on mount / material change so polling survives refresh
  useEffect(() => {
    clearPollTimer();
    setActionError(null);
    setConfirmOverwrite(null);
    if (
      material.status === 'ready' &&
      material.hasExtractableText !== false &&
      material.structuringStatus !== undefined
    ) {
      wasActiveRef.current = material.structuringStatus === 'structuring';
      void fetchStatus();
    }
  }, [
    clearPollTimer,
    fetchStatus,
    material.hasExtractableText,
    material.id,
    material.status,
    material.structuringStatus,
  ]);

  if (material.status !== 'ready' || material.hasExtractableText === false) {
    return null;
  }

  const handleTriggerStructuring = async (options: {
    regenerate: boolean;
    confirmOverwriteUserEdits?: boolean;
  }) => {
    if (isStarting || isJobRunning) {
      return;
    }

    setIsStarting(true);
    setActionError(null);
    setConfirmOverwrite(null);

    try {
      await startMaterialStructuring(material.id, {
        profile: 'economy',
        regenerate: options.regenerate,
        confirmOverwriteUserEdits: options.confirmOverwriteUserEdits,
      });
      if (!isMountedRef.current) {
        return;
      }
      wasActiveRef.current = true;
      await fetchStatus();
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      if (
        error instanceof ApiError &&
        error.status === 409 &&
        error.requiresConfirmation
      ) {
        setConfirmOverwrite({
          editedCount: error.editedCount ?? 1,
        });
        return;
      }
      setActionError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to start AI content structuring right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsStarting(false);
      }
    }
  };

  const incompleteWarning =
    latestJob &&
    latestJob.status === 'completed' &&
    (latestJob.incompleteCoverage || latestJob.visualCoverageIncomplete);

  return (
    <Card className="overflow-hidden border-violet-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-border bg-surface-violet px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-violet-border bg-surface text-violet-ink">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-text-primary">
                AI Content Structuring
              </h2>
              {isJobRunning ? (
                <Badge tone="blue">Processing</Badge>
              ) : effectiveStatus === 'ready' && activeVersion > 0 ? (
                <Badge tone="mint">Ready · v{activeVersion}</Badge>
              ) : effectiveStatus === 'failed' ? (
                <Badge tone="coral">Failed</Badge>
              ) : (
                <Badge tone="neutral">Not structured</Badge>
              )}
            </div>
            <p className="text-xs text-text-secondary">
              Organize extracted pages and diagrams into topics, concepts, and
              relationships for active recall.
            </p>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        {/* Active Job Progress */}
        {isJobRunning ? (
          <div
            role="status"
            aria-live="polite"
            className="rounded-[var(--radius-md)] border border-blue-border bg-surface-blue p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Loader2
                  className="h-5 w-5 shrink-0 animate-spin text-blue-ink"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-semibold text-text-primary">
                    {activeJob
                      ? formatStageLabel(activeJob.stage)
                      : 'Preparing content…'}
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    {(activeJob && getStageProgressDetail(activeJob)) ??
                      'Structuring runs in the background. You can safely refresh this page.'}
                  </p>
                </div>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void fetchStatus()}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Refresh</span>
              </Button>
            </div>
            {activeVersion > 0 ? (
              <p className="mt-3 text-xs text-text-muted">
                Generation v{activeVersion} remains accessible while the new
                generation is being built.
              </p>
            ) : null}
          </div>
        ) : (
          <>
            {/* Ready Summary + Quick Navigation */}
            {effectiveStatus === 'ready' && activeVersion > 0 ? (
              <div className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-mint-border bg-surface-mint/60 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-mint-ink"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-sm font-semibold text-text-primary">
                      Structured learning content ready (v{activeVersion})
                    </p>
                    <p className="mt-0.5 text-xs text-text-secondary">
                      {statusData?.topicCount ?? material.topicCount ?? 0}{' '}
                      topics ·{' '}
                      {statusData?.conceptCount ?? material.conceptCount ?? 0}{' '}
                      concepts
                      {statusData?.structuredAt ?? material.structuredAt
                        ? ` · Generated ${formatMaterialDate(
                            (statusData?.structuredAt ?? material.structuredAt)!,
                          )}`
                        : ''}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {onOpenExplorer ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={onOpenExplorer}
                    >
                      Explore Content
                    </Button>
                  ) : null}
                  {onOpenLearning ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={onOpenLearning}
                    >
                      Start Learning
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {/* Failed Job Banner */}
            {effectiveStatus === 'failed' || latestJob?.status === 'failed' ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-coral-border bg-surface-coral p-4 text-xs text-coral-ink"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold text-text-primary">
                    Last structuring attempt did not finish
                  </p>
                  <p className="mt-0.5">
                    {latestJob?.errorMessage ??
                      'Try running structuring again.'}
                  </p>
                </div>
              </div>
            ) : null}

            {/* Incomplete Coverage Warning */}
            {incompleteWarning ? (
              <div className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-amber-border bg-surface-amber p-3.5 text-xs text-amber-ink">
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <p className="font-semibold text-text-primary">
                    Partial coverage notice
                  </p>
                  <p className="mt-0.5 text-text-secondary">
                    {latestJob.coverageReason ??
                      (latestJob.visualCoverageIncomplete
                        ? `${latestJob.visualsSkippedBudget} visual(s) were skipped due to budget limits, while their source references remain preserved.`
                        : 'Some pages could not be covered within the processing limits.')}
                  </p>
                </div>
              </div>
            ) : null}

            {/* Confirmation prompt for regenerating over user edits */}
            {confirmOverwrite ? (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-amber-border bg-surface-amber p-4"
              >
                <p className="text-sm font-semibold text-text-primary">
                  Confirm overwriting {confirmOverwrite.editedCount} edited{' '}
                  {confirmOverwrite.editedCount === 1 ? 'item' : 'items'}
                </p>
                <p className="mt-1 text-xs text-text-secondary">
                  Regenerating will create a new version and replace your manual
                  edits once complete. Your existing learning sessions and
                  evaluations remain preserved.
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={isStarting}
                    onClick={() =>
                      void handleTriggerStructuring({
                        regenerate: true,
                        confirmOverwriteUserEdits: true,
                      })
                    }
                  >
                    Confirm & Regenerate
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setConfirmOverwrite(null)}
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ) : null}

            {actionError ? (
              <div
                role="alert"
                className="rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-xs text-coral-ink"
              >
                {actionError}
              </div>
            ) : null}

            {/* Primary Trigger Action */}
            <div className="flex flex-wrap items-center justify-end gap-2.5">
              {activeVersion > 0 ? (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isStarting}
                  onClick={() =>
                    void handleTriggerStructuring({ regenerate: true })
                  }
                >
                  {isStarting ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Starting…</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-4 w-4" aria-hidden="true" />
                      <span>Regenerate Content</span>
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  data-tour-id="material-structure-action-btn"
                  variant="primary"
                  size="md"
                  disabled={isStarting}
                  onClick={() =>
                    void handleTriggerStructuring({ regenerate: false })
                  }
                >
                  {isStarting ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Starting…</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {effectiveStatus === 'failed'
                          ? 'Retry Structuring'
                          : 'Structure with AI'}
                      </span>
                    </>
                  )}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </Card>
  );
}
