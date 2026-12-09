import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Brain,
  Compass,
  Loader2,
  RefreshCw,
  TrendingUp,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import {
  createLearningSession,
  getGlobalLearningProgress,
} from '../services/learning.service';
import type {
  ConceptGapStatus,
  GlobalLearningProgressResponse,
} from '../types/learning';
import {
  buildPalaceLocateUrl,
  formatLocalDateTime,
} from '../utils/revisionFormatters';

const STATUS_META: Record<
  ConceptGapStatus,
  { label: string; tone: 'mint' | 'amber' | 'coral' | 'blue' }
> = {
  covered: { label: 'Covered', tone: 'mint' },
  partial: { label: 'Partial', tone: 'amber' },
  incorrect: { label: 'Incorrect', tone: 'coral' },
  missing: { label: 'Missing', tone: 'blue' },
};

export function ProgressPage() {
  useDocumentTitle('Progress');
  const navigate = useNavigate();

  const [data, setData] = useState<GlobalLearningProgressResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [startingConceptId, setStartingConceptId] = useState<string | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadProgress = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await getGlobalLearningProgress();
      if (!isMountedRef.current) return;
      setData(res);
    } catch (error) {
      if (!isMountedRef.current) return;
      setErrorMessage(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load your global progress right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadProgress();
  }, [loadProgress]);

  const handlePracticeWeak = async (materialId: string, conceptId: string) => {
    if (startingConceptId) return;
    setStartingConceptId(conceptId);
    setActionError(null);
    try {
      const { session } = await createLearningSession(materialId, {
        conceptId,
      });
      navigate(
        `/learn/session/${encodeURIComponent(session.id)}?returnTo=${encodeURIComponent('/progress')}`,
      );
    } catch (error) {
      if (!isMountedRef.current) return;
      setActionError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to start practice session right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setStartingConceptId(null);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card
        data-tour-id="progress-overview"
        className="border-amber-border bg-hero p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-amber-border bg-surface-amber text-amber-ink">
              <TrendingUp className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-extrabold tracking-tight text-text-primary sm:text-2xl">
                  Global Learning Progress
                </h1>
                <Badge tone="amber">Cross-Material Overview</Badge>
              </div>
              <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-text-secondary">
                Track active-generation assessment coverage, latest demonstrated
                understanding, knowledge gaps, and completed Feynman sessions
                across all your structured materials.
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadProgress()}
            disabled={isLoading}
            className="self-start sm:self-center"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </Button>
        </div>
      </Card>

      {actionError ? (
        <Card
          role="alert"
          className="border-coral-border bg-surface-coral p-4 text-xs text-coral-ink"
        >
          {actionError}
        </Card>
      ) : null}

      {errorMessage ? (
        <Card
          role="alert"
          className="border-coral-border bg-surface-coral p-5 text-sm text-coral-ink"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{errorMessage}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadProgress()}
            >
              Try again
            </Button>
          </div>
        </Card>
      ) : isLoading ? (
        <Card aria-busy="true" className="p-8 text-center">
          <Loader2
            className="mx-auto h-7 w-7 animate-spin text-amber-ink"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm text-text-secondary">
            Aggregating your learning progress…
          </p>
        </Card>
      ) : !data ||
        (data.summary.totalConcepts === 0 &&
          data.recentSessions.length === 0) ? (
        <Card className="p-8 text-center">
          <h2 className="font-display text-lg font-bold text-text-primary">
            No progress recorded yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-[48ch] text-sm text-text-secondary">
            Upload and structure a study material, then complete your first
            Feynman explanation to see your learning metrics here.
          </p>
          <div className="mt-4">
            <Link
              to="/materials"
              className="inline-flex min-h-9 items-center rounded-[var(--radius-sm)] bg-violet px-4 py-2 text-xs font-semibold text-white hover:bg-violet-hover"
            >
              Go to My Materials
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {/* Overall Learning Statistics */}
          <Card className="space-y-5 p-5 sm:p-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-text-primary">
                    Assessment Coverage
                  </span>
                  <span className="font-bold text-blue-ink">
                    {data.summary.assessmentCoveragePercent}% (
                    {data.summary.assessedCount}/{data.summary.totalConcepts})
                  </span>
                </div>
                <div className="mt-1.5">
                  <ProgressBar
                    value={data.summary.assessmentCoveragePercent}
                    accent="blue"
                    label="Overall assessment coverage"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-text-primary">
                    Latest Demonstrated Understanding
                  </span>
                  <span className="font-bold text-mint-ink">
                    {data.summary.coveredPercent}% ({data.summary.coveredCount}/
                    {data.summary.totalConcepts})
                  </span>
                </div>
                <div className="mt-1.5">
                  <ProgressBar
                    value={data.summary.coveredPercent}
                    accent="mint"
                    label="Overall latest demonstrated understanding"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
              <div className="rounded-[var(--radius-sm)] border border-mint-border/60 bg-surface-mint/40 p-3">
                <p className="text-[11px] text-text-secondary">Covered</p>
                <p className="font-display text-xl font-extrabold text-mint-ink">
                  {data.summary.coveredCount}
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-amber-border/60 bg-surface-amber/40 p-3">
                <p className="text-[11px] text-text-secondary">Partial</p>
                <p className="font-display text-xl font-extrabold text-amber-ink">
                  {data.summary.partialCount}
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-coral-border/60 bg-surface-coral/40 p-3">
                <p className="text-[11px] text-text-secondary">Incorrect</p>
                <p className="font-display text-xl font-extrabold text-coral-ink">
                  {data.summary.incorrectCount}
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-blue-border/60 bg-surface-blue/40 p-3">
                <p className="text-[11px] text-text-secondary">Missing</p>
                <p className="font-display text-xl font-extrabold text-blue-ink">
                  {data.summary.missingCount}
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/60 p-3">
                <p className="text-[11px] text-text-secondary">Unassessed</p>
                <p className="font-display text-xl font-extrabold text-text-primary">
                  {data.summary.notAssessedCount}
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/60 p-3">
                <p className="text-[11px] text-text-secondary">Due now</p>
                <p className="font-display text-xl font-extrabold text-violet-ink">
                  {data.summary.dueForRevisionCount}
                </p>
              </div>
              <div className="col-span-2 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/60 p-3 sm:col-span-1">
                <p className="text-[11px] text-text-secondary">Sessions</p>
                <p className="font-display text-xl font-extrabold text-text-primary">
                  {data.summary.totalCompletedSessions}
                </p>
              </div>
            </div>
          </Card>

          {/* Per-Material Progress */}
          {data.materials.length > 0 ? (
            <section className="space-y-3">
              <h2 className="font-display text-base font-bold text-text-primary">
                Progress by Material ({data.materials.length})
              </h2>
              <div className="grid gap-4 md:grid-cols-2">
                {data.materials.map((mat) => (
                  <Card key={mat.materialId} className="space-y-3 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="font-display truncate text-sm font-bold text-text-primary">
                          {mat.materialTitle}
                        </h3>
                        <p className="mt-0.5 text-xs text-text-muted">
                          v{mat.activeGenerationVersion} · {mat.totalConcepts}{' '}
                          concepts · {mat.dueForRevisionCount} due for revision
                        </p>
                      </div>
                      <Link
                        to={`/materials/${encodeURIComponent(mat.materialId)}`}
                        className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-violet-ink hover:underline"
                      >
                        <span>Details</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>

                    <div className="space-y-2">
                      <div>
                        <div className="flex justify-between text-[11px] text-text-secondary">
                          <span>Assessment coverage</span>
                          <span className="font-semibold text-text-primary">
                            {mat.assessmentCoveragePercent}%
                          </span>
                        </div>
                        <div className="mt-1">
                          <ProgressBar
                            value={mat.assessmentCoveragePercent}
                            accent="blue"
                            label={`Assessment coverage for ${mat.materialTitle}`}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between text-[11px] text-text-secondary">
                          <span>Latest demonstrated understanding</span>
                          <span className="font-semibold text-text-primary">
                            {mat.coveredPercent}%
                          </span>
                        </div>
                        <div className="mt-1">
                          <ProgressBar
                            value={mat.coveredPercent}
                            accent="mint"
                            label={`Latest demonstrated understanding for ${mat.materialTitle}`}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <Badge tone="mint">Covered: {mat.coveredCount}</Badge>
                      <Badge tone="amber">Partial: {mat.partialCount}</Badge>
                      <Badge tone="coral">Incorrect: {mat.incorrectCount}</Badge>
                      <Badge tone="blue">Missing: {mat.missingCount}</Badge>
                      <Badge tone="neutral">
                        Unassessed: {mat.notAssessedCount}
                      </Badge>
                    </div>
                  </Card>
                ))}
              </div>
            </section>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-12">
            {/* Cross-Material Weak Concepts */}
            <Card className="p-5 lg:col-span-6">
              <h2 className="font-display text-base font-bold text-text-primary">
                Knowledge-Gap Recommendations ({data.weakConcepts.length})
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Prioritized from your latest active-generation evaluations
              </p>

              {data.weakConcepts.length === 0 ? (
                <p className="mt-4 text-xs text-text-muted">
                  No weak concepts recorded across your active materials yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {data.weakConcepts.map((item) => {
                    const badge = STATUS_META[item.latestStatus];
                    const isStarting = startingConceptId === item.conceptId;
                    const primaryPage = item.sourcePages[0];
                    return (
                      <li
                        key={item.conceptId}
                        className="flex flex-col justify-between gap-2.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/40 p-3 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="truncate text-sm font-semibold text-text-primary">
                              {item.conceptTitle}
                            </p>
                            <Badge tone={badge.tone}>{badge.label}</Badge>
                          </div>
                          <p className="truncate text-xs text-text-muted">
                            {item.materialTitle} · {item.topicTitle}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={startingConceptId !== null}
                            onClick={() =>
                              void handlePracticeWeak(
                                item.materialId,
                                item.conceptId,
                              )
                            }
                          >
                            {isStarting ? (
                              <Loader2
                                className="h-3.5 w-3.5 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Practice</span>
                          </Button>
                          <Link
                            to={
                              primaryPage
                                ? `/materials/${encodeURIComponent(item.materialId)}?page=${primaryPage}`
                                : `/materials/${encodeURIComponent(item.materialId)}`
                            }
                            className="inline-flex min-h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 py-1 text-xs font-semibold text-text-primary hover:bg-surface-subtle"
                          >
                            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Review</span>
                          </Link>
                          {item.palaceLocation ? (
                            <Link
                              to={buildPalaceLocateUrl(item.palaceLocation)}
                              aria-label={`Locate ${item.conceptTitle} in Memory Palace`}
                              className="inline-flex min-h-8 items-center rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-2 py-1 text-xs font-semibold text-mint-ink"
                            >
                              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            {/* Recent Learning History */}
            <Card className="p-5 lg:col-span-6">
              <h2 className="font-display text-base font-bold text-text-primary">
                Recent Completed Sessions ({data.recentSessions.length})
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Historical sessions remain accessible without affecting current
                generation counts
              </p>

              {data.recentSessions.length === 0 ? (
                <p className="mt-4 text-xs text-text-muted">
                  No completed learning sessions yet.
                </p>
              ) : (
                <ul className="mt-4 space-y-2.5">
                  {data.recentSessions.map((s) => (
                    <li
                      key={s.sessionId}
                      className="flex items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/40 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="truncate text-sm font-semibold text-text-primary">
                            {s.title}
                          </p>
                          {s.isHistoricalGeneration ? (
                            <Badge tone="neutral">
                              v{s.generationVersion} (archived)
                            </Badge>
                          ) : null}
                        </div>
                        <p className="truncate text-xs text-text-muted">
                          {s.materialTitle} · {formatLocalDateTime(s.evaluatedAt)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2.5">
                        <Badge
                          tone={
                            s.overallScore >= 80
                              ? 'mint'
                              : s.overallScore >= 50
                                ? 'amber'
                                : 'coral'
                          }
                        >
                          {s.overallScore}%
                        </Badge>
                        <Link
                          to={`/learn/session/${encodeURIComponent(s.sessionId)}?returnTo=${encodeURIComponent('/progress')}`}
                          className="text-xs font-semibold text-violet-ink hover:underline"
                        >
                          Results
                        </Link>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
