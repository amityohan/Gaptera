import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  CheckCircle2,
  CircleDashed,
  Loader2,
  Play,
  RefreshCw,
  Target,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { ApiError } from '../../services/api';
import {
  createLearningSession,
  getMaterialLearningProgress,
} from '../../services/learning.service';
import type {
  ConceptGapStatus,
  MaterialLearningProgressResponse,
} from '../../types/learning';
import type { PublicMaterial } from '../../types/material';
import { formatMaterialDate } from '../../utils/materialFormatters';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ProgressBar } from '../ui/ProgressBar';

type ProgressFilter = 'all' | ConceptGapStatus | 'not_assessed';

interface LearningProgressPanelProps {
  material: PublicMaterial;
  onReviewConcept: (conceptId: string) => void;
  onOpenSourcePage: (pageNumber: number) => void;
}

const STATUS_BADGE: Record<
  ConceptGapStatus | 'not_assessed',
  { label: string; tone: 'mint' | 'amber' | 'coral' | 'blue' | 'neutral' }
> = {
  covered: { label: 'Covered', tone: 'mint' },
  partial: { label: 'Partial', tone: 'amber' },
  incorrect: { label: 'Incorrect', tone: 'coral' },
  missing: { label: 'Missing', tone: 'blue' },
  not_assessed: { label: 'Not assessed', tone: 'neutral' },
};

