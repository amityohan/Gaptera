import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as learningService from '../services/learning.service';
import * as materialService from '../services/material.service';
import { renderWithRouter } from './renderWithRouter';

describe('App routing and pages', () => {
  beforeEach(() => {
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [],
    });
    vi.spyOn(learningService, 'getLearningDashboard').mockResolvedValue({
      generatedAt: '2026-12-06T12:00:00.000Z',
      summary: {
        dueForRevisionCount: 0,
        overdueCount: 0,
        dueTodayCount: 0,
        coveredCount: 0,
        needsAttentionCount: 0,
        completedSessionsCount: 0,
        structuredMaterialsCount: 0,
        totalMaterialsCount: 0,
        totalActiveConcepts: 0,
      },
      todaysRevisions: [],
      inProgressSession: null,
      recentActivity: [],
      recentMaterials: [],
      featuredPalace: null,
    });
    vi.spyOn(learningService, 'getGlobalRevisionQueue').mockResolvedValue({
      generatedAt: '2026-12-06T12:00:00.000Z',
      summary: {
        overdueCount: 0,
        dueTodayCount: 0,
        upcomingCount: 0,
        notAssessedCount: 0,
        totalDueNow: 0,
      },
      materials: [],
      overdue: [],
      dueToday: [],
      upcoming: [],
      notAssessed: [],
    });
    vi.spyOn(learningService, 'getGlobalLearningProgress').mockResolvedValue({
      generatedAt: '2026-12-06T12:00:00.000Z',
      summary: {
        totalConcepts: 0,
        assessedCount: 0,
        notAssessedCount: 0,
        coveredCount: 0,
        partialCount: 0,
        incorrectCount: 0,
        missingCount: 0,
        assessmentCoveragePercent: 0,
        coveredPercent: 0,
        totalCompletedSessions: 0,
        dueForRevisionCount: 0,
      },
      materials: [],
      weakConcepts: [],
      recentSessions: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the live dashboard at "/" with greeting and new-user onboarding when empty', async () => {
    renderWithRouter(<App />, { route: '/' });

    expect(
      screen.getByRole('heading', { level: 1, name: /welcome back, sam/i }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/Start by uploading your first study PDF/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Upload Your First PDF/i }),
    ).toHaveAttribute('href', '/materials');
  });

  it('navigates across all primary sidebar links and updates active state', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });

    expect(
      within(primaryNav).getByRole('link', { name: 'Dashboard' }),
    ).toHaveAttribute('aria-current', 'page');

    const routes = [
      {
        label: 'My Materials',
        heading: 'My Materials',
        title: 'My Materials | Gaptera',
      },
      {
        label: 'Revision',
        heading: 'Revision Queue',
        title: 'Revision | Gaptera',
      },
      {
        label: 'Memory Palace',
        heading: 'Memory Palace',
        title: 'Memory Palace | Gaptera',
      },
      {
        label: 'Progress',
        heading: 'Global Learning Progress',
        title: 'Progress | Gaptera',
      },
      {
        label: 'Settings',
        heading: 'Settings',
        title: 'Settings | Gaptera',
      },
    ];

    for (const route of routes) {
      const link = within(primaryNav).getByRole('link', { name: route.label });
      await user.click(link);

      expect(
        await screen.findByRole('heading', { level: 1, name: route.heading }),
      ).toBeInTheDocument();
      expect(link).toHaveAttribute('aria-current', 'page');
      expect(document.title).toBe(route.title);
    }

    await user.click(
      within(primaryNav).getByRole('link', { name: 'Dashboard' }),
    );
    expect(
      screen.getByRole('heading', { level: 1, name: /welcome back, sam/i }),
    ).toBeInTheDocument();
  });

  it('displays the 404 page for unknown routes and allows returning home', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/unknown-route' });

    expect(
      screen.getByRole('heading', { level: 1, name: 'Page not found' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('Page Not Found | Gaptera');

    await user.click(screen.getByRole('link', { name: /back to dashboard/i }));

    expect(
      screen.getByRole('heading', { level: 1, name: /welcome back, sam/i }),
    ).toBeInTheDocument();
  });
});
