import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Brain,
  CalendarClock,
  CheckCircle2,
  Compass,
  FileUp,
  Loader2,
  PlayCircle,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import {
  createLearningSession,
  getLearningDashboard,
} from '../services/learning.service';
import type {
  ConceptGapStatus,
  LearningDashboardResponse,
} from '../types/learning';
import { formatMaterialDate } from '../utils/materialFormatters';

const STATUS_BADGE: Record<
  ConceptGapStatus,
  { label: string; tone: 'mint' | 'amber' | 'coral' | 'blue' }
> = {
  covered: { label: 'Covered', tone: 'mint' },
  partial: { label: 'Partial', tone: 'amber' },
  incorrect: { label: 'Incorrect', tone: 'coral' },
  missing: { label: 'Missing', tone: 'blue' },
};

export function DashboardPage() {
  useDocumentTitle('Dashboard');
  const { user } = useAuth();
  const { isGuideActive, isPaused, resumeGuide, refreshOnboarding } =
    useOnboarding();
  const navigate = useNavigate();

  const [data, setData] = useState<LearningDashboardResponse | null>(null);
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

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await getLearningDashboard();
      if (!isMountedRef.current) return;
      setData(res);
    } catch (error) {
      if (!isMountedRef.current) return;
      setErrorMessage(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load your dashboard right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
    void refreshOnboarding();
  }, [loadDashboard, refreshOnboarding]);

  const handleQuickPractice = async (materialId: string, conceptId: string) => {
    if (startingConceptId) return;
    setStartingConceptId(conceptId);
    setActionError(null);
    try {
      const { session } = await createLearningSession(materialId, {
        conceptId,
        sessionPurpose: 'revision',
      });
      navigate(
        `/learn/session/${encodeURIComponent(session.id)}?returnTo=${encodeURIComponent('/')}`,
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

  const firstName = user?.name?.trim().split(/\s+/)[0] || 'Learner';
  const maxActivity = Math.max(
    1,
    ...(data?.recentActivity.map((d) => d.completedSessions) ?? [1]),
  );

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <Card
        data-tour-id="dashboard-overview"
        className="border-violet-border bg-hero p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="violet">Active Learning Studio</Badge>
              {data && data.summary.dueForRevisionCount > 0 ? (
                <Badge tone="amber">
                  {data.summary.dueForRevisionCount} due for revision
                </Badge>
              ) : null}
            </div>
            <h1 className="font-display mt-2 text-2xl font-extrabold tracking-tight text-text-primary sm:text-3xl">
              Welcome back, {firstName}
            </h1>
            <p className="mt-1 max-w-[62ch] text-sm text-text-secondary">
              {data && data.summary.dueForRevisionCount > 0
                ? `You have ${data.summary.dueForRevisionCount} ${data.summary.dueForRevisionCount === 1 ? 'concept' : 'concepts'} ready for revision today. Pick up right where you left off.`
                : data && data.summary.totalMaterialsCount === 0
                  ? 'Upload your first study PDF to structure concepts, practice Feynman recall, and build your 3D Memory Palace.'
                  : 'Explain concepts in your own words, close knowledge gaps, and strengthen long-term retention.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/revision"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-sm)] bg-violet px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-hover"
            >
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              <span>Open Revision Queue</span>
            </Link>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadDashboard()}
              disabled={isLoading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </Button>
            {isGuideActive && isPaused ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={resumeGuide}
              >
                <Sparkles className="h-3.5 w-3.5 text-violet-ink" aria-hidden="true" />
                <span>Resume guide</span>
              </Button>
            ) : null}
          </div>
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
              onClick={() => void loadDashboard()}
            >
              Try again
            </Button>
          </div>
        </Card>
      ) : isLoading ? (
        <div aria-busy="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <Card key={i} className="space-y-2 p-4">
              <div className="h-3 w-2/3 animate-pulse rounded bg-surface-subtle" />
              <div className="h-7 w-1/3 animate-pulse rounded bg-surface-subtle" />
            </Card>
          ))}
        </div>
      ) : data && data.summary.totalMaterialsCount === 0 ? (
        /* Clean New-User Experience (no fake stats) */
        <Card className="p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] border border-violet-border bg-surface-violet text-violet-ink">
            <FileUp className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="font-display mt-4 text-lg font-bold text-text-primary">
            Start by uploading your first study PDF
          </h2>
          <p className="mx-auto mt-1.5 max-w-[50ch] text-sm text-text-secondary">
            Gaptera extracts pages and visuals, organizes concepts, evaluates
            your Feynman explanations, schedules revisions, and unlocks your 3D
            Memory Palace.
          </p>
          <div className="mt-5">
            <Link
              to="/materials"
              className="inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-sm)] bg-violet px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-violet-hover"
            >
              <span>Upload Your First PDF</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      ) : data ? (
        <>
          {/* Compact Real Summary Stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            <Card className="border-amber-border/60 bg-surface-amber/40 p-4">
              <p className="text-xs font-medium text-text-secondary">
                Due for revision
              </p>
              <p className="font-display mt-1 text-2xl font-extrabold text-amber-ink">
                {data.summary.dueForRevisionCount}
              </p>
              <p className="mt-0.5 text-[11px] text-text-muted">
                {data.summary.overdueCount} overdue · {data.summary.dueTodayCount} today
              </p>
            </Card>

            <Card className="border-mint-border/60 bg-surface-mint/40 p-4">
              <p className="text-xs font-medium text-text-secondary">
                Latest Covered
              </p>
              <p className="font-display mt-1 text-2xl font-extrabold text-mint-ink">
                {data.summary.coveredCount}
              </p>
              <p className="mt-0.5 text-[11px] text-text-muted">
                of {data.summary.totalActiveConcepts} active concepts
              </p>
            </Card>

            <Card className="border-coral-border/60 bg-surface-coral/40 p-4">
              <p className="text-xs font-medium text-text-secondary">
                Needs attention
              </p>
              <p className="font-display mt-1 text-2xl font-extrabold text-coral-ink">
                {data.summary.needsAttentionCount}
              </p>
              <p className="mt-0.5 text-[11px] text-text-muted">
                Partial, incorrect, or missing
              </p>
            </Card>

            <Card className="p-4">
              <p className="text-xs font-medium text-text-secondary">
                Completed sessions
              </p>
              <p className="font-display mt-1 text-2xl font-extrabold text-text-primary">
                {data.summary.completedSessionsCount}
              </p>
              <p className="mt-0.5 text-[11px] text-text-muted">
                Evaluated explanations
              </p>
            </Card>

            <Card className="col-span-2 p-4 sm:col-span-1">
              <p className="text-xs font-medium text-text-secondary">
                Structured materials
              </p>
              <p className="font-display mt-1 text-2xl font-extrabold text-violet-ink">
                {data.summary.structuredMaterialsCount}
              </p>
              <p className="mt-0.5 text-[11px] text-text-muted">
                of {data.summary.totalMaterialsCount} uploaded
              </p>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            {/* Left Column: Today's Revision + Recent Materials */}
            <div className="min-w-0 space-y-6 xl:col-span-7">
              {/* Today's Revision Preview */}
              <Card className="p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-text-primary">
                      Today&apos;s Revision
                    </h2>
                    <p className="text-xs text-text-secondary">
                      Highest-priority due concepts across your materials
                    </p>
                  </div>
                  <Link
                    to="/revision"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-violet-ink hover:underline"
                  >
                    <span>View All Revisions</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {data.todaysRevisions.length === 0 ? (
                  <div className="mt-4 flex items-center gap-2.5 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint/45 p-3.5 text-xs">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0 text-mint-ink"
                      aria-hidden="true"
                    />
                    <span className="text-text-secondary">
                      No concepts are due right now. Practice an unassessed
                      concept from the{' '}
                      <Link
                        to="/revision"
                        className="font-semibold text-violet-ink hover:underline"
                      >
                        Revision Queue
                      </Link>
                      .
                    </span>
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {data.todaysRevisions.map((item) => {
                      const badge = STATUS_BADGE[item.latestStatus];
                      const isStarting = startingConceptId === item.conceptId;
                      return (
                        <li
                          key={item.conceptId}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/50 px-3.5 py-2.5"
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
                          <Button
                            variant="primary"
                            size="sm"
                            disabled={startingConceptId !== null}
                            onClick={() =>
                              void handleQuickPractice(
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
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              {/* Recent Learning Materials */}
              <Card className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-text-primary">
                      Recent Materials
                    </h2>
                    <p className="text-xs text-text-secondary">
                      Ordered by latest material update
                    </p>
                  </div>
                  <Link
                    to="/materials"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-violet-ink hover:underline"
                  >
                    <span>All Materials</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>

                <div className="mt-4 space-y-3">
                  {data.recentMaterials.map((mat) => {
                    const isStructured =
                      mat.structuringStatus === 'ready' &&
                      mat.activeStructuringVersion > 0;
                    return (
                      <div
                        key={mat.id}
                        className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/40 p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-text-primary">
                              {mat.title}
                            </p>
                            <p className="text-[11px] text-text-muted">
                              {isStructured
                                ? `${mat.conceptCount} concepts · Updated ${formatMaterialDate(mat.updatedAt)}`
                                : `Status: ${mat.status} · Updated ${formatMaterialDate(mat.updatedAt)}`}
                            </p>
                          </div>
                          <Link
                            to={`/materials/${encodeURIComponent(mat.id)}`}
                            className="inline-flex min-h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary hover:bg-surface-subtle"
                          >
                            <span>
                              {isStructured
                                ? 'Continue Learning'
                                : 'Process Material'}
                            </span>
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                          </Link>
                        </div>

                        {isStructured && mat.assessmentCoveragePercent !== null ? (
                          <div className="mt-2.5">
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
                                label={`Assessment coverage for ${mat.title}`}
                              />
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>

            {/* Right Column: Continue Learning + 7-Day Activity */}
            <div className="min-w-0 space-y-6 xl:col-span-5">
              {/* Continue Learning Shortcuts */}
              <Card className="space-y-3 p-5">
                <h2 className="font-display text-base font-bold text-text-primary">
                  Continue Learning
                </h2>

                {data.inProgressSession ? (
                  <div className="rounded-[var(--radius-sm)] border border-amber-border bg-surface-amber/50 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <Badge tone="amber">In-Progress Session</Badge>
                        <p className="mt-1.5 truncate text-sm font-bold text-text-primary">
                          {data.inProgressSession.title}
                        </p>
                        <p className="truncate text-xs text-text-secondary">
                          {data.inProgressSession.materialTitle}
                        </p>
                      </div>
                      <Link
                        to={`/learn/session/${encodeURIComponent(data.inProgressSession.sessionId)}`}
                        className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] bg-violet px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-hover"
                      >
                        <PlayCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Resume</span>
                      </Link>
                    </div>
                  </div>
                ) : null}

                {data.featuredPalace ? (
                  <div className="rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint/45 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-mint-ink">
                          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>3D Memory Palace</span>
                        </div>
                        <p className="mt-1 truncate text-sm font-bold text-text-primary">
                          {data.featuredPalace.materialTitle}
                        </p>
                        <p className="text-xs text-text-secondary">
                          {data.featuredPalace.assignedLandmarksCount} landmarks
                          placed · {data.featuredPalace.topicCount}{' '}
                          {data.featuredPalace.topicCount === 1
                            ? 'room'
                            : 'rooms'}
                        </p>
                      </div>
                      <Link
                        to={`/memory-palace/${encodeURIComponent(data.featuredPalace.materialId)}`}
                        className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-mint-border bg-surface px-3 py-1.5 text-xs font-semibold text-mint-ink hover:bg-surface-elevated"
                      >
                        <span>Enter</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                ) : null}

                <div className="grid grid-cols-2 gap-2">
                  <Link
                    to="/progress"
                    className="flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-text-primary hover:bg-surface-subtle"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-ink" aria-hidden="true" />
                    <span>Global Progress</span>
                  </Link>
                  <Link
                    to="/materials"
                    className="flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface-elevated px-3 py-2 text-xs font-semibold text-text-primary hover:bg-surface-subtle"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-blue-ink" aria-hidden="true" />
                    <span>My Materials</span>
                  </Link>
                </div>
              </Card>

              {/* 7-Day Learning Activity (Lightweight CSS bar chart) */}
              <Card className="p-5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-text-primary">
                      7-Day Learning Activity
                    </h2>
                    <p className="text-xs text-text-secondary">
                      Completed Feynman sessions per day
                    </p>
                  </div>
                  <Badge tone="neutral">
                    {data.recentActivity.reduce(
                      (acc, d) => acc + d.completedSessions,
                      0,
                    )}{' '}
                    this week
                  </Badge>
                </div>

                <div
                  className="mt-5 grid grid-cols-7 items-end gap-2"
                  aria-label="7-day completed learning sessions chart"
                >
                  {data.recentActivity.map((day) => {
                    const heightPct =
                      day.completedSessions === 0
                        ? 8
                        : Math.max(
                            20,
                            Math.round(
                              (day.completedSessions / maxActivity) * 100,
                            ),
                          );
                    return (
                      <div
                        key={day.dateKey}
                        className="flex flex-col items-center gap-1.5"
                      >
                        <span className="text-[11px] font-semibold text-text-secondary">
                          {day.completedSessions}
                        </span>
                        <div className="flex h-24 w-full items-end justify-center rounded-[var(--radius-sm)] bg-surface-elevated/70 p-1">
                          <div
                            className={`w-full rounded-[4px] transition-all ${
                              day.completedSessions > 0
                                ? 'bg-violet'
                                : 'bg-border-subtle'
                            }`}
                            style={{ height: `${heightPct}%` }}
                            title={`${day.label}: ${day.completedSessions} completed sessions`}
                          />
                        </div>
                        <span className="text-[10px] font-medium text-text-muted">
                          {day.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
