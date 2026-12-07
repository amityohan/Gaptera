import {
  AlertCircle,
  BookOpen,
  Brain,
  CalendarClock,
  CheckCircle2,
  Compass,
  Loader2,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import {
  createLearningSession,
  getGlobalRevisionQueue,
} from '../services/learning.service';
import type {
  ConceptGapStatus,
  GlobalRevisionQueueResponse,
  PublicRevisionItem,
  PublicUnassessedRevisionItem,
} from '../types/learning';
import {
  buildPalaceLocateUrl,
  formatLocalDateTime,
  formatRevisionInterval,
} from '../utils/revisionFormatters';

const STATUS_BADGE_MAP: Record<
  ConceptGapStatus,
  { label: string; tone: 'mint' | 'amber' | 'coral' | 'blue' }
> = {
  covered: { label: 'Covered', tone: 'mint' },
  partial: { label: 'Partial', tone: 'amber' },
  incorrect: { label: 'Incorrect', tone: 'coral' },
  missing: { label: 'Missing', tone: 'blue' },
};

export function RevisionPage() {
  useDocumentTitle('Revision');
  const navigate = useNavigate();
  const { notifyAction } = useOnboarding();

  const [data, setData] = useState<GlobalRevisionQueueResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [materialFilter, setMaterialFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');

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

  const loadQueue = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const res = await getGlobalRevisionQueue({
        materialId: materialFilter || undefined,
        status: statusFilter || undefined,
        category: categoryFilter || undefined,
      });
      if (!isMountedRef.current) return;
      setData(res);
    } catch (error) {
      if (!isMountedRef.current) return;
      setErrorMessage(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load your revision queue right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, [categoryFilter, materialFilter, statusFilter]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  const handlePracticeConcept = async (
    materialId: string,
    conceptId: string,
  ) => {
    if (startingConceptId) return;
    setStartingConceptId(conceptId);
    setActionError(null);
    try {
      const { session } = await createLearningSession(materialId, {
        conceptId,
        sessionPurpose: 'revision',
      });
      notifyAction('revision_practice_started');
      navigate(
        `/learn/session/${encodeURIComponent(session.id)}?returnTo=${encodeURIComponent('/revision')}`,
      );
    } catch (error) {
      if (!isMountedRef.current) return;
      setActionError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to start revision session right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setStartingConceptId(null);
      }
    }
  };

  const renderScheduledRow = (item: PublicRevisionItem) => {
    const statusBadge = STATUS_BADGE_MAP[item.latestStatus];
    const isStarting = startingConceptId === item.conceptId;
    const primaryPage = item.sourcePages[0];

    return (
      <div
        key={item.conceptId}
        className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border-subtle bg-surface p-4 sm:flex-row sm:items-center"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm font-bold text-text-primary">
              {item.conceptTitle}
            </h3>
            <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
            <Badge tone="neutral">
              Interval: {formatRevisionInterval(item.revisionIntervalMinutes)}
            </Badge>
            {item.category === 'overdue' ? (
              <Badge tone="coral">Overdue</Badge>
            ) : item.category === 'due_today' ? (
              <Badge tone="amber">Due today</Badge>
            ) : null}
          </div>
          <p className="text-xs text-text-secondary">
            {item.materialTitle} · Topic: {item.topicTitle}
          </p>
          <p className="text-[11px] text-text-muted">
            Last assessed: {formatLocalDateTime(item.lastAssessedAt)} · Next
            revision: {formatLocalDateTime(item.nextRevisionAt)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-tour-id="revision-practice-btn"
            variant="primary"
            size="sm"
            disabled={startingConceptId !== null}
            onClick={() =>
              void handlePracticeConcept(item.materialId, item.conceptId)
            }
          >
            {isStarting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Starting…</span>
              </>
            ) : (
              <>
                <Brain className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Practice</span>
              </>
            )}
          </Button>

          <Link
            to={
              primaryPage
                ? `/materials/${encodeURIComponent(item.materialId)}?page=${primaryPage}`
                : `/materials/${encodeURIComponent(item.materialId)}`
            }
            className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-subtle"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Review</span>
          </Link>

          {item.palaceLocation ? (
            <Link
              to={buildPalaceLocateUrl(item.palaceLocation)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-3 py-1.5 text-xs font-semibold text-mint-ink transition-colors hover:opacity-90"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Locate in Palace</span>
            </Link>
          ) : null}
        </div>
      </div>
    );
  };

  const renderUnassessedRow = (item: PublicUnassessedRevisionItem) => {
    const isStarting = startingConceptId === item.conceptId;
    const primaryPage = item.sourcePages[0];

    return (
      <div
        key={item.conceptId}
        className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border-subtle bg-surface p-4 sm:flex-row sm:items-center"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-display text-sm font-bold text-text-primary">
              {item.conceptTitle}
            </h3>
            <Badge tone="neutral">Not assessed</Badge>
          </div>
          <p className="text-xs text-text-secondary">
            {item.materialTitle} · Topic: {item.topicTitle}
          </p>
          <p className="text-[11px] text-text-muted">
            Practice once to establish your first spaced repetition schedule.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            data-tour-id="revision-practice-btn"
            variant="primary"
            size="sm"
            disabled={startingConceptId !== null}
            onClick={() =>
              void handlePracticeConcept(item.materialId, item.conceptId)
            }
          >
            {isStarting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                <span>Starting…</span>
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Start Practice</span>
              </>
            )}
          </Button>

          <Link
            to={
              primaryPage
                ? `/materials/${encodeURIComponent(item.materialId)}?page=${primaryPage}`
                : `/materials/${encodeURIComponent(item.materialId)}`
            }
            className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-subtle"
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Review</span>
          </Link>

          {item.palaceLocation ? (
            <Link
              to={buildPalaceLocateUrl(item.palaceLocation)}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-3 py-1.5 text-xs font-semibold text-mint-ink transition-colors hover:opacity-90"
            >
              <Compass className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Locate in Palace</span>
            </Link>
          ) : null}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card
        data-tour-id="revision-queue-overview"
        className="border-violet-border bg-hero p-5 sm:p-6"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-violet-border bg-surface-violet text-violet-ink">
              <CalendarClock className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-extrabold tracking-tight text-text-primary sm:text-2xl">
                  Revision Queue
                </h1>
                <Badge tone="violet">Spaced Repetition</Badge>
              </div>
              <p className="mt-1 max-w-[64ch] text-sm leading-relaxed text-text-secondary">
                Revisit concepts at the right moment using active Feynman
                recall. Incorrect and missing concepts return in 30 minutes;
                covered concepts expand from 1 day up to 60 days.
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadQueue()}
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

      {/* Summary Counts */}
      {data ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="border-coral-border/60 bg-surface-coral/40 p-4">
            <p className="text-xs font-medium text-text-secondary">Overdue</p>
            <p className="font-display mt-1 text-2xl font-extrabold text-coral-ink">
              {data.summary.overdueCount}
            </p>
          </Card>
          <Card className="border-amber-border/60 bg-surface-amber/40 p-4">
            <p className="text-xs font-medium text-text-secondary">Due today</p>
            <p className="font-display mt-1 text-2xl font-extrabold text-amber-ink">
              {data.summary.dueTodayCount}
            </p>
          </Card>
          <Card className="border-blue-border/60 bg-surface-blue/40 p-4">
            <p className="text-xs font-medium text-text-secondary">Upcoming</p>
            <p className="font-display mt-1 text-2xl font-extrabold text-blue-ink">
              {data.summary.upcomingCount}
            </p>
          </Card>
          <Card className="p-4">
            <p className="text-xs font-medium text-text-secondary">
              Not yet assessed
            </p>
            <p className="font-display mt-1 text-2xl font-extrabold text-text-primary">
              {data.summary.notAssessedCount}
            </p>
          </Card>
        </div>
      ) : null}

      {/* Filters */}
      <Card className="p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label
              htmlFor="rev-filter-material"
              className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted"
            >
              Material
            </label>
            <select
              id="rev-filter-material"
              value={materialFilter}
              onChange={(e) => setMaterialFilter(e.target.value)}
              className="mt-1 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs text-text-primary focus:border-violet focus:outline-none"
            >
              <option value="">All structured materials</option>
              {(data?.materials ?? []).map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="rev-filter-status"
              className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted"
            >
              Assessment Status
            </label>
            <select
              id="rev-filter-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="mt-1 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs text-text-primary focus:border-violet focus:outline-none"
            >
              <option value="">All statuses</option>
              <option value="incorrect">Incorrect</option>
              <option value="missing">Missing</option>
              <option value="partial">Partial</option>
              <option value="covered">Covered</option>
              <option value="not_assessed">Not assessed</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="rev-filter-category"
              className="block text-[11px] font-semibold uppercase tracking-wider text-text-muted"
            >
              Revision Category
            </label>
            <select
              id="rev-filter-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="mt-1 w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs text-text-primary focus:border-violet focus:outline-none"
            >
              <option value="">All categories</option>
              <option value="overdue">Overdue</option>
              <option value="due_today">Due today</option>
              <option value="upcoming">Upcoming</option>
              <option value="not_assessed">Not yet assessed</option>
            </select>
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
            <Button variant="secondary" size="sm" onClick={() => void loadQueue()}>
              Try again
            </Button>
          </div>
        </Card>
      ) : isLoading ? (
        <Card aria-busy="true" className="p-8 text-center">
          <Loader2
            className="mx-auto h-7 w-7 animate-spin text-violet-ink"
            aria-hidden="true"
          />
          <p className="mt-3 text-sm text-text-secondary">
            Loading your revision queue…
          </p>
        </Card>
      ) : !data ||
        (data.overdue.length === 0 &&
          data.dueToday.length === 0 &&
          data.upcoming.length === 0 &&
          data.notAssessed.length === 0) ? (
        <Card className="p-8 text-center">
          <CheckCircle2
            className="mx-auto h-9 w-9 text-mint-ink"
            aria-hidden="true"
          />
          <h2 className="font-display mt-3 text-lg font-bold text-text-primary">
            {data?.materials.length === 0
              ? 'No structured materials yet'
              : 'Nothing matches these filters'}
          </h2>
          <p className="mx-auto mt-1.5 max-w-[48ch] text-sm text-text-secondary">
            {data?.materials.length === 0
              ? 'Upload and structure a PDF material to start practicing concepts and building your revision schedule.'
              : 'Clear your filters or upload more study materials to keep practicing.'}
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
        <div className="space-y-6">
          {/* All caught up banner when no overdue or due-today revisions */}
          {data.overdue.length === 0 &&
          data.dueToday.length === 0 &&
          !categoryFilter ? (
            <Card className="border-mint-border bg-surface-mint/50 p-4">
              <div className="flex items-start gap-2.5">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-mint-ink"
                  aria-hidden="true"
                />
                <div>
                  <p className="text-sm font-bold text-text-primary">
                    You&apos;re caught up on due revisions!
                  </p>
                  <p className="mt-0.5 text-xs text-text-secondary">
                    Start practicing an unassessed concept below or review an
                    upcoming concept early.
                  </p>
                </div>
              </div>
            </Card>
          ) : null}

          {data.overdue.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-coral-ink">
                Overdue Revisions ({data.overdue.length})
              </h2>
              <div className="space-y-2.5">
                {data.overdue.map(renderScheduledRow)}
              </div>
            </section>
          ) : null}

          {data.dueToday.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-amber-ink">
                Due Today ({data.dueToday.length})
              </h2>
              <div className="space-y-2.5">
                {data.dueToday.map(renderScheduledRow)}
              </div>
            </section>
          ) : null}

          {data.upcoming.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-blue-ink">
                Upcoming Revisions ({data.upcoming.length})
              </h2>
              <div className="space-y-2.5">
                {data.upcoming.map(renderScheduledRow)}
              </div>
            </section>
          ) : null}

          {data.notAssessed.length > 0 ? (
            <section className="space-y-2.5">
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-text-muted">
                Concepts Not Yet Assessed ({data.notAssessed.length})
              </h2>
              <div className="space-y-2.5">
                {data.notAssessed.map(renderUnassessedRow)}
              </div>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
