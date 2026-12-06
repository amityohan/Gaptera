export const MIN_EXPLANATION_LENGTH = 10;
export const MAX_EXPLANATION_LENGTH = 15_000;

const DRAFT_KEY_PREFIX = 'gaptera:learning-draft';

function buildDraftKey(userId: string, sessionId: string): string {
  return `${DRAFT_KEY_PREFIX}:${userId}:${sessionId}`;
}

export function loadLearningDraft(userId: string, sessionId: string): string {
  if (!userId || !sessionId || typeof window === 'undefined') {
    return '';
  }
  try {
    return window.localStorage.getItem(buildDraftKey(userId, sessionId)) ?? '';
  } catch {
    return '';
  }
}

export function saveLearningDraft(
  userId: string,
  sessionId: string,
  text: string,
): void {
  if (!userId || !sessionId || typeof window === 'undefined') {
    return;
  }
  try {
    if (text.length === 0) {
      window.localStorage.removeItem(buildDraftKey(userId, sessionId));
    } else {
      window.localStorage.setItem(buildDraftKey(userId, sessionId), text);
    }
  } catch {
    // Ignore storage quota or privacy-mode errors gracefully.
  }
}

export function clearLearningDraft(userId: string, sessionId: string): void {
  if (!userId || !sessionId || typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(buildDraftKey(userId, sessionId));
  } catch {
    // Ignore storage errors gracefully.
  }
}
