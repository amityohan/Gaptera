import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  CircleDashed,
  Compass,
  HelpCircle,
  Lightbulb,
  Loader2,
  RotateCcw,
  Sparkles,
  Target,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import type {
  ConceptGapStatus,
  PublicConceptAssessment,
  PublicLearningEvaluationResult,
  PublicLearningSession,
} from '../../types/learning';
import { formatMaterialDate } from '../../utils/materialFormatters';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { ProgressBar } from '../ui/ProgressBar';

type GapFilter = 'all' | ConceptGapStatus;

interface EvaluationResultsViewProps {
  session: PublicLearningSession;
  evaluation: PublicLearningEvaluationResult;
  isStartingAnother: boolean;
  startAnotherError: string | null;
  onStartAnotherSession: () => void;
  returnDestination?: {
    url: string;
    label: string;
    kind: 'palace' | 'revision' | 'progress' | 'dashboard';
  } | null;
}

const GAP_STATUS_META: Record<
  ConceptGapStatus,
  {
    label: string;
    tone: 'mint' | 'amber' | 'coral' | 'blue';
    surfaceClass: string;
    borderClass: string;
    inkClass: string;
    description: string;
  }
> = {
  covered: {
    label: 'Covered',
    tone: 'mint',
    surfaceClass: 'bg-surface-mint',
    borderClass: 'border-mint-border',
    inkClass: 'text-mint-ink',
    description: 'Correctly and sufficiently explained',
  },
  partial: {
    label: 'Partial',
    tone: 'amber',
    surfaceClass: 'bg-surface-amber',
    borderClass: 'border-amber-border',
    inkClass: 'text-amber-ink',
    description: 'Some understanding, key details missing',
  },
  incorrect: {
    label: 'Incorrect',
    tone: 'coral',
    surfaceClass: 'bg-surface-coral',
    borderClass: 'border-coral-border',
    inkClass: 'text-coral-ink',
    description: 'Contains a substantive misunderstanding',
  },
  missing: {
    label: 'Missing',
    tone: 'blue',
    surfaceClass: 'bg-surface-blue',
    borderClass: 'border-blue-border',
    inkClass: 'text-blue-ink',
    description: 'Not addressed in this explanation',
  },
};

function renderStatusIcon(status: ConceptGapStatus) {
  switch (status) {
    case 'covered':
      return <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'partial':
      return <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'incorrect':
      return <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />;
    case 'missing':
      return <CircleDashed className="h-4 w-4 shrink-0" aria-hidden="true" />;
  }
}

