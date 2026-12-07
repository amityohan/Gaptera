/**
 * Single source of truth for Gaptera's study mascot identity and local storage keys.
 * Update MASCOT_NAME here if the mascot's name changes in the future.
 */
export const MASCOT_NAME = 'Tera';

export const MASCOT_STORAGE_KEYS = {
  hiddenPreference: 'gaptera:mascot-hidden',
  lastGreetedSession: 'gaptera:mascot-greeted',
  lastObservedCompletedCount: 'gaptera:mascot-completed-sessions',
} as const;
