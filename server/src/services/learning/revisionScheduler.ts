import type { ConceptGapStatus } from '../../models/learningSession.model.js';

export const MINUTES_MS = 60_000;
export const MINUTES_PER_DAY = 24 * 60;

/**
 * Provisional MVP spaced repetition defaults:
 * - incorrect / missing: 30 minutes, reset consecutive Covered streak
 * - partial: 1 day, reset consecutive Covered streak
 * - covered: 1d -> 3d -> 7d -> 14d -> 30d -> 60d (capped at 60 days)
 */
export const INCORRECT_OR_MISSING_INTERVAL_MINUTES = 30;
export const PARTIAL_INTERVAL_MINUTES = MINUTES_PER_DAY;
export const COVERED_INTERVAL_DAYS = [1, 3, 7, 14, 30, 60] as const;

export type RevisionCategory = 'overdue' | 'due_today' | 'upcoming';

export interface RevisionScheduleResult {
  nextRevisionAt: Date;
  revisionIntervalMinutes: number;
  consecutiveCoveredCount: number;
  lastReviewedAt: Date;
}

export function computeNextRevisionSchedule(
  status: ConceptGapStatus,
  previousConsecutiveCoveredCount: number,
  assessedAt: Date,
): RevisionScheduleResult {
  const safePrev =
    Number.isFinite(previousConsecutiveCoveredCount) &&
    previousConsecutiveCoveredCount > 0
      ? Math.floor(previousConsecutiveCoveredCount)
      : 0;

  if (status === 'incorrect' || status === 'missing') {
    const intervalMinutes = INCORRECT_OR_MISSING_INTERVAL_MINUTES;
    return {
      nextRevisionAt: new Date(assessedAt.getTime() + intervalMinutes * MINUTES_MS),
      revisionIntervalMinutes: intervalMinutes,
      consecutiveCoveredCount: 0,
      lastReviewedAt: assessedAt,
    };
  }

  if (status === 'partial') {
    const intervalMinutes = PARTIAL_INTERVAL_MINUTES;
    return {
      nextRevisionAt: new Date(assessedAt.getTime() + intervalMinutes * MINUTES_MS),
      revisionIntervalMinutes: intervalMinutes,
      consecutiveCoveredCount: 0,
      lastReviewedAt: assessedAt,
    };
  }

  // status === 'covered'
  const nextConsecutive = safePrev + 1;
  const stepIndex = Math.min(
    nextConsecutive - 1,
    COVERED_INTERVAL_DAYS.length - 1,
  );
  const intervalMinutes = COVERED_INTERVAL_DAYS[stepIndex] * MINUTES_PER_DAY;

  return {
    nextRevisionAt: new Date(assessedAt.getTime() + intervalMinutes * MINUTES_MS),
    revisionIntervalMinutes: intervalMinutes,
    consecutiveCoveredCount: nextConsecutive,
    lastReviewedAt: assessedAt,
  };
}

/**
 * Backward-compatible initial schedule for pre-Phase-9 ConceptProgress records
 * that were saved before revision fields existed. Uses actual latestStatus and
 * lastAssessedAt without inventing historical attempts.
 */
export function resolveEffectiveRevisionSchedule(doc: {
  latestStatus: ConceptGapStatus;
  lastAssessedAt: Date;
  coveredCount?: number;
  nextRevisionAt?: Date | null;
  revisionIntervalMinutes?: number | null;
  consecutiveCoveredCount?: number | null;
  lastReviewedAt?: Date | null;
}): RevisionScheduleResult {
  if (
    doc.nextRevisionAt instanceof Date &&
    Number.isFinite(doc.nextRevisionAt.getTime()) &&
    typeof doc.revisionIntervalMinutes === 'number' &&
    doc.revisionIntervalMinutes > 0
  ) {
    return {
      nextRevisionAt: doc.nextRevisionAt,
      revisionIntervalMinutes: doc.revisionIntervalMinutes,
      consecutiveCoveredCount: doc.consecutiveCoveredCount ?? 0,
      lastReviewedAt: doc.lastReviewedAt ?? doc.lastAssessedAt,
    };
  }

  // Derive deterministic initial schedule from the existing assessment
  const priorCovered =
    doc.latestStatus === 'covered'
      ? Math.max(0, Math.min((doc.coveredCount ?? 1) - 1, COVERED_INTERVAL_DAYS.length - 1))
      : 0;
  return computeNextRevisionSchedule(
    doc.latestStatus,
    priorCovered,
    doc.lastAssessedAt,
  );
}

/**
 * Computes the UTC end-of-day timestamp (23:59:59.999) for the student's local
 * calendar day using `tzOffsetMinutes` (matching JS `Date.prototype.getTimezoneOffset()`,
 * where UTC+5:30 is -330 and UTC-5:00 is +300).
 */
export function getLocalEndOfDayUtc(now: Date, tzOffsetMinutes: number): Date {
  const clampedOffset = Number.isFinite(tzOffsetMinutes)
    ? Math.max(-840, Math.min(840, Math.trunc(tzOffsetMinutes)))
    : 0;
  // Shift into "local-as-UTC" wall-clock time
  const localMs = now.getTime() - clampedOffset * MINUTES_MS;
  const localDate = new Date(localMs);
  localDate.setUTCHours(23, 59, 59, 999);
  // Shift back to true UTC
  return new Date(localDate.getTime() + clampedOffset * MINUTES_MS);
}

/**
 * Classifies a scheduled revision into mutually exclusive buckets:
 * - `overdue`: nextRevisionAt <= now (already due for revision now)
 * - `due_today`: now < nextRevisionAt <= endOfLocalToday (due later today)
 * - `upcoming`: nextRevisionAt > endOfLocalToday
 */
export function classifyRevisionCategory(
  nextRevisionAt: Date,
  now: Date,
  tzOffsetMinutes: number,
): RevisionCategory {
  if (nextRevisionAt.getTime() <= now.getTime()) {
    return 'overdue';
  }
  const endOfToday = getLocalEndOfDayUtc(now, tzOffsetMinutes);
  if (nextRevisionAt.getTime() <= endOfToday.getTime()) {
    return 'due_today';
  }
  return 'upcoming';
}

export const REVISION_STATUS_PRIORITY: Record<ConceptGapStatus, number> = {
  incorrect: 0,
  missing: 1,
  partial: 2,
  covered: 3,
};
