import type { LearningDashboardResponse } from '../../types/learning';
import { MASCOT_NAME } from './mascotConfig';

export type MascotBehaviourState =
  | 'celebrating'
  | 'greeting'
  | 'onboarding'
  | 'revision_reminder'
  | 'thinking'
  | 'relaxing'
  | 'studying';

export interface MascotActionLink {
  label: string;
  to: string;
}

export interface MascotDialogue {
  state: MascotBehaviourState;
  label: string;
  message: string;
  tone: 'violet' | 'amber' | 'mint' | 'blue';
  action?: MascotActionLink;
}

export interface MascotContextInput {
  data: LearningDashboardResponse | null;
  isLoading: boolean;
  hasError: boolean;
  hasNewlyCompletedSession: boolean;
  showInitialGreeting: boolean;
}

/**
 * Deterministic behaviour priority resolver (no AI calls):
 * 1. Newly completed learning-session celebration
 * 2. Initial dashboard greeting (once per browser session)
 * 3. No-materials onboarding
 * 4. Due-revision reminder
 * 5. Assessed knowledge gaps
 * 6. Caught-up / relaxing state (assessed concepts exist, none due)
 * 7. Default studying / neutral idle state (also used while loading or on error)
 */
export function resolveMascotState(
  input: MascotContextInput,
): MascotBehaviourState {
  if (input.isLoading || input.hasError || !input.data) {
    return 'studying';
  }

  if (input.hasNewlyCompletedSession) {
    return 'celebrating';
  }

  if (input.showInitialGreeting) {
    return 'greeting';
  }

  const { summary } = input.data;

  if (summary.totalMaterialsCount === 0) {
    return 'onboarding';
  }

  if (summary.dueForRevisionCount > 0) {
    return 'revision_reminder';
  }

  if (summary.needsAttentionCount > 0) {
    return 'thinking';
  }

  const hasAssessedConcepts =
    summary.coveredCount + summary.needsAttentionCount > 0;
  if (hasAssessedConcepts && summary.dueForRevisionCount === 0) {
    return 'relaxing';
  }

  return 'studying';
}

function pluralize(count: number, singular: string, plural?: string): string {
  return count === 1 ? singular : (plural ?? `${singular}s`);
}

function buildStateMessages(
  state: MascotBehaviourState,
  data: LearningDashboardResponse | null,
): string[] {
  const dueCount = data?.summary.dueForRevisionCount ?? 0;
  const gapCount = data?.summary.needsAttentionCount ?? 0;

  switch (state) {
    case 'celebrating':
      return [
        'Session complete. Explaining concepts in your own words makes them stick.',
        'Nice work wrapping up that session — your revision schedule is updated.',
        'Another recall session in the books. Ready for the next concept whenever you are.',
      ];

    case 'greeting':
      return [
        `Hey, I'm ${MASCOT_NAME}. Ready for a focused study session?`,
        'Welcome back. Pick one concept and try explaining it from memory.',
        'Good to see you. Short, active recall sessions add up quickly.',
      ];

    case 'onboarding':
      return [
        'Upload your first study PDF to extract concepts and start active recall.',
        'Start with a lecture slide deck or chapter — we will map out the key ideas together.',
      ];

    case 'revision_reminder':
      return [
        `You have ${dueCount} ${pluralize(dueCount, 'concept')} due for revision. A quick recall check now helps lock it in.`,
        `${dueCount} ${pluralize(dueCount, 'concept')} ${dueCount === 1 ? 'is' : 'are'} ready for review today. Tackling overdue ideas first pays off most.`,
      ];

    case 'thinking':
      return [
        `${gapCount} ${pluralize(gapCount, 'concept')} still ${gapCount === 1 ? 'has' : 'have'} a few gaps. Revisiting them with a fresh Feynman explanation can clear things up.`,
        `Worth taking another pass at your ${gapCount} ${pluralize(gapCount, 'concept')} needing attention — spotting gaps early is half the work.`,
      ];

    case 'relaxing':
      return [
        'No revisions are due right now. Good time to explore a new topic or take a breather.',
        'Your revision queue is clear for the moment. Feel free to review your Memory Palace or add new notes.',
      ];

    case 'studying':
    default:
      return [
        'Try explaining one idea aloud without looking at your notes — it reveals blind spots fast.',
        'Anchoring a tricky concept in your Memory Palace makes it easier to recall under pressure.',
        'Short recall checks beat rereading the same page twice.',
      ];
  }
}

const STATE_METADATA: Record<
  MascotBehaviourState,
  { label: string; tone: MascotDialogue['tone'] }
> = {
  celebrating: { label: 'Session complete', tone: 'mint' },
  greeting: { label: `Hi from ${MASCOT_NAME}`, tone: 'violet' },
  onboarding: { label: 'Getting started', tone: 'violet' },
  revision_reminder: { label: 'Revision due', tone: 'amber' },
  thinking: { label: 'Focus area', tone: 'blue' },
  relaxing: { label: 'All caught up', tone: 'mint' },
  studying: { label: 'Study tip', tone: 'violet' },
};

export function getMascotDialogue(
  state: MascotBehaviourState,
  data: LearningDashboardResponse | null,
  variantIndex = 0,
): MascotDialogue {
  const messages = buildStateMessages(state, data);
  const safeIndex =
    messages.length > 0
      ? ((variantIndex % messages.length) + messages.length) % messages.length
      : 0;
  const meta = STATE_METADATA[state];

  let action: MascotActionLink | undefined;
  if (state === 'revision_reminder' && (data?.summary.dueForRevisionCount ?? 0) > 0) {
    action = { label: 'Review due concepts', to: '/revision' };
  } else if (state === 'onboarding') {
    action = { label: 'Upload a PDF', to: '/materials' };
  } else if (state === 'thinking') {
    action = { label: 'View knowledge gaps', to: '/progress' };
  }

  return {
    state,
    label: meta.label,
    message: messages[safeIndex],
    tone: meta.tone,
    action,
  };
}
