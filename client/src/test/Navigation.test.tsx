import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as learningService from '../services/learning.service';
import { renderWithRouter } from './renderWithRouter';

describe('Sidebar and mobile drawer interactions', () => {
  beforeEach(() => {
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

  it('collapses and expands the desktop sidebar while keeping nav links accessible', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');

    await user.click(collapseBtn);

    const expandBtn = screen.getByRole('button', { name: 'Expand sidebar' });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');

    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });
    expect(
      within(primaryNav).getByRole('link', { name: 'My Materials' }),
    ).toBeInTheDocument();
    expect(
      within(primaryNav).getByRole('link', { name: 'Revision' }),
    ).toBeInTheDocument();

    await user.click(expandBtn);
    expect(
      screen.getByRole('button', { name: 'Collapse sidebar' }),
    ).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens the mobile navigation drawer, navigates, and closes', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    const openMenuBtn = screen.getByRole('button', {
      name: 'Open navigation menu',
    });
    expect(openMenuBtn).toHaveAttribute('aria-expanded', 'false');

    await user.click(openMenuBtn);

    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(drawer).toHaveAttribute('open');
    expect(openMenuBtn).toHaveAttribute('aria-expanded', 'true');

    await user.click(within(drawer).getByRole('link', { name: 'Progress' }));

    expect(
      await screen.findByRole('heading', {
        level: 1,
        name: 'Global Learning Progress',
      }),
    ).toBeInTheDocument();
    expect(drawer).not.toHaveAttribute('open');
  });

  it('closes the mobile navigation drawer via its close button', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    await user.click(
      screen.getByRole('button', { name: 'Open navigation menu' }),
    );
    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(drawer).toHaveAttribute('open');

    await user.click(
      within(drawer).getByRole('button', { name: 'Close navigation menu' }),
    );
    expect(drawer).not.toHaveAttribute('open');
  });
});
