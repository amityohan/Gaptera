import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import {
  CURRENT_TUTORIAL_VERSION,
  User,
  toPublicUser,
  type PublicUser,
} from '../models/user.model.js';
import { AppError } from '../utils/appError.js';

const MIN_NAME_LENGTH = 2;
const MAX_NAME_LENGTH = 80;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_BYTES = 72;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function asTrimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asRawString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export async function registerUser(
  input: Record<string, unknown>,
): Promise<PublicUser> {
  const name = asTrimmedString(input.name);
  const email = asTrimmedString(input.email).toLowerCase();
  const password = asRawString(input.password);
  const confirmPassword = asRawString(input.confirmPassword);

  const fieldErrors: Record<string, string> = {};

  if (!name) {
    fieldErrors.name = 'Name is required';
  } else if (name.length < MIN_NAME_LENGTH || name.length > MAX_NAME_LENGTH) {
    fieldErrors.name = `Name must be between ${MIN_NAME_LENGTH} and ${MAX_NAME_LENGTH} characters`;
  }

  if (!email) {
    fieldErrors.email = 'Email is required';
  } else if (!EMAIL_REGEX.test(email)) {
    fieldErrors.email = 'Enter a valid email address';
  }

  if (!password) {
    fieldErrors.password = 'Password is required';
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    fieldErrors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  } else if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    fieldErrors.password = `Password must not exceed ${MAX_PASSWORD_BYTES} bytes`;
  }

  if (!confirmPassword) {
    fieldErrors.confirmPassword = 'Password confirmation is required';
  } else if (password !== confirmPassword) {
    fieldErrors.confirmPassword = 'Passwords do not match';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new AppError(
      400,
      'Please correct the highlighted fields',
      fieldErrors,
    );
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptSaltRounds);
  const user = await User.create({
    name,
    email,
    passwordHash,
    onboarding: {
      tutorialStatus: 'not_started',
      currentStep: 0,
      tutorialCompletedAt: null,
      completedMilestones: [],
      checklistDismissed: false,
      tutorialVersion: CURRENT_TUTORIAL_VERSION,
    },
  });

  return toPublicUser(user);
}

export async function loginUser(
  input: Record<string, unknown>,
): Promise<PublicUser> {
  const email = asTrimmedString(input.email).toLowerCase();
  const password = asRawString(input.password);

  const fieldErrors: Record<string, string> = {};
  if (!email) {
    fieldErrors.email = 'Email is required';
  } else if (!EMAIL_REGEX.test(email)) {
    fieldErrors.email = 'Enter a valid email address';
  }
  if (!password) {
    fieldErrors.password = 'Password is required';
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new AppError(400, 'Email and password are required', fieldErrors);
  }

  if (Buffer.byteLength(password, 'utf8') > MAX_PASSWORD_BYTES) {
    throw new AppError(401, 'Invalid email or password');
  }

  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !user.passwordHash) {
    throw new AppError(401, 'Invalid email or password');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    throw new AppError(401, 'Invalid email or password');
  }

  return toPublicUser(user);
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) {
    throw new AppError(401, 'User account is no longer available');
  }

  return toPublicUser(user);
}
