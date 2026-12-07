import mongoose, { Schema, type HydratedDocument, type Model } from 'mongoose';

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

export const ONBOARDING_MILESTONE_KEYS: readonly OnboardingMilestoneKey[] = [
  'upload_material',
  'generate_structure',
  'complete_feynman_session',
  'assign_palace_concept',
  'complete_revision_session',
] as const;

export const CURRENT_TUTORIAL_VERSION = 1;

export interface IUserOnboarding {
  tutorialStatus: OnboardingTutorialStatus;
  currentStep: number;
  tutorialCompletedAt: Date | null;
  completedMilestones: OnboardingMilestoneKey[];
  checklistDismissed: boolean;
  tutorialVersion: number;
}

export interface PublicUserOnboarding {
  tutorialStatus: OnboardingTutorialStatus;
  currentStep: number;
  tutorialCompletedAt: string | null;
  completedMilestones: OnboardingMilestoneKey[];
  checklistDismissed: boolean;
  tutorialVersion: number;
}

export interface IUser {
  name: string;
  email: string;
  passwordHash?: string;
  googleId?: string;
  avatarUrl?: string | null;
  emailVerified?: boolean;
  onboarding?: IUserOnboarding;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  hasPassword: boolean;
  googleConnected: boolean;
  emailVerified: boolean;
  avatarUrl: string | null;
  createdAt: string;
}

const onboardingSchema = new Schema<IUserOnboarding>(
  {
    tutorialStatus: {
      type: String,
      enum: ['not_started', 'in_progress', 'completed', 'skipped'],
      default: 'not_started',
    },
    currentStep: {
      type: Number,
      min: 0,
      max: 20,
      default: 0,
    },
    tutorialCompletedAt: {
      type: Date,
      default: null,
    },
    completedMilestones: {
      type: [String],
      enum: [...ONBOARDING_MILESTONE_KEYS],
      default: [],
    },
    checklistDismissed: {
      type: Boolean,
      default: false,
    },
    tutorialVersion: {
      type: Number,
      default: CURRENT_TUTORIAL_VERSION,
    },
  },
  { _id: false },
);

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    passwordHash: {
      type: String,
      required: false,
      select: false,
    },
    googleId: {
      type: String,
      required: false,
      unique: true,
      sparse: true,
      trim: true,
    },
    avatarUrl: {
      type: String,
      required: false,
      default: null,
      trim: true,
      maxlength: 2048,
    },
    emailVerified: {
      type: Boolean,
      default: false,
    },
    onboarding: {
      type: onboardingSchema,
      default: undefined,
    },
  },
  {
    timestamps: true,
  },
);

export const User: Model<IUser> =
  (mongoose.models.User as Model<IUser> | undefined) ??
  mongoose.model<IUser>('User', userSchema);

export function toPublicUser(user: HydratedDocument<IUser>): PublicUser {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    hasPassword: Boolean(user.passwordHash),
    googleConnected: Boolean(user.googleId),
    emailVerified: Boolean(user.emailVerified),
    avatarUrl: user.avatarUrl ?? null,
    createdAt: user.createdAt.toISOString(),
  };
}

/**
 * Normalizes onboarding state for API responses.
 * Backward-compatible default: existing accounts without an `onboarding` field
 * default to `completed` so they are not unexpectedly forced into the welcome modal,
 * while newly registered users explicitly initialize `tutorialStatus: 'not_started'`.
 */
export function normalizeUserOnboarding(
  raw: IUserOnboarding | undefined | null,
): PublicUserOnboarding {
  if (!raw) {
    return {
      tutorialStatus: 'completed',
      currentStep: 0,
      tutorialCompletedAt: null,
      completedMilestones: [],
      checklistDismissed: false,
      tutorialVersion: CURRENT_TUTORIAL_VERSION,
    };
  }

  return {
    tutorialStatus: raw.tutorialStatus ?? 'completed',
    currentStep: typeof raw.currentStep === 'number' ? raw.currentStep : 0,
    tutorialCompletedAt: raw.tutorialCompletedAt
      ? raw.tutorialCompletedAt.toISOString()
      : null,
    completedMilestones: Array.isArray(raw.completedMilestones)
      ? [...raw.completedMilestones]
      : [],
    checklistDismissed: Boolean(raw.checklistDismissed),
    tutorialVersion:
      typeof raw.tutorialVersion === 'number'
        ? raw.tutorialVersion
        : CURRENT_TUTORIAL_VERSION,
  };
}