export function EvaluationResultsView({
  session,
  evaluation,
  isStartingAnother,
  startAnotherError,
  onStartAnotherSession,
  returnDestination = null,
}: EvaluationResultsViewProps) {
  const [activeFilter, setActiveFilter] = useState<GapFilter>('all');
  const [openConceptIds, setOpenConceptIds] = useState<Set<string>>(() => {
    // Expand weak concepts (incorrect/partial/missing) by default so gaps stand out immediately
    const initial = new Set<string>();
    for (const item of evaluation.conceptAssessments) {
      if (item.status !== 'covered') {
        initial.add(item.conceptId);
      }
    }
    if (initial.size === 0 && evaluation.conceptAssessments.length > 0) {
      initial.add(evaluation.conceptAssessments[0].conceptId);
    }
    return initial;
  });

  const gapCounts = useMemo(() => {
    const counts: Record<ConceptGapStatus, number> = {
      covered: 0,
      partial: 0,
      incorrect: 0,
      missing: 0,
    };
    for (const item of evaluation.conceptAssessments) {
      counts[item.status] += 1;
    }
    return counts;
  }, [evaluation.conceptAssessments]);

  const filteredAssessments = useMemo(() => {
    if (activeFilter === 'all') {
      return evaluation.conceptAssessments;
    }
    return evaluation.conceptAssessments.filter(
      (item) => item.status === activeFilter,
    );
  }, [activeFilter, evaluation.conceptAssessments]);

  const allFilteredOpen =
    filteredAssessments.length > 0 &&
    filteredAssessments.every((item) => openConceptIds.has(item.conceptId));

  const handleToggleAll = () => {
    setOpenConceptIds((prev) => {
      const next = new Set(prev);
      if (allFilteredOpen) {
        for (const item of filteredAssessments) {
          next.delete(item.conceptId);
        }
      } else {
        for (const item of filteredAssessments) {
          next.add(item.conceptId);
        }
      }
      return next;
    });
  };

  const handleToggleItem = (conceptId: string, isOpen: boolean) => {
    setOpenConceptIds((prev) => {
      const next = new Set(prev);
      if (isOpen) {
        next.add(conceptId);
      } else {
        next.delete(conceptId);
      }
      return next;
    });
  };

  const firstWeakConceptWithPage: PublicConceptAssessment | undefined = useMemo(
    () =>
      evaluation.conceptAssessments.find(
        (c) => c.status !== 'covered' && c.sourcePages.length > 0,
      ),
    [evaluation.conceptAssessments],
  );

  const scopeLabel =
    session.scopeType === 'concept' && session.conceptTargets.length > 0
      ? session.conceptTargets[0].title
      : session.topicTitle;

  const dimensions: Array<{
    key: keyof PublicLearningEvaluationResult['scores'];
    label: string;
    accent: 'mint' | 'violet' | 'blue' | 'amber';
    description: string;
  }> = [
    {
      key: 'correctness',
      label: 'Correctness',
      accent: 'mint',
      description:
        'Factual consistency of the concepts you addressed with the learning material.',
    },
    {
      key: 'completeness',
      label: 'Completeness',
      accent: 'violet',
      description:
        'How much of the selected concepts and important details were covered.',
    },
    {
      key: 'clarity',
      label: 'Clarity',
      accent: 'blue',
      description:
        'How clearly and coherently your explanation communicates the ideas.',
    },
    {
      key: 'conceptualConnections',
      label: 'Conceptual Connections',
      accent: 'amber',
      description:
        'How well you connected related concepts, mechanisms, or cause-and-effect.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* A. Overall Understanding Summary */}
      <Card className="relative overflow-hidden border-violet-border bg-surface-violet p-6 sm:p-8">
        <div
          className="bg-dot-pattern pointer-events-none absolute inset-0 opacity-25"
          aria-hidden="true"
        />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="mint">Evaluation Complete</Badge>
              <Badge tone="neutral">
                Evaluated {formatMaterialDate(evaluation.evaluatedAt)}
              </Badge>
            </div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-text-primary">
              Understanding Snapshot: {scopeLabel}
            </h2>
            <p className="max-w-[62ch] text-sm leading-relaxed text-text-secondary">
              This score reflects this specific explanation and selected
              learning scope—use it to pinpoint what to review next, not as an
              official academic grade or final measure of mastery.
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-center justify-center rounded-[var(--radius-lg)] border border-violet-border bg-surface px-7 py-5 text-center shadow-sm">
            <span className="text-xs font-semibold uppercase tracking-wider text-text-muted">
              Overall Score
            </span>
            <span
              data-testid="overall-score"
              className="font-display mt-1 text-4xl font-extrabold tabular-nums text-violet-ink"
            >
              {evaluation.overallScore}%
            </span>
            <span className="mt-1 text-[11px] text-text-muted">
              {evaluation.conceptAssessments.length}{' '}
              {evaluation.conceptAssessments.length === 1
                ? 'concept assessed'
                : 'concepts assessed'}
            </span>
          </div>
        </div>
      </Card>

      {/* B. Four Evaluation Dimensions */}
      <Card className="p-5 sm:p-6">
        <h3 className="font-display text-base font-bold text-text-primary">
          Evaluation Dimensions
        </h3>
        <p className="mt-1 text-xs text-text-secondary">
          Grounded breakdown across four active-learning dimensions.
        </p>

        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {dimensions.map((dim) => {
            const score = evaluation.scores[dim.key];
            return (
              <div
                key={dim.key}
                className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-4"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display text-sm font-bold text-text-primary">
                    {dim.label}
                  </span>
                  <span className="text-xs font-semibold tabular-nums text-text-secondary">
                    {score} / 100
                  </span>
                </div>
                <div className="mt-2">
                  <ProgressBar
                    value={score}
                    label={`${dim.label} score`}
                    accent={dim.accent}
                  />
                </div>
                <p className="mt-2 text-xs leading-relaxed text-text-muted">
                  {dim.description}
                </p>
              </div>
            );
          })}
        </div>
      </Card>

      {/* C. Knowledge-Gap Overview */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-bold text-text-primary">
              Knowledge-Gap Overview
            </h3>
            <p className="mt-1 text-xs text-text-secondary">
              <strong className="text-text-primary">Missing</strong> means a
              concept was not addressed in this explanation—not necessarily that
              you misunderstand it.{' '}
              <strong className="text-text-primary">Incorrect</strong> flags a
              substantive misconception to clear up first.
            </p>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(['covered', 'partial', 'incorrect', 'missing'] as const).map(
            (status) => {
              const meta = GAP_STATUS_META[status];
              return (
                <div
                  key={status}
                  className={`rounded-[var(--radius-md)] border p-3.5 ${meta.borderClass} ${meta.surfaceClass}`}
                >
                  <div className={`flex items-center gap-1.5 ${meta.inkClass}`}>
                    {renderStatusIcon(status)}
                    <span className="text-xs font-bold uppercase tracking-wide">
                      {meta.label}
                    </span>
                  </div>
                  <p className="font-display mt-2 text-2xl font-extrabold tabular-nums text-text-primary">
                    {gapCounts[status]}
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-text-secondary">
                    {meta.description}
                  </p>
                </div>
              );
            },
          )}
        </div>
      </Card>

      {/* D. Concept-Level Assessments */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3
              id="concept-assessments-heading"
              className="font-display text-base font-bold text-text-primary"
            >
              Concept-Level Assessment
            </h3>
            <p className="mt-0.5 text-xs text-text-secondary">
              Inspect evidence, reasoning, and source pages for each target
              concept.
            </p>
          </div>

          {filteredAssessments.length > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              aria-expanded={allFilteredOpen}
              onClick={handleToggleAll}
            >
              {allFilteredOpen ? 'Collapse all' : 'Expand all'}
            </Button>
          ) : null}
        </div>

        {/* Status Filter Pills */}
        <div
          role="group"
          aria-label="Filter concepts by assessment status"
          className="mt-4 flex flex-wrap gap-2"
        >
          {(
            [
              { key: 'all', label: `All (${evaluation.conceptAssessments.length})` },
              { key: 'covered', label: `Covered (${gapCounts.covered})` },
              { key: 'partial', label: `Partial (${gapCounts.partial})` },
              { key: 'incorrect', label: `Incorrect (${gapCounts.incorrect})` },
              { key: 'missing', label: `Missing (${gapCounts.missing})` },
            ] as const
          ).map((tab) => {
            const isActive = activeFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                aria-pressed={isActive}
                onClick={() => setActiveFilter(tab.key)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-violet bg-violet text-white'
                    : 'border-border-strong bg-surface text-text-secondary hover:border-violet-border hover:text-text-primary'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Expandable Native <details> List (non-exclusive, no heading inside <summary>) */}
        <section
          aria-labelledby="concept-assessments-heading"
          className="mt-4 space-y-2.5"
        >
          {filteredAssessments.length === 0 ? (
            <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-6 text-center">
              <p className="text-sm font-medium text-text-primary">
                No concepts match this filter
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Choose another status filter above to inspect the remaining
                concepts.
              </p>
            </div>
          ) : (
            filteredAssessments.map((item) => {
              const meta = GAP_STATUS_META[item.status];
              const isOpen = openConceptIds.has(item.conceptId);

              return (
                <details
                  key={item.conceptId}
                  open={isOpen}
                  onToggle={(e) =>
                    handleToggleItem(item.conceptId, e.currentTarget.open)
                  }
                  className="group rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated/60"
                >
                  <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-elevated [&::-webkit-details-marker]:hidden">
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 text-text-muted transition-transform ${
                        isOpen ? 'rotate-90' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 font-display text-sm font-bold text-text-primary">
                      {item.conceptTitle}
                    </span>
                    <span className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <Badge tone={meta.tone}>
                        {renderStatusIcon(item.status)}
                        <span>{meta.label}</span>
                      </Badge>
                      <Badge tone="neutral">
                        {item.confidence} confidence
                      </Badge>
                    </span>
                  </summary>

                  <div className="space-y-3 border-t border-border-subtle px-4 py-4 text-sm">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                        Reasoning
                      </p>
                      <p className="mt-1 leading-relaxed text-text-primary">
                        {item.reasoning}
                      </p>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      {item.whatStudentGotRight ? (
                        <div className="rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint p-3">
                          <p className="text-xs font-bold text-mint-ink">
                            What you got right
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-text-primary">
                            {item.whatStudentGotRight}
                          </p>
                        </div>
                      ) : null}

                      {item.whatIsMissingOrIncorrect ? (
                        <div
                          className={`rounded-[var(--radius-sm)] border p-3 ${
                            item.status === 'incorrect'
                              ? 'border-coral-border bg-surface-coral'
                              : 'border-amber-border bg-surface-amber'
                          }`}
                        >
                          <p
                            className={`text-xs font-bold ${
                              item.status === 'incorrect'
                                ? 'text-coral-ink'
                                : 'text-amber-ink'
                            }`}
                          >
                            {item.status === 'incorrect'
                              ? 'What was incorrect'
                              : 'What was missing'}
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-text-primary">
                            {item.whatIsMissingOrIncorrect}
                          </p>
                        </div>
                      ) : null}
                    </div>

                    {item.sourcePages.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <span className="text-xs font-medium text-text-muted">
                          Source pages:
                        </span>
                        {item.sourcePages.map((pageNum) => (
                          <Link
                            key={pageNum}
                            to={`/materials/${encodeURIComponent(session.materialId)}?page=${pageNum}`}
                            className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface px-2.5 py-0.5 text-xs font-medium text-text-primary transition-colors hover:border-violet-border hover:bg-surface-violet hover:text-violet-ink"
                          >
                            <BookOpen className="h-3 w-3" aria-hidden="true" />
                            <span>Page {pageNum}</span>
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </details>
              );
            })
          )}
        </section>
      </Card>

      {/* E. Feedback & Actionable Improvement */}
      <div className="grid gap-5 md:grid-cols-3">
        <Card className="border-mint-border bg-surface-mint/60 p-5">
          <div className="flex items-center gap-2 text-mint-ink">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-text-primary">
              Strengths
            </h3>
          </div>
          {evaluation.strengths.length > 0 ? (
            <ul className="mt-3 list-disc space-y-2 pl-4 text-xs leading-relaxed text-text-primary">
              {evaluation.strengths.map((s, idx) => (
                <li key={idx}>{s}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-text-muted">
              No specific strengths were highlighted for this attempt.
            </p>
          )}
        </Card>

        <Card className="border-coral-border bg-surface-coral/60 p-5">
          <div className="flex items-center gap-2 text-coral-ink">
            <Target className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-text-primary">
              Knowledge Gaps
            </h3>
          </div>
          {evaluation.knowledgeGaps.length > 0 ? (
            <ul className="mt-3 list-disc space-y-2 pl-4 text-xs leading-relaxed text-text-primary">
              {evaluation.knowledgeGaps.map((g, idx) => (
                <li key={idx}>{g}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-text-muted">
              No major knowledge gaps identified in this explanation.
            </p>
          )}
        </Card>

        <Card className="border-amber-border bg-surface-amber/60 p-5">
          <div className="flex items-center gap-2 text-amber-ink">
            <Lightbulb className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-text-primary">
              Next Improvements
            </h3>
          </div>
          {evaluation.improvementSuggestions.length > 0 ? (
            <ul className="mt-3 list-disc space-y-2 pl-4 text-xs leading-relaxed text-text-primary">
              {evaluation.improvementSuggestions.map((tip, idx) => (
                <li key={idx}>{tip}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-xs text-text-muted">
              Try explaining this topic again later to reinforce recall.
            </p>
          )}
        </Card>
      </div>

      {/* Uncertain Claims (only when present) */}
      {evaluation.uncertainClaims.length > 0 ? (
        <Card className="border-blue-border bg-surface-blue p-5">
          <div className="flex items-center gap-2 text-blue-ink">
            <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <h3 className="font-display text-sm font-bold text-text-primary">
              Claims Not Verifiable From Material
            </h3>
          </div>
          <p className="mt-1 text-xs text-text-secondary">
            The source material did not contain enough evidence to confirm or
            refute these points:
          </p>
          <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-text-primary">
            {evaluation.uncertainClaims.map((claim, idx) => (
              <li key={idx}>{claim}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {/* Submitted Explanation Reference */}
      {session.explanationText ? (
        <Card className="p-5 sm:p-6">
          <h3 className="font-display text-sm font-bold text-text-primary">
            Your Submitted Explanation
          </h3>
          <p className="mt-2.5 whitespace-pre-wrap text-sm leading-relaxed text-text-secondary">
            {session.explanationText}
          </p>
        </Card>
      ) : null}

      {/* Continue Learning Actions */}
      <Card className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-text-primary">
              Continue Learning
            </h3>
            <p className="mt-0.5 text-xs text-text-secondary">
              Review the source pages for your gaps, then start a fresh recall
              session to test your progress.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {returnDestination ? (
              <Link
                to={returnDestination.url}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border px-3.5 py-2 text-xs font-semibold transition-colors hover:opacity-90 ${
                  returnDestination.kind === 'palace'
                    ? 'border-mint-border bg-surface-mint text-mint-ink'
                    : 'border-violet-border bg-surface-violet text-violet-ink'
                }`}
              >
                {returnDestination.kind === 'palace' ? (
                  <Compass className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <CalendarClock className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{returnDestination.label}</span>
              </Link>
            ) : null}

            {firstWeakConceptWithPage ? (
              <Link
                to={`/materials/${encodeURIComponent(session.materialId)}?page=${firstWeakConceptWithPage.sourcePages[0]}`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border border-amber-border bg-surface-amber px-3.5 py-2 text-xs font-semibold text-amber-ink transition-colors hover:opacity-90"
              >
                <BookOpen className="h-4 w-4" aria-hidden="true" />
                <span>
                  Review {firstWeakConceptWithPage.conceptTitle} (p.{' '}
                  {firstWeakConceptWithPage.sourcePages[0]})
                </span>
              </Link>
            ) : null}

            <Link
              to={`/materials/${encodeURIComponent(session.materialId)}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3.5 py-2 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-elevated"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>Review Material</span>
            </Link>

            <Button
              variant="primary"
              size="sm"
              disabled={isStartingAnother}
              onClick={onStartAnotherSession}
            >
              {isStartingAnother ? (
                <>
                  <Loader2
                    className="h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Starting…</span>
                </>
              ) : (
                <>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>Start Another Session</span>
                </>
              )}
            </Button>
          </div>
        </div>

        {startAnotherError ? (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-xs text-coral-ink"
          >
            {startAnotherError}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
