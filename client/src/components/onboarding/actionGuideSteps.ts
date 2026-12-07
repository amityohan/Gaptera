import type { OnboardingMilestoneKey } from '../../services/onboarding.service';

export interface GuideStepCopyVariant {
  title: string;
  description: string;
  actionHint?: string;
}

export interface GuideCardModel {
  id: string;
  stageNumber: number;
  totalStages: number;
  title: string;
  description: string;
  /** Ordered list of stable `data-tour-id` selectors to anchor against */
  targetSelectors: string[];
  /** Optional selector-specific copy overrides so sub-steps (e.g. Extract -> Structure, Select Room -> Pick Object -> Assign) adapt automatically */
  variantBySelector?: Record<string, GuideStepCopyVariant>;
  highlights?: Array<{ label: string; tone: 'mint' | 'amber' | 'coral' | 'blue' }>;
  /**
   * Informational or final steps expose an explicit Continue / Finish / Done button.
   * Pure action-driven steps omit this so progression happens from the real user action.
   */
  primaryAction?: {
    label: string;
    kind: 'continue_feedback' | 'finish_guide' | 'dismiss_complete';
  };
  /** Small helper line below description when waiting on an app action */
  actionHint?: string;
}

export interface ResolveGuideInput {
  completedMilestones: readonly OnboardingMilestoneKey[];
  pathname: string;
  showEvaluationFeedback: boolean;
  showCompletionCard: boolean;
  /** True when user explicitly clicked "Replay guided tutorial" from Settings */
  replayActive: boolean;
  /** Tracks which stages have already been completed during an active replay */
  replayCompletedStages: readonly OnboardingMilestoneKey[];
}

const TOTAL_STAGES = 5;

function hasStage(
  input: ResolveGuideInput,
  key: OnboardingMilestoneKey,
): boolean {
  if (input.replayActive) {
    return input.replayCompletedStages.includes(key);
  }
  return input.completedMilestones.includes(key);
}

/**
 * Pure deterministic resolver for Gaptera's action-driven contextual walkthrough.
 * Automatically skips milestones the user has already genuinely completed,
 * and adapts the anchored target to the user's current route.
 */