export function LearningProgressPanel({
  material,
  onReviewConcept,
  onOpenSourcePage,
}: LearningProgressPanelProps) {
  const navigate = useNavigate();

  const [data, setData] = useState<MaterialLearningProgressResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ProgressFilter>('all');
  const [startingConceptId, setStartingConceptId] = useState<string | null>(
    null,
  );
  const [startError, setStartError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadProgress = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setIsLoading(true);
    setLoadError(null);
    try {
      const response = await getMaterialLearningProgress(material.id);
      if (!isMountedRef.current || seq !== reqSeqRef.current) return;
      setData(response);
    } catch (error) {
      if (!isMountedRef.current || seq !== reqSeqRef.current) return;
      setLoadError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load learning progress.',
      );
    } finally {
      if (isMountedRef.current && seq === reqSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [material.id]);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  const handlePracticeConcept = async (topicId: string, conceptId: string) => {
    if (startingConceptId) return;
    setStartingConceptId(conceptId);
    setStartError(null);
    try {
      const { session } = await createLearningSession(material.id, {
        topicId,
        conceptId,
      });
      if (isMountedRef.current) {
        navigate(`/learn/session/${encodeURIComponent(session.id)}`);
      }
    } catch (error) {
      if (isMountedRef.current) {
        setStartError(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Unable to start a practice session for this concept.',
        );
      }
    } finally {
      if (isMountedRef.current) {
        setStartingConceptId(null);
      }
    }
  };

  const combinedRows = useMemo(() => {
    if (!data) return [];
    const assessedRows = data.conceptProgress.map((p) => ({
      conceptId: p.conceptId,
      conceptTitle: p.conceptTitle,
      topicId: p.topicId,
      topicTitle: p.topicTitle,
      status: p.latestStatus as ConceptGapStatus | 'not_assessed',
      previousStatus: p.previousStatus,
      trend: p.trend,
      attemptCount: p.attemptCount,
      lastAssessedAt: p.lastAssessedAt,
      latestSessionId: p.latestSessionId,
      sourcePages: p.sourcePages,
    }));
    const unassessedRows = data.unassessedConcepts.map((u) => ({
      conceptId: u.conceptId,
      conceptTitle: u.conceptTitle,
      topicId: u.topicId,
      topicTitle: u.topicTitle,
      status: 'not_assessed' as const,
      previousStatus: null,
      trend: null,
      attemptCount: 0,
      lastAssessedAt: null,
      latestSessionId: null,
      sourcePages: u.sourcePages,
    }));

    const all = [...assessedRows, ...unassessedRows];
    if (filter === 'all') return all;
    return all.filter((r) => r.status === filter);
  }, [data, filter]);

  if (isLoading) {
    return (
      <Card aria-busy="true" className="p-6">
        <p className="text-sm text-text-secondary">
          Loading learning progress and knowledge gaps…
        </p>
        <div className="mt-4 h-28 animate-pulse rounded-[var(--radius-md)] bg-surface-subtle" />
      </Card>
    );
  }

  if (loadError || !data) {
    return (
      <Card className="border-coral-border bg-surface-coral p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-coral-ink">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError ?? 'Unable to load learning progress.'}</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadProgress()}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      </Card>
    );
  }

  const { summary } = data;

  return (
    <div className="space-y-6">
      {/* Progress Visualization Summary */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-text-primary sm:text-lg">
                Learning Progress & Knowledge Gaps
              </h2>
              {data.activeGenerationVersion > 0 ? (
                <Badge tone="violet">
                  Current Generation v{data.activeGenerationVersion}
                </Badge>
              ) : null}
            </div>
            <p className="mt-1 text-xs text-text-secondary">
              Tracks assessment coverage and latest demonstrated understanding
              across your completed sessions (not a definitive mastery grade).
            </p>
          </div>
          <Badge tone="neutral">
            {summary.totalCompletedSessions} completed{' '}
            {summary.totalCompletedSessions === 1 ? 'session' : 'sessions'}
          </Badge>
        </div>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-sm font-bold text-text-primary">
                Assessment Coverage
              </span>
              <span className="text-xs font-semibold tabular-nums text-text-secondary">
                {summary.assessedCount} / {summary.totalConcepts} concepts
              </span>
            </div>
            <div className="mt-2">
              <ProgressBar
                value={summary.assessmentCoveragePercent}
                label="Assessment coverage percentage"
                accent="blue"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-text-muted">
              Percentage of current concepts evaluated at least once.
            </p>
          </div>

          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-4">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-display text-sm font-bold text-text-primary">
                Latest Demonstrated Understanding
              </span>
              <span className="text-xs font-semibold tabular-nums text-text-secondary">
                {summary.coveredCount} / {summary.totalConcepts} covered
              </span>
            </div>
            <div className="mt-2">
              <ProgressBar
                value={summary.coveredPercent}
                label="Latest covered percentage"
                accent="mint"
              />
            </div>
            <p className="mt-1.5 text-[11px] text-text-muted">
              {summary.improvedCount > 0
                ? `${summary.improvedCount} concept(s) improved since prior attempt · `
                : ''}
              {summary.needsAttentionCount} concept(s) still need attention.
            </p>
          </div>
        </div>

        {/* Five distinct status counts: Covered, Partial, Incorrect, Missing, Not assessed */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase text-mint-ink">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Covered</span>
            </p>
            <p className="font-display mt-1 text-xl font-extrabold tabular-nums text-text-primary">
              {summary.coveredCount}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-amber-border bg-surface-amber p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase text-amber-ink">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Partial</span>
            </p>
            <p className="font-display mt-1 text-xl font-extrabold tabular-nums text-text-primary">
              {summary.partialCount}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase text-coral-ink">
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Incorrect</span>
            </p>
            <p className="font-display mt-1 text-xl font-extrabold tabular-nums text-text-primary">
              {summary.incorrectCount}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-blue-border bg-surface-blue p-3">
            <p className="flex items-center gap-1 text-[11px] font-bold uppercase text-blue-ink">
              <CircleDashed className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Missing</span>
            </p>
            <p className="font-display mt-1 text-xl font-extrabold tabular-nums text-text-primary">
              {summary.missingCount}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated p-3">
            <p className="text-[11px] font-bold uppercase text-text-muted">
              Not assessed
            </p>
            <p className="font-display mt-1 text-xl font-extrabold tabular-nums text-text-primary">
              {summary.notAssessedCount}
            </p>
          </div>
        </div>

        <p className="mt-3 text-xs text-text-muted">
          <strong className="text-text-secondary">Missing</strong> means you
          completed a session covering this concept but did not address it.{' '}
          <strong className="text-text-secondary">Not assessed</strong> means
          you have not been evaluated on it yet.
          {summary.hasHistoricalSessions
            ? ' Completed sessions from earlier generations remain accessible in Learning Session History without being merged into current progress.'
            : ''}
        </p>

        {/* Recent Session Scores */}
        {data.recentSessions.length > 0 ? (
          <div className="mt-4 border-t border-border-subtle pt-4">
            <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Recent Session Scores</span>
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {data.recentSessions.map((s) => (
                <Link
                  key={s.sessionId}
                  to={`/learn/session/${encodeURIComponent(s.sessionId)}`}
                  className="inline-flex items-center gap-2 rounded-full border border-border-strong bg-surface px-3 py-1 text-xs transition-colors hover:border-violet-border hover:bg-surface-violet"
                >
                  <span className="font-semibold text-text-primary">
                    {s.title}
                  </span>
                  <span className="font-display font-extrabold tabular-nums text-violet-ink">
                    {s.overallScore}%
                  </span>
                  <span className="text-[10px] text-text-muted">
                    v{s.generationVersion}
                  </span>
                </Link>
              ))}
            </div>
          </div>
        ) : null}
      </Card>

      {startError ? (
        <div
          role="alert"
          className="rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-4 py-2.5 text-xs text-coral-ink"
        >
          {startError}
        </div>
      ) : null}

      {/* Weak Concept Recommendations */}
      {data.weakConcepts.length > 0 ? (
        <Card className="border-coral-border bg-surface p-5 sm:p-6">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-coral-ink" aria-hidden="true" />
            <h3 className="font-display text-base font-bold text-text-primary">
              Recommended Concepts to Practice Next
            </h3>
          </div>
          <p className="mt-1 text-xs text-text-secondary">
            Prioritized deterministically from your latest evaluations:
            Incorrect first, then Partial, then Missing.
          </p>

          <ul className="mt-4 divide-y divide-border-subtle">
            {data.weakConcepts.map((rec) => {
              const badge = STATUS_BADGE[rec.latestStatus];
              return (
                <li
                  key={rec.conceptId}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-text-primary">
                        {rec.conceptTitle}
                      </span>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      <span className="text-xs text-text-muted">
                        {rec.topicTitle}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-text-secondary">
                      {rec.priorityReason}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onReviewConcept(rec.conceptId)}
                    >
                      Review Concept
                    </Button>
                    {rec.sourcePages.length > 0 ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => onOpenSourcePage(rec.sourcePages[0])}
                      >
                        <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>p. {rec.sourcePages[0]}</span>
                      </Button>
                    ) : null}
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={startingConceptId !== null}
                      onClick={() =>
                        void handlePracticeConcept(rec.topicId, rec.conceptId)
                      }
                    >
                      {startingConceptId === rec.conceptId ? (
                        <Loader2
                          className="h-3.5 w-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Practice</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      {/* Filterable Concept-Level Progress Table/List */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-base font-bold text-text-primary">
            All Concepts ({summary.totalConcepts})
          </h3>
        </div>

        <div
          role="group"
          aria-label="Filter concept progress by status"
          className="mt-3 flex flex-wrap gap-2"
        >
          {(
            [
              { key: 'all', label: `All (${summary.totalConcepts})` },
              { key: 'incorrect', label: `Incorrect (${summary.incorrectCount})` },
              { key: 'partial', label: `Partial (${summary.partialCount})` },
              { key: 'missing', label: `Missing (${summary.missingCount})` },
              { key: 'covered', label: `Covered (${summary.coveredCount})` },
              {
                key: 'not_assessed',
                label: `Not assessed (${summary.notAssessedCount})`,
              },
            ] as const
          ).map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(tab.key)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-violet bg-violet text-white'
                    : 'border-border-strong bg-surface text-text-secondary hover:border-violet-border hover:text-text-primary'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {combinedRows.length === 0 ? (
          <div className="mt-4 rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-5 text-center text-xs text-text-secondary">
            No concepts match this status filter.
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-border-subtle">
            {combinedRows.map((row) => {
              const badge = STATUS_BADGE[row.status];
              return (
                <li
                  key={row.conceptId}
                  className="flex flex-col gap-2.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-sm font-bold text-text-primary">
                        {row.conceptTitle}
                      </span>
                      <Badge tone={badge.tone}>{badge.label}</Badge>
                      {row.trend === 'improved' ? (
                        <Badge tone="mint">
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                          <span>Improved</span>
                        </Badge>
                      ) : row.trend === 'regressed' ? (
                        <Badge tone="coral">
                          <ArrowDownRight className="h-3 w-3" aria-hidden="true" />
                          <span>Regressed</span>
                        </Badge>
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-text-muted">
                      <span>{row.topicTitle}</span>
                      {row.attemptCount > 0 ? (
                        <>
                          <span>
                            {row.attemptCount}{' '}
                            {row.attemptCount === 1 ? 'attempt' : 'attempts'}
                          </span>
                          {row.previousStatus ? (
                            <span>Previous: {row.previousStatus}</span>
                          ) : null}
                          {row.lastAssessedAt ? (
                            <span>
                              Last assessed {formatMaterialDate(row.lastAssessedAt)}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span>Not evaluated yet</span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onReviewConcept(row.conceptId)}
                    >
                      Review
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={startingConceptId !== null}
                      onClick={() =>
                        void handlePracticeConcept(row.topicId, row.conceptId)
                      }
                    >
                      <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Practice</span>
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
