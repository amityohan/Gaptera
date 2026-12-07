import { apiRequest } from './api';

export type OnboardingTutorialStatus =
  | 'not_started'
  | 'in_progress'
  | 'completed'
  | 'skipped';

export type OnboardingMilestoneKey =
  | 'upload_material'
  | 'generate_structure'
  | 'complete_feynman_session'
  | 'assign_palace_concept'
  | 'complete_revision_session';

export interface UserOnboardingState {
  tutorialStatus: OnboardingTutorialStatus;
  currentStep: number;
  tutorialCompletedAt: string | null;
  completedMilestones: OnboardingMilestoneKey[];
  checklistDismissed: boolean;
  tutorialVersion: number;
}

export interface UpdateOnboardingPayload {
  tutorialStatus?: OnboardingTutorialStatus;
  currentStep?: number;
  checklistDismissed?: boolean;
  replayTutorial?: boolean;
}

export async function getOnboarding(): Promise<{
  onboarding: UserOnboardingState;
}> {
  return apiRequest<{ onboarding: UserOnboardingState }>('/onboarding');
}

export async function updateOnboarding(
  payload: UpdateOnboardingPayload,
): Promise<{ onboarding: UserOnboardingState }> {
  return apiRequest<{ onboarding: UserOnboardingState }>('/onboarding', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}
