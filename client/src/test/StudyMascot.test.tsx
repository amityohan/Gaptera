import { describe, expect, it } from 'vitest';
import {
  getMascotDialogue,
  resolveMascotState,
} from '../components/mascot/mascotBehaviour';
import type { LearningDashboardResponse } from '../types/learning';

function makeDashboardData(
  overrides: Partial<LearningDashboardResponse['summary']> = {},
): LearningDashboardResponse {
  return {
    generatedAt: '2026-12-07T00:00:00.000Z',
    summary: {
      dueForRevisionCount: 0,
      overdueCount: 0,
      dueTodayCount: 0,
      coveredCount: 0,
      needsAttentionCount: 0,
      completedSessionsCount: 0,
      structuredMaterialsCount: 1,
      totalMaterialsCount: 1,
      totalActiveConcepts: 5,
      ...overrides,
    },
    todaysRevisions: [],
    inProgressSession: null,
    recentActivity: [],
    recentMaterials: [],
    featuredPalace: null,
  };
}

describe('mascotBehaviour', () => {
  it('returns neutral studying state while loading or when dashboard data is unavailable', () => {
    expect(
      resolveMascotState({
        data: null,
        isLoading: true,
        hasError: false,
        hasNewlyCompletedSession: true,
        showInitialGreeting: true,
      }),
    ).toBe('studying');

    expect(
      resolveMascotState({
        data: makeDashboardData({ dueForRevisionCount: 4 }),
        isLoading: false,
        hasError: true,
        hasNewlyCompletedSession: false,
        showInitialGreeting: false,
      }),
    ).toBe('studying');
  });

  it('prioritizes celebrating > greeting > onboarding > revision_reminder > thinking > relaxing > studying', () => {
    const withDue = makeDashboardData({
      dueForRevisionCount: 3,
      needsAttentionCount: 2,
      coveredCount: 4,
    });

    expect(
      resolveMascotState({
        data: withDue,
        isLoading: false,
        hasError: false,
        hasNewlyCompletedSession: true,
        showInitialGreeting: true,
      }),
    ).toBe('celebrating');

    expect(
      resolveMascotState({
        data: withDue,
        isLoading: false,
        hasError: false,
        hasNewlyCompletedSession: false,
        showInitialGreeting: true,
      }),
    ).toBe('greeting');

    expect(
      resolveMascotState({
        data: makeDashboardData({ totalMaterialsCount: 0 }),
        isLoading: false,
        hasError: false,
        hasNewlyCompletedSession: false,
        showInitialGreeting: false,
      }),
    ).toBe('onboarding');

    expect(
      resolveMascotState({
        data: withDue,
        isLoading: false,
        hasError: false,
        hasNewlyCompletedSession: false,
        showInitialGreeting: false,
      }),
    ).toBe('revision_reminder');

    expect(
      resolveMascotState({
        data: makeDashboardData({
          dueForRevisionCount: 0,
          needsAttentionCount: 2,
          coveredCount: 3,
        }),
        isLoading: false,
        hasError: false,
        hasNewlyCompletedSession: false,
        showInitialGreeting: false,
      }),
    ).toBe('thinking');

    expect(
      resolveMascotState({
        data: makeDashboardData({
          dueForRevisionCount: 0,
          needsAttentionCount: 0,
          coveredCount: 4,
        }),
        isLoading: false,
        hasError: false,
        hasNewlyCompletedSession: false,
        showInitialGreeting: false,
      }),
    ).toBe('relaxing');

    expect(
      resolveMascotState({
        data: makeDashboardData({
          dueForRevisionCount: 0,
          needsAttentionCount: 0,
          coveredCount: 0,
          totalMaterialsCount: 1,
        }),
        isLoading: false,
        hasError: false,
        hasNewlyCompletedSession: false,
        showInitialGreeting: false,
      }),
    ).toBe('studying');
  });

  it('includes real due count and revision action link for revision_reminder', () => {
    const data = makeDashboardData({ dueForRevisionCount: 4 });
    const dialogue = getMascotDialogue('revision_reminder', data, 0);

    expect(dialogue.message).toContain('4 concepts');
    expect(dialogue.action).toEqual({
      label: 'Review due concepts',
      to: '/revision',
    });
  });

  it('cycles dialogue variants safely without throwing', () => {
    const data = makeDashboardData({ needsAttentionCount: 1 });
    const first = getMascotDialogue('thinking', data, 0);
    const second = getMascotDialogue('thinking', data, 1);

    expect(first.message).toContain('1 concept');
    expect(second.message).not.toBe(first.message);
    expect(first.action?.to).toBe('/progress');
  });
});
