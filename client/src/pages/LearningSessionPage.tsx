import {
  AlertCircle,
  ArrowLeft,
  Brain,
  CalendarClock,
  Compass,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { EvaluationResultsView } from '../components/learning/EvaluationResultsView';
import { VoiceExplanationControls } from '../components/learning/VoiceExplanationControls';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import {
  createLearningSession,
  getLearningSession,
  getMaterialStructure,
  submitLearningExplanation,
} from '../services/learning.service';
import { getMaterial } from '../services/material.service';
import type { PublicLearningSession } from '../types/learning';
import type { PublicMaterial } from '../types/material';
import {
  clearLearningDraft,
  loadLearningDraft,
  MAX_EXPLANATION_LENGTH,
  MIN_EXPLANATION_LENGTH,
  saveLearningDraft,
} from '../utils/learningDraftStorage';

function getSessionHeading(session: PublicLearningSession): string {
  if (session.scopeType === 'concept' && session.conceptTargets.length > 0) {
    return session.conceptTargets[0].title;
  }
  return session.topicTitle;
}

function getStatusBadge(status: PublicLearningSession['status']): {
  label: string;
  tone: 'amber' | 'blue' | 'mint' | 'coral';
} {
  switch (status) {
    case 'in_progress':
      return { label: 'In progress', tone: 'amber' };
    case 'evaluating':
      return { label: 'Evaluating', tone: 'blue' };
    case 'completed':
      return { label: 'Completed', tone: 'mint' };
    case 'failed':
      return { label: 'Failed', tone: 'coral' };
  }
}

export function LearningSessionPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { notifyAction } = useOnboarding();

  const rawReturnTo = searchParams.get('returnTo');
  const validatedReturnTarget = (() => {
    if (!rawReturnTo || rawReturnTo.startsWith('//')) return null;
    if (rawReturnTo.startsWith('/memory-palace/')) {
      return { url: rawReturnTo, label: 'Return to Memory Palace', kind: 'palace' as const };
    }
    if (rawReturnTo.startsWith('/subjects/')) {
      const isPalaceReturn = rawReturnTo.includes('tab=palace');
      return {
        url: rawReturnTo,
        label: isPalaceReturn ? 'Return to Subject Palace' : 'Return to Subject',
        kind: isPalaceReturn ? ('palace' as const) : ('revision' as const),
      };
    }
    if (rawReturnTo === '/revision' || rawReturnTo.startsWith('/revision?')) {
      return { url: rawReturnTo, label: 'Return to Revision', kind: 'revision' as const };
    }
    if (rawReturnTo === '/progress') {
      return { url: rawReturnTo, label: 'Return to Progress', kind: 'progress' as const };
    }
    if (rawReturnTo === '/') {
      return { url: rawReturnTo, label: 'Return to Dashboard', kind: 'dashboard' as const };
    }
    return null;
  })();

  const textareaId = useId();
  const hintId = useId();
  const errorId = useId();

  const [session, setSession] = useState<PublicLearningSession | null>(null);
  const [material, setMaterial] = useState<PublicMaterial | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    message: string;
    isNotFound: boolean;
  } | null>(null);

  const [explanation, setExplanation] = useState('');
  const [hasInteracted, setHasInteracted] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [isStartingAnother, setIsStartingAnother] = useState(false);
  const [startAnotherError, setStartAnotherError] = useState<string | null>(
    null,
  );

  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useDocumentTitle(
    session ? `${getSessionHeading(session)} · Learn` : 'Learning Session',
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadSession = useCallback(async () => {
    if (!sessionId) {
      setIsLoading(false);
      setSession(null);
      setLoadError({
        message: 'No learning session identifier was provided.',
        isNotFound: true,
      });
      return;
    }

    const reqSeq = ++requestSeqRef.current;
    setIsLoading(true);
    setLoadError(null);

    try {
      const { session: loaded } = await getLearningSession(sessionId);
      if (!isMountedRef.current || reqSeq !== requestSeqRef.current) {
        return;
      }
      setSession(loaded);

      // Hydrate local draft for in-progress sessions scoped to user + session
      if (loaded.status === 'in_progress') {
        const draft = user?.id ? loadLearningDraft(user.id, loaded.id) : '';
        setExplanation(draft);
      } else {
        setExplanation(loaded.explanationText ?? '');
        if (user?.id) {
          clearLearningDraft(user.id, loaded.id);
        }
      }

      // Best-effort fetch of parent material title & active generation version
      try {
        const { material: mat } = await getMaterial(loaded.materialId);
        if (isMountedRef.current && reqSeq === requestSeqRef.current) {
          setMaterial(mat);
        }
      } catch {
        // Historical sessions remain usable even if material metadata fetch fails.
      }
    } catch (error) {
      if (!isMountedRef.current || reqSeq !== requestSeqRef.current) {
        return;
      }
      const isNotFound =
        error instanceof ApiError &&
        (error.status === 404 || error.status === 400);
      setSession(null);
      setLoadError({
        message: isNotFound
          ? 'This learning session could not be found or you do not have access to it.'
          : error instanceof Error
            ? error.message
            : 'Unable to load this learning session right now.',
        isNotFound,
      });
    } finally {
      if (isMountedRef.current && reqSeq === requestSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [sessionId, user?.id]);

  useEffect(() => {
    setSubmitError(null);
    setStartAnotherError(null);
    setHasInteracted(false);
    setSubmitAttempted(false);
    void loadSession();
  }, [loadSession]);

  const trimmedLength = explanation.trim().length;
  const validationMessage =
    trimmedLength === 0
      ? 'Please write your explanation before submitting.'
      : trimmedLength < MIN_EXPLANATION_LENGTH
        ? `Write at least ${MIN_EXPLANATION_LENGTH} characters (${MIN_EXPLANATION_LENGTH - trimmedLength} more needed).`
        : trimmedLength > MAX_EXPLANATION_LENGTH
          ? `Explanation cannot exceed ${MAX_EXPLANATION_LENGTH.toLocaleString()} characters.`
          : null;

  const showValidationError =
    (hasInteracted || submitAttempted) && validationMessage !== null;

  const handleExplanationChange = (value: string) => {
    setExplanation(value);
    setSubmitError(null);
    if (session?.status === 'in_progress' && user?.id) {
      saveLearningDraft(user.id, session.id, value);
    }
  };

  const handleAppendTranscript = (finalText: string) => {
    setExplanation((prev) => {
      const separator = prev.trim().length > 0 ? ' ' : '';
      const next = `${prev.trimEnd()}${separator}${finalText}`.slice(
        0,
        MAX_EXPLANATION_LENGTH,
      );
      if (session?.status === 'in_progress' && user?.id) {
        saveLearningDraft(user.id, session.id, next);
      }
      return next;
    });
    setSubmitError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!session || session.status !== 'in_progress' || isSubmitting) {
      return;
    }

    setSubmitAttempted(true);
    if (validationMessage !== null) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const response = await submitLearningExplanation(
        session.id,
        explanation.trim(),
      );
      if (!isMountedRef.current) {
        return;
      }
      if (user?.id) {
        clearLearningDraft(user.id, session.id);
      }
      setSession(response.session);
      if (response.session.status === 'completed') {
        notifyAction(
          validatedReturnTarget?.kind === 'revision'
            ? 'revision_completed'
            : 'feynman_evaluated',
        );
      }
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }

      // If the submission outcome is uncertain (network failure, timeout, 5xx),
      // check the persisted session state instead of auto-resubmitting.
      const isUncertainOutcome =
        error instanceof ApiError &&
        (error.isNetworkError || error.status === 504 || error.status >= 500);

      if (isUncertainOutcome) {
        try {
          const { session: latest } = await getLearningSession(session.id);
          if (!isMountedRef.current) {
            return;
          }
          setSession(latest);
          if (latest.status !== 'in_progress' && user?.id) {
            clearLearningDraft(user.id, session.id);
          }
          if (latest.status === 'completed') {
            return;
          }
          if (latest.status === 'evaluating') {
            setSubmitError(
              'Your explanation was received and is still being evaluated. Refresh status in a moment.',
            );
            return;
          }
          if (latest.status === 'failed') {
            setSubmitError(
              latest.errorMessage ??
                'Evaluation failed. You can start a new session below.',
            );
            return;
          }
        } catch {
          // Fall through to showing the original error safely.
        }
      }

      if (error instanceof ApiError && error.status === 409) {
        // Refresh to show the latest persisted status (e.g., already submitted)
        void loadSession();
      }

      setSubmitError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to submit your explanation right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsSubmitting(false);
      }
    }
  };

  /**
   * Starts a brand-new learning session for the same scope. If the material was
   * restructured to a newer generation, resolves an unambiguous match in the
   * current structure instead of blindly submitting purged concept/topic IDs.
   */
  const handleStartAnotherSession = async () => {
    if (!session || isStartingAnother) {
      return;
    }

    setIsStartingAnother(true);
    setStartAnotherError(null);

    try {
      let targetPayload: { topicId?: string; conceptId?: string } | null = null;

      const latestMaterial =
        material ?? (await getMaterial(session.materialId)).material;
      const currentVersion = latestMaterial.activeStructuringVersion ?? 0;

      if (
        latestMaterial.structuringStatus === 'ready' &&
        currentVersion === session.generationVersion
      ) {
        targetPayload =
          session.scopeType === 'concept' &&
          session.selectedConceptIds.length > 0
            ? {
                topicId: session.topicId,
                conceptId: session.selectedConceptIds[0],
              }
            : { topicId: session.topicId };
      } else if (
        latestMaterial.structuringStatus === 'ready' &&
        currentVersion > 0
      ) {
        const currentStructure = await getMaterialStructure(
          session.materialId,
          false,
        );

        if (
          session.scopeType === 'concept' &&
          session.conceptTargets.length > 0
        ) {
          const targetSlug = session.conceptTargets[0].slug.toLowerCase();
          const matches: Array<{ topicId: string; conceptId: string }> = [];
          for (const t of currentStructure.topics) {
            const allConcepts = [
              ...t.directConcepts,
              ...t.subtopics.flatMap((s) => s.concepts),
            ];
            for (const c of allConcepts) {
              if (c.slug.toLowerCase() === targetSlug) {
                matches.push({ topicId: t.id, conceptId: c.id });
              }
            }
          }
          if (matches.length === 1) {
            targetPayload = matches[0];
          }
        } else {
          const targetTopicTitle = session.topicTitle.trim().toLowerCase();
          const matchingTopics = currentStructure.topics.filter(
            (t) => t.title.trim().toLowerCase() === targetTopicTitle,
          );
          if (matchingTopics.length === 1) {
            targetPayload = { topicId: matchingTopics[0].id };
          }
        }
      }

      if (!targetPayload) {
        // Could not unambiguously match purged scope -> return student to current picker
        navigate(`/materials/${encodeURIComponent(session.materialId)}#learning`);
        return;
      }

      const { session: nextSession } = await createLearningSession(
        session.materialId,
        targetPayload,
      );
      if (!isMountedRef.current) {
        return;
      }
      navigate(
        validatedReturnTarget
          ? `/learn/session/${encodeURIComponent(nextSession.id)}?returnTo=${encodeURIComponent(validatedReturnTarget.url)}`
          : `/learn/session/${encodeURIComponent(nextSession.id)}`,
      );
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      setStartAnotherError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to start a new session right now. Please choose a scope on the material page.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsStartingAnother(false);
      }
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Back navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to={
            validatedReturnTarget?.url ??
            (session
              ? `/materials/${encodeURIComponent(session.materialId)}`
              : '/materials')
          }
          className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary"
        >
          {validatedReturnTarget?.kind === 'palace' ? (
            <>
              <Compass className="h-4 w-4 text-mint-ink" aria-hidden="true" />
              <span>{validatedReturnTarget.label}</span>
            </>
          ) : validatedReturnTarget?.kind === 'revision' ? (
            <>
              <CalendarClock className="h-4 w-4 text-violet-ink" aria-hidden="true" />
              <span>{validatedReturnTarget.label}</span>
            </>
          ) : validatedReturnTarget ? (
            <>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>{validatedReturnTarget.label}</span>
            </>
          ) : (
            <>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              <span>
                {material?.originalFileName
                  ? `Back to ${material.originalFileName}`
                  : 'Back to Material'}
              </span>
            </>
          )}
        </Link>
      </div>

      {isLoading ? (
        <Card aria-busy="true" className="p-6 sm:p-8">
          <p className="text-sm font-medium text-text-secondary">
            Loading learning session…
          </p>
          <div className="mt-4 h-7 w-2/3 animate-pulse rounded bg-surface-subtle" />
          <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
          <div className="mt-6 h-36 w-full animate-pulse rounded bg-surface-subtle" />
        </Card>
      ) : loadError || !session ? (
        <Card className="border-coral-border bg-surface-coral p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-coral-ink"
                aria-hidden="true"
              />
              <div>
                <h1 className="font-display text-lg font-bold text-text-primary">
                  {loadError?.isNotFound
                    ? 'Learning session not found'
                    : 'Could not load learning session'}
                </h1>
                <p className="mt-1 text-sm text-coral-ink">
                  {loadError?.message ??
                    'Unable to load the requested learning session.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!loadError?.isNotFound ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadSession()}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Try again</span>
                </Button>
              ) : null}
              <Link
                to="/materials"
                className="inline-flex min-h-8 items-center justify-center rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:bg-surface-elevated"
              >
                Return to Materials
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <>
          {/* Workspace Header */}
          <Card className="p-5 sm:p-6">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-violet-border bg-surface-violet text-violet-ink">
                    <Brain className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <Badge
                    tone={session.scopeType === 'concept' ? 'blue' : 'violet'}
                  >
                    {session.scopeType === 'concept'
                      ? 'Concept Session'
                      : 'Topic Session'}
                  </Badge>
                  <Badge tone={getStatusBadge(session.status).tone}>
                    {getStatusBadge(session.status).label}
                  </Badge>
                  <Badge tone="neutral">v{session.generationVersion}</Badge>
                </div>

                <h1 className="font-display mt-3 text-xl font-extrabold tracking-tight text-text-primary sm:text-2xl">
                  {getSessionHeading(session)}
                </h1>

                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
                  {material?.originalFileName ? (
                    <span>Material: {material.originalFileName}</span>
                  ) : null}
                  {session.scopeType === 'concept' ? (
                    <span>Topic: {session.topicTitle}</span>
                  ) : (
                    <span>
                      {session.conceptTargets.length}{' '}
                      {session.conceptTargets.length === 1
                        ? 'concept'
                        : 'concepts'}{' '}
                      in scope
                    </span>
                  )}
                </div>
              </div>
            </div>
          </Card>

          {/* Evaluating State */}
          {isSubmitting || session.status === 'evaluating' ? (
            <Card
              role="status"
              aria-live="polite"
              aria-busy="true"
              className="border-blue-border bg-surface-blue p-8 text-center"
            >
              <Loader2
                className="mx-auto h-9 w-9 animate-spin text-blue-ink"
                aria-hidden="true"
              />
              <h2 className="font-display mt-4 text-lg font-bold text-text-primary">
                Evaluating your explanation…
              </h2>
              <p className="mx-auto mt-2 max-w-[52ch] text-sm leading-relaxed text-text-secondary">
                Comparing your explanation against the structured concepts,
                relationships, and visual context for this session. Please stay
                on this page until the evaluation finishes.
              </p>
              {!isSubmitting && session.status === 'evaluating' ? (
                <div className="mt-5">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void loadSession()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh status</span>
                  </Button>
                </div>
              ) : null}
            </Card>
          ) : session.status === 'completed' && session.evaluation ? (
            <div data-tour-id="feynman-evaluation-feedback">
              <EvaluationResultsView
                session={session}
                evaluation={session.evaluation}
                isStartingAnother={isStartingAnother}
                startAnotherError={startAnotherError}
                onStartAnotherSession={() => void handleStartAnotherSession()}
                returnDestination={validatedReturnTarget}
              />
            </div>
          ) : session.status === 'failed' ? (
            <Card className="border-coral-border bg-surface-coral p-6 sm:p-8">
              <div className="flex items-start gap-3">
                <AlertCircle
                  className="mt-0.5 h-5 w-5 shrink-0 text-coral-ink"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-lg font-bold text-text-primary">
                    Evaluation could not be completed
                  </h2>
                  <p className="mt-1.5 text-sm text-coral-ink">
                    {session.errorMessage ??
                      'Something went wrong while evaluating this explanation.'}
                  </p>

                  {session.explanationText ? (
                    <div className="mt-4 rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-3.5">
                      <p className="text-xs font-semibold text-text-muted">
                        Your submitted explanation
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-text-secondary">
                        {session.explanationText}
                      </p>
                    </div>
                  ) : null}

                  <div className="mt-5 flex flex-wrap items-center gap-2.5">
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={isStartingAnother}
                      onClick={() => void handleStartAnotherSession()}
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
                          <span>Start a New Session</span>
                        </>
                      )}
                    </Button>

                    <Link
                      to={`/materials/${encodeURIComponent(session.materialId)}`}
                      className="inline-flex min-h-8 items-center justify-center rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-elevated"
                    >
                      Back to Material
                    </Link>
                  </div>

                  {startAnotherError ? (
                    <p role="alert" className="mt-3 text-xs text-coral-ink">
                      {startAnotherError}
                    </p>
                  ) : null}
                </div>
              </div>
            </Card>
          ) : (
            /* Active Explanation Workspace (status === 'in_progress') */
            <div className="space-y-5">
              {/* Session Instructions */}
              <Card className="border-amber-border bg-surface-amber/70 p-5 sm:p-6">
                <p className="text-xs font-bold uppercase tracking-wider text-amber-ink">
                  Feynman Recall Prompt
                </p>
                <p className="mt-1.5 text-base font-medium leading-relaxed text-text-primary">
                  {session.promptInstruction}
                </p>
                <ul className="mt-3 grid gap-1.5 text-xs text-text-secondary sm:grid-cols-2">
                  <li>• Explain in your own words without looking at the source.</li>
                  <li>• Focus on how and why the ideas work.</li>
                  <li>• Describe how concepts connect to each other.</li>
                  <li>• Do not worry about memorizing exact textbook terms.</li>
                </ul>
              </Card>

              {/* Focused Explanation Editor (Typed + Optional Browser Voice) */}
              <Card className="space-y-4 p-5 sm:p-6">
                <VoiceExplanationControls
                  disabled={isSubmitting}
                  onAppendFinalTranscript={handleAppendTranscript}
                />

                <form onSubmit={(e) => void handleSubmit(e)} noValidate>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <label
                      htmlFor={textareaId}
                      className="font-display text-sm font-bold text-text-primary"
                    >
                      Your Explanation
                    </label>
                    <span
                      id={hintId}
                      className="text-xs tabular-nums text-text-muted"
                    >
                      {trimmedLength.toLocaleString()} /{' '}
                      {MAX_EXPLANATION_LENGTH.toLocaleString()} characters (min{' '}
                      {MIN_EXPLANATION_LENGTH})
                    </span>
                  </div>

                  <textarea
                    id={textareaId}
                    data-tour-id="feynman-explanation-input"
                    name="explanation"
                    rows={10}
                    required
                    minLength={MIN_EXPLANATION_LENGTH}
                    maxLength={MAX_EXPLANATION_LENGTH}
                    value={explanation}
                    onChange={(e) => handleExplanationChange(e.target.value)}
                    onBlur={() => setHasInteracted(true)}
                    aria-invalid={showValidationError ? 'true' : 'false'}
                    aria-describedby={
                      showValidationError ? `${hintId} ${errorId}` : hintId
                    }
                    placeholder="Start explaining the core ideas from memory as if you were teaching them to a friend…"
                    className={`mt-2.5 block w-full resize-y rounded-[var(--radius-md)] border bg-surface px-4 py-3.5 text-[15px] leading-7 text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 ${
                      showValidationError
                        ? 'border-coral bg-surface-coral/30 focus:ring-coral'
                        : 'border-border-strong focus:border-violet focus:ring-violet/30'
                    }`}
                  />

                  {showValidationError ? (
                    <p
                      id={errorId}
                      className="mt-2 flex items-center gap-1.5 text-xs font-medium text-coral-ink"
                    >
                      <AlertCircle
                        className="h-3.5 w-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{validationMessage}</span>
                    </p>
                  ) : null}

                  {submitError ? (
                    <div
                      role="alert"
                      className="mt-3 flex items-start gap-2 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-xs text-coral-ink"
                    >
                      <AlertCircle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <span>{submitError}</span>
                    </div>
                  ) : null}

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-xs text-text-muted">
                      Your draft is saved locally in this browser until you
                      submit.
                    </p>

                    <Button
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={validationMessage !== null || isSubmitting}
                    >
                      <Send className="h-4 w-4" aria-hidden="true" />
                      <span>Submit Explanation</span>
                    </Button>
                  </div>
                </form>
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
}
