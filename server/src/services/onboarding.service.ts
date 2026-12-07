import { Types } from 'mongoose';
import { LearningSession } from '../models/learningSession.model.js';
import { Material } from '../models/material.model.js';
import { PalaceAssignment } from '../models/palaceAssignment.model.js';
import {
  CURRENT_TUTORIAL_VERSION,
  User,
  normalizeUserOnboarding,
  type OnboardingMilestoneKey,
  type OnboardingTutorialStatus,
  type PublicUserOnboarding,
} from '../models/user.model.js';
import { AppError } from '../utils/appError.js';

const VALID_TUTORIAL_STATUSES = new Set<OnboardingTutorialStatus>([
  'not_started',
  'in_progress',
  'completed',
  'skipped',
]);

const MAX_TUTORIAL_STEP = 8;

async function syncMilestonesForUser(
  userId: Types.ObjectId,
  existing: readonly OnboardingMilestoneKey[],
): Promise<OnboardingMilestoneKey[]> {
  const achieved = new Set<OnboardingMilestoneKey>(existing);
  const checks: Array<Promise<void>> = [];

  if (!achieved.has('upload_material')) {
    checks.push(
      Material.exists({ userId }).then((found) => {
        if (found) achieved.add('upload_material');
      }),
    );
  }

  if (!achieved.has('generate_structure')) {
    checks.push(
      Material.exists({ userId, structuringStatus: 'ready' }).then((found) => {
        if (found) achieved.add('generate_structure');
      }),
    );
  }

  if (!achieved.has('complete_feynman_session')) {
    checks.push(
      LearningSession.exists({ userId, status: 'completed' }).then((found) => {
        if (found) achieved.add('complete_feynman_session');
      }),
    );
  }

  if (!achieved.has('assign_palace_concept')) {
    checks.push(
      PalaceAssignment.exists({ userId }).then((found) => {
        if (found) achieved.add('assign_palace_concept');
      }),
    );
  }

  if (!achieved.has('complete_revision_session')) {
    checks.push(
      LearningSession.exists({
        userId,
        status: 'completed',
        sessionPurpose: 'revision',
      }).then((found) => {
        if (found) achieved.add('complete_revision_session');
      }),
    );
  }

  if (checks.length > 0) {
    await Promise.all(checks);
  }

  return Array.from(achieved);
}

export async function getOnboardingState(
  rawUserId: string,
): Promise<PublicUserOnboarding> {
  if (!Types.ObjectId.isValid(rawUserId)) {
    throw new AppError(401, 'Authentication required');
  }
  const userId = new Types.ObjectId(rawUserId);
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  const normalized = normalizeUserOnboarding(user.onboarding);
  const syncedMilestones = await syncMilestonesForUser(
    userId,
    normalized.completedMilestones,
  );

  // Persist newly achieved milestones sticky on the User document
  if (syncedMilestones.length > normalized.completedMilestones.length) {
    const nextOnboarding = {
      tutorialStatus: normalized.tutorialStatus,
      currentStep: normalized.currentStep,
      tutorialCompletedAt: normalized.tutorialCompletedAt
        ? new Date(normalized.tutorialCompletedAt)
        : null,
      completedMilestones: syncedMilestones,
      checklistDismissed: normalized.checklistDismissed,
      tutorialVersion: normalized.tutorialVersion,
    };
    await User.updateOne({ _id: userId }, { $set: { onboarding: nextOnboarding } });
    return {
      ...normalized,
      completedMilestones: syncedMilestones,
    };
  }

  return normalized;
}

export async function updateOnboardingState(
  rawUserId: string,
  body: Record<string, unknown>,
): Promise<PublicUserOnboarding> {
  if (!Types.ObjectId.isValid(rawUserId)) {
    throw new AppError(401, 'Authentication required');
  }
  const userId = new Types.ObjectId(rawUserId);
  const user = await User.findById(userId);
  if (!user) {
    throw new AppError(404, 'User not found');
  }

  const current = normalizeUserOnboarding(user.onboarding);
  let tutorialStatus = current.tutorialStatus;
  let currentStep = current.currentStep;
  let tutorialCompletedAt = current.tutorialCompletedAt
    ? new Date(current.tutorialCompletedAt)
    : null;
  let checklistDismissed = current.checklistDismissed;

  if (body.replayTutorial !== undefined) {
    if (typeof body.replayTutorial !== 'boolean') {
      throw new AppError(400, '"replayTutorial" must be a boolean');
    }
    if (body.replayTutorial) {
      tutorialStatus = 'in_progress';
      currentStep = 0;
    }
  }

  if (body.tutorialStatus !== undefined) {
    if (
      typeof body.tutorialStatus !== 'string' ||
      !VALID_TUTORIAL_STATUSES.has(
        body.tutorialStatus as OnboardingTutorialStatus,
      )
    ) {
      throw new AppError(
        400,
        '"tutorialStatus" must be one of not_started, in_progress, completed, or skipped',
      );
    }
    tutorialStatus = body.tutorialStatus as OnboardingTutorialStatus;
    if (tutorialStatus === 'completed' && !tutorialCompletedAt) {
      tutorialCompletedAt = new Date();
    }
  }

  if (body.currentStep !== undefined) {
    if (
      typeof body.currentStep !== 'number' ||
      !Number.isInteger(body.currentStep) ||
      body.currentStep < 0 ||
      body.currentStep > MAX_TUTORIAL_STEP
    ) {
      throw new AppError(
        400,
        `"currentStep" must be an integer between 0 and ${MAX_TUTORIAL_STEP}`,
      );
    }
    currentStep = body.currentStep;
  }

  if (body.checklistDismissed !== undefined) {
    if (typeof body.checklistDismissed !== 'boolean') {
      throw new AppError(400, '"checklistDismissed" must be a boolean');
    }
    checklistDismissed = body.checklistDismissed;
  }

  // Always preserve and sync genuine milestones — never allow manual overwrite or reset
  const completedMilestones = await syncMilestonesForUser(
    userId,
    current.completedMilestones,
  );

  const nextOnboarding = {
    tutorialStatus,
    currentStep,
    tutorialCompletedAt,
    completedMilestones,
    checklistDismissed,
    tutorialVersion: CURRENT_TUTORIAL_VERSION,
  };

  await User.updateOne({ _id: userId }, { $set: { onboarding: nextOnboarding } });

  return normalizeUserOnboarding(nextOnboarding);
}
