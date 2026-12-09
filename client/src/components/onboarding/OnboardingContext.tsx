import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation } from 'react-router';
import {
  getOnboarding,
  updateOnboarding,
  type OnboardingMilestoneKey,
  type UpdateOnboardingPayload,
  type UserOnboardingState,
} from '../../services/onboarding.service';
import {
  resolveActiveGuideStep,
  type GuideCardModel,
} from './actionGuideSteps';

const LazyWelcomeModal = lazy(() => import('./WelcomeModal'));
const LazyContextualGuidePopover = lazy(
  () => import('./ContextualGuidePopover'),
);

const PAUSE_STORAGE_KEY = 'gaptera:onboarding-guide-paused';

export type OnboardingActionEvent =
  | 'material_uploaded'
  | 'structure_completed'
  | 'feynman_evaluated'
  | 'palace_assigned'
  | 'subject_created'
  | 'revision_practice_started'
  | 'revision_completed';

interface OnboardingContextValue {
  onboarding: UserOnboardingState | null;
  isLoading: boolean;
  isGuideActive: boolean;
  isPaused: boolean;
  startTour: () => Promise<void>;
  skipOnboarding: () => Promise<void>;
  pauseGuide: () => void;
  resumeGuide: () => void;
  finishTour: () => Promise<void>;
  replayTour: () => Promise<void>;
  refreshOnboarding: () => Promise<void>;
  notifyAction: (event: OnboardingActionEvent) => void;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

function readPausedFlag(): boolean {
  try {
    return sessionStorage.getItem(PAUSE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writePausedFlag(paused: boolean): void {
  try {
    if (paused) {
      sessionStorage.setItem(PAUSE_STORAGE_KEY, '1');
    } else {
      sessionStorage.removeItem(PAUSE_STORAGE_KEY);
    }
  } catch {
    // Ignore storage restrictions
  }
}

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [onboarding, setOnboarding] = useState<UserOnboardingState | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(true);
  const [welcomeDismissedLocally, setWelcomeDismissedLocally] = useState(false);
  const [isPaused, setIsPaused] = useState<boolean>(() => readPausedFlag());
  const [showEvaluationFeedback, setShowEvaluationFeedback] = useState(false);
  const [showCompletionCard, setShowCompletionCard] = useState(false);
  const [subjectsStepDone, setSubjectsStepDone] = useState(false);
  const [revisionStepDone, setRevisionStepDone] = useState(false);
  const [replayActive, setReplayActive] = useState(false);
  const [replayCompletedStages, setReplayCompletedStages] = useState<
    OnboardingMilestoneKey[]
  >([]);

  const syncSeqRef = useRef(0);
  const location = useLocation();

  const refreshOnboarding = useCallback(async () => {
    const seq = ++syncSeqRef.current;
    try {
      const res = await getOnboarding();
      if (seq === syncSeqRef.current) {
        setOnboarding(res.onboarding);
      }
    } catch {
      // Fail gracefully — never block normal application usage
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshOnboarding();
  }, [refreshOnboarding]);

  const applyPatch = useCallback(
    async (
      payload: UpdateOnboardingPayload,
      optimistic?: (prev: UserOnboardingState) => UserOnboardingState,
    ) => {
      const seq = ++syncSeqRef.current;
      if (optimistic) {
        setOnboarding((prev) => (prev ? optimistic(prev) : prev));
      }
      try {
        const res = await updateOnboarding(payload);
        if (seq === syncSeqRef.current) {
          setOnboarding(res.onboarding);
        }
      } catch {
        // Keep optimistic UI state so the user is never trapped
      }
    },
    [],
  );

  const startTour = useCallback(async () => {
    setWelcomeDismissedLocally(true);
    setIsPaused(false);
    writePausedFlag(false);
    setShowCompletionCard(false);
    setSubjectsStepDone(false);
    setRevisionStepDone(false);
    setReplayActive(false);
    await applyPatch(
      { tutorialStatus: 'in_progress', currentStep: 0 },
      (prev) => ({
        ...prev,
        tutorialStatus: 'in_progress',
        currentStep: 0,
      }),
    );
  }, [applyPatch]);

  const skipOnboarding = useCallback(async () => {
    setWelcomeDismissedLocally(true);
    setIsPaused(false);
    writePausedFlag(false);
    setShowEvaluationFeedback(false);
    setShowCompletionCard(false);
    setReplayActive(false);
    await applyPatch(
      { tutorialStatus: 'skipped' },
      (prev) => ({
        ...prev,
        tutorialStatus: 'skipped',
      }),
    );
  }, [applyPatch]);

  const pauseGuide = useCallback(() => {
    setIsPaused(true);
    writePausedFlag(true);
  }, []);

  const resumeGuide = useCallback(() => {
    setIsPaused(false);
    writePausedFlag(false);
  }, []);

  const finishTour = useCallback(async () => {
    setWelcomeDismissedLocally(true);
    setShowEvaluationFeedback(false);
    setReplayActive(false);
    setShowCompletionCard(true);
    await applyPatch(
      { tutorialStatus: 'completed' },
      (prev) => ({
        ...prev,
        tutorialStatus: 'completed',
        tutorialCompletedAt:
          prev.tutorialCompletedAt ?? new Date().toISOString(),
      }),
    );
  }, [applyPatch]);

  const replayTour = useCallback(async () => {
    setWelcomeDismissedLocally(true);
    setIsPaused(false);
    writePausedFlag(false);
    setShowEvaluationFeedback(false);
    setShowCompletionCard(false);
    setSubjectsStepDone(false);
    setRevisionStepDone(false);
    setReplayActive(true);
    setReplayCompletedStages([]);
    await applyPatch(
      { replayTutorial: true },
      (prev) => ({
        ...prev,
        tutorialStatus: 'in_progress',
        currentStep: 0,
      }),
    );
  }, [applyPatch]);

  const notifyAction = useCallback(
    (event: OnboardingActionEvent) => {
      if (event === 'material_uploaded') {
        setReplayCompletedStages((prev) =>
          prev.includes('upload_material')
            ? prev
            : [...prev, 'upload_material'],
        );
      } else if (event === 'structure_completed') {
        setReplayCompletedStages((prev) =>
          prev.includes('generate_structure')
            ? prev
            : [...prev, 'generate_structure'],
        );
      } else if (event === 'feynman_evaluated') {
        setReplayCompletedStages((prev) =>
          prev.includes('complete_feynman_session')
            ? prev
            : [...prev, 'complete_feynman_session'],
        );
        if (onboarding?.tutorialStatus === 'in_progress' && !isPaused) {
          setShowEvaluationFeedback(true);
        }
      } else if (event === 'palace_assigned') {
        setReplayCompletedStages((prev) =>
          prev.includes('assign_palace_concept')
            ? prev
            : [...prev, 'assign_palace_concept'],
        );
      } else if (event === 'subject_created') {
        setSubjectsStepDone(true);
      } else if (event === 'revision_practice_started') {
        setRevisionStepDone(true);
      } else if (event === 'revision_completed') {
        setRevisionStepDone(true);
        setReplayCompletedStages((prev) =>
          prev.includes('complete_revision_session')
            ? prev
            : [...prev, 'complete_revision_session'],
        );
      }

      // Sync actual persisted milestones from server
      void refreshOnboarding();
    },
    [finishTour, isPaused, onboarding?.tutorialStatus, refreshOnboarding],
  );

  const handlePrimaryAction = useCallback(
    (kind: NonNullable<GuideCardModel['primaryAction']>['kind']) => {
      if (kind === 'continue_feedback') {
        setShowEvaluationFeedback(false);
      } else if (kind === 'continue_subjects') {
        setSubjectsStepDone(true);
      } else if (kind === 'continue_revision') {
        setRevisionStepDone(true);
      } else if (kind === 'finish_guide') {
        void finishTour();
      } else if (kind === 'dismiss_complete') {
        setShowCompletionCard(false);
      }
    },
    [finishTour],
  );

  const showWelcomeModal =
    !isLoading &&
    !welcomeDismissedLocally &&
    onboarding?.tutorialStatus === 'not_started' &&
    location.pathname === '/';

  const isGuideActive =
    !isLoading &&
    (onboarding?.tutorialStatus === 'in_progress' || showCompletionCard);

  const activeStep = useMemo(() => {
    if (!isGuideActive || (isPaused && !showCompletionCard)) {
      return null;
    }
    return resolveActiveGuideStep({
      completedMilestones: onboarding?.completedMilestones ?? [],
      pathname: location.pathname,
      showEvaluationFeedback,
      showCompletionCard,
      subjectsStepDone,
      revisionStepDone,
      replayActive,
      replayCompletedStages,
    });
  }, [
    isGuideActive,
    isPaused,
    showCompletionCard,
    subjectsStepDone,
    revisionStepDone,
    onboarding?.completedMilestones,
    location.pathname,
    showEvaluationFeedback,
    replayActive,
    replayCompletedStages,
  ]);

  const value = useMemo<OnboardingContextValue>(
    () => ({
      onboarding,
      isLoading,
      isGuideActive,
      isPaused,
      startTour,
      skipOnboarding,
      pauseGuide,
      resumeGuide,
      finishTour,
      replayTour,
      refreshOnboarding,
      notifyAction,
    }),
    [
      onboarding,
      isLoading,
      isGuideActive,
      isPaused,
      startTour,
      skipOnboarding,
      pauseGuide,
      resumeGuide,
      finishTour,
      replayTour,
      refreshOnboarding,
      notifyAction,
    ],
  );

  return (
    <OnboardingContext.Provider value={value}>
      {children}

      {showWelcomeModal && (
        <Suspense fallback={null}>
          <LazyWelcomeModal
            onStartTour={() => void startTour()}
            onSkip={() => void skipOnboarding()}
          />
        </Suspense>
      )}

      {activeStep && (
        <Suspense fallback={null}>
          <LazyContextualGuidePopover
            step={activeStep}
            onPrimaryAction={handlePrimaryAction}
            onPause={pauseGuide}
            onSkip={() => void skipOnboarding()}
          />
        </Suspense>
      )}
    </OnboardingContext.Provider>
  );
}

export function useOnboarding(): OnboardingContextValue {
  const ctx = useContext(OnboardingContext);
  if (!ctx) {
    throw new Error('useOnboarding must be used within an OnboardingProvider');
  }
  return ctx;
}