export function resolveActiveGuideStep(
  input: ResolveGuideInput,
): GuideCardModel | null {
  if (input.showCompletionCard) {
    return {
      id: 'guide-complete',
      stageNumber: TOTAL_STAGES,
      totalStages: TOTAL_STAGES,
      title: "You're all set!",
      description:
        'You have walked through Gaptera’s core active-learning loop. Keep explaining concepts in your own words and revisiting due revisions.',
      targetSelectors: [],
      primaryAction: {
        label: 'Done',
        kind: 'dismiss_complete',
      },
    };
  }

  // Informational step shown immediately after a successful Feynman evaluation
  if (input.showEvaluationFeedback) {
    return {
      id: 'evaluation-feedback',
      stageNumber: 3,
      totalStages: TOTAL_STAGES,
      title: 'Review your knowledge gaps',
      description:
        'Gaptera compares your explanation against the structured concepts so you can focus only on what needs another pass.',
      targetSelectors: ['[data-tour-id="feynman-evaluation-feedback"]'],
      highlights: [
        { label: 'Covered', tone: 'mint' },
        { label: 'Partial', tone: 'amber' },
        { label: 'Incorrect', tone: 'coral' },
        { label: 'Missing', tone: 'blue' },
      ],
      primaryAction: {
        label: 'Continue',
        kind: 'continue_feedback',
      },
    };
  }

  const path = input.pathname;
  const isMaterialsIndex = path === '/materials';
  const isMaterialDetail = path.startsWith('/materials/') && path.length > '/materials/'.length;
  const isLearningSession = path.startsWith('/learn/session/');
  const isPalaceIndex = path === '/memory-palace';
  const isPalaceRoom =
    path.startsWith('/memory-palace/') && path.length > '/memory-palace/'.length;
  const isRevisionPage = path === '/revision';

  // Stage 1: Upload first study material
  if (!hasStage(input, 'upload_material')) {
    if (isMaterialsIndex) {
      return {
        id: 'upload-pdf',
        stageNumber: 1,
        totalStages: TOTAL_STAGES,
        title: 'Upload your first study PDF',
        description:
          'Click Upload Material to add lecture slides, notes, or a chapter to your study library.',
        targetSelectors: ['[data-tour-id="materials-upload-btn"]'],
        actionHint: 'Advances automatically after upload succeeds',
      };
    }

    return {
      id: 'go-materials-upload',
      stageNumber: 1,
      totalStages: TOTAL_STAGES,
      title: 'Open My Materials',
      description:
        'Start by heading to My Materials so you can upload your first study PDF.',
      targetSelectors: [
        '[data-tour-id="nav-materials"]',
        '[data-tour-id="mobile-menu-trigger"]',
      ],
      actionHint: 'Click My Materials to continue',
    };
  }

  // Stage 2: Generate structured learning content
  if (!hasStage(input, 'generate_structure')) {
    if (isMaterialDetail) {
      return {
        id: 'structure-material',
        stageNumber: 2,
        totalStages: TOTAL_STAGES,
        title: 'Structure your PDF into concepts',
        description:
          'Run content structuring so Gaptera organizes this document into topics, subtopics, and concepts. You can browse freely while it processes.',
        targetSelectors: [
          '[data-tour-id="material-extract-btn"]',
          '[data-tour-id="material-structure-action-btn"]',
          '[data-tour-id="material-structure-btn"]',
        ],
        variantBySelector: {
          '[data-tour-id="material-extract-btn"]': {
            title: 'Extract text from your PDF',
            description:
              'Click Extract Text first so Gaptera can read your PDF pages before structuring them into topics and concepts.',
            actionHint: 'Click Extract Text to continue',
          },
          '[data-tour-id="material-structure-action-btn"]': {
            title: 'Generate structured concepts',
            description:
              'Click here to organize this PDF into topics, subtopics, and concepts. You can browse freely while it processes.',
            actionHint: 'Advances once structuring finishes',
          },
        },
        actionHint: 'Advances once structuring finishes',
      };
    }

    if (isMaterialsIndex) {
      return {
        id: 'open-uploaded-material',
        stageNumber: 2,
        totalStages: TOTAL_STAGES,
        title: 'Open your uploaded material',
        description:
          'Select your PDF to open its detail view and generate structured learning content.',
        targetSelectors: [
          '[data-tour-id="material-open-card"]',
          '[data-tour-id="materials-upload-btn"]',
        ],
        actionHint: 'Open a material to continue',
      };
    }

    return {
      id: 'go-materials-structure',
      stageNumber: 2,
      totalStages: TOTAL_STAGES,
      title: 'Structure your study material',
      description:
        'Open My Materials and select your PDF to extract topics and concepts.',
      targetSelectors: [
        '[data-tour-id="nav-materials"]',
        '[data-tour-id="mobile-menu-trigger"]',
      ],
      actionHint: 'Open My Materials to continue',
    };
  }

  // Stage 3: Complete first Feynman Active Recall session
  if (!hasStage(input, 'complete_feynman_session')) {
    if (isLearningSession) {
      return {
        id: 'feynman-explain',
        stageNumber: 3,
        totalStages: TOTAL_STAGES,
        title: 'Explain from memory',
        description:
          'Describe the concept in your own words without checking your notes, then submit for AI knowledge-gap feedback.',
        targetSelectors: [
          '[data-tour-id="feynman-explanation-input"]',
          '[data-tour-id="feynman-submit-btn"]',
        ],
        actionHint: 'Advances after evaluation completes',
      };
    }

    if (isMaterialDetail) {
      return {
        id: 'start-feynman',
        stageNumber: 3,
        totalStages: TOTAL_STAGES,
        title: 'Start a Feynman session',
        description:
          'Pick a topic or concept and practice explaining it from memory using Active Recall.',
        targetSelectors: [
          '[data-tour-id="feynman-start-learning-btn"]',
          '[data-tour-id="start-feynman-btn"]',
        ],
        variantBySelector: {
          '[data-tour-id="feynman-start-learning-btn"]': {
            title: 'Click Start Learning',
            description:
              'Choose a topic or concept above, then click Start Learning to explain it from memory in your own words.',
            actionHint: 'Click Start Learning to begin',
          },
          '[data-tour-id="start-feynman-btn"]': {
            title: 'Open Learn & Sessions',
            description:
              'Switch to the Learn & Sessions tab to choose a topic or concept and start Active Recall.',
            actionHint: 'Click Learn & Sessions to continue',
          },
        },
        actionHint: 'Start a session to continue',
      };
    }

    if (isMaterialsIndex) {
      return {
        id: 'open-material-for-feynman',
        stageNumber: 3,
        totalStages: TOTAL_STAGES,
        title: 'Practice Active Recall',
        description:
          'Open a structured material to launch your first Feynman explanation session.',
        targetSelectors: ['[data-tour-id="material-open-card"]'],
        actionHint: 'Open a structured material to continue',
      };
    }

    return {
      id: 'go-materials-feynman',
      stageNumber: 3,
      totalStages: TOTAL_STAGES,
      title: 'Try the Feynman Technique',
      description:
        'Head to My Materials, open a structured PDF, and explain a concept in your own words.',
      targetSelectors: [
        '[data-tour-id="nav-materials"]',
        '[data-tour-id="mobile-menu-trigger"]',
      ],
      actionHint: 'Open My Materials to continue',
    };
  }

  // Stage 4: Assign a concept in the 3D Memory Palace
  if (!hasStage(input, 'assign_palace_concept')) {
    if (isPalaceRoom) {
      return {
        id: 'palace-assign-concept',
        stageNumber: 4,
        totalStages: TOTAL_STAGES,
        title: 'Anchor a concept in 3D',
        description:
          'Select an object in the room and use this panel to link a concept with a personal memory cue for spatial recall.',
        targetSelectors: [
          '[data-tour-id="palace-select-room-btn"]',
          '[data-tour-id="palace-assign-form"]',
          '[data-tour-id="palace-assignment-panel"]',
        ],
        variantBySelector: {
          '[data-tour-id="palace-select-room-btn"]': {
            title: 'Choose a 3D room',
            description:
              'Pick Living Room, Bedroom, or Library as the spatial home for this topic’s concepts.',
            actionHint: 'Click a Select Room button to enter',
          },
          '[data-tour-id="palace-assign-form"]': {
            title: 'Assign a concept & memory cue',
            description:
              'Select a concept from the list, add a short personal memory association, and click Assign Concept to anchor it here.',
            actionHint: 'Advances after you save an assignment',
          },
          '[data-tour-id="palace-assignment-panel"]': {
            title: 'Select an object in the room',
            description:
              'Click any furniture item in the 3D room (or pick one from Room Objects) to attach a concept and memory cue to it.',
            actionHint: 'Pick an object to continue',
          },
        },
        actionHint: 'Advances after you save an assignment',
      };
    }

    if (isPalaceIndex) {
      return {
        id: 'palace-open-room',
        stageNumber: 4,
        totalStages: TOTAL_STAGES,
        title: 'Enter your 3D Memory Palace',
        description:
          'Open a structured material’s 3D room to customize landmarks and place concepts.',
        targetSelectors: ['[data-tour-id="palace-open-room-btn"]'],
        actionHint: 'Open a 3D room to continue',
      };
    }

    return {
      id: 'go-memory-palace',
      stageNumber: 4,
      totalStages: TOTAL_STAGES,
      title: 'Build your Memory Palace',
      description:
        'Open Memory Palace to anchor concepts to objects inside an interactive 3D study room.',
      targetSelectors: [
        '[data-tour-id="nav-memory-palace"]',
        '[data-tour-id="mobile-menu-trigger"]',
      ],
      actionHint: 'Click Memory Palace to continue',
    };
  }

  // Stage 5: Revision Queue (users can finish by clicking Practice or Finish guide)
  if (isRevisionPage) {
    return {
      id: 'revision-page-guide',
      stageNumber: 5,
      totalStages: TOTAL_STAGES,
      title: 'Spaced Repetition Queue',
      description:
        'Missed or incorrect concepts return in 30 minutes (Due Today, then Overdue if missed). Partial concepts return in 1 day, and Covered concepts move to Upcoming (1d → 3d → 7d → 14d → 30d).',
      targetSelectors: [
        '[data-tour-id="revision-practice-btn"]',
        '[data-tour-id="revision-queue-overview"]',
      ],
      primaryAction: {
        label: 'Finish guide',
        kind: 'finish_guide',
      },
    };
  }

  return {
    id: 'go-revision',
    stageNumber: 5,
    totalStages: TOTAL_STAGES,
    title: 'Explore your Revision Queue',
    description:
      'Open Revision to see how Gaptera schedules concepts for future practice based on your assessments.',
    targetSelectors: [
      '[data-tour-id="nav-revision"]',
      '[data-tour-id="mobile-menu-trigger"]',
    ],
    actionHint: 'Click Revision to see your schedule',
  };
}
