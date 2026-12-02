import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import * as materialService from '../services/material.service';
import { renderWithRouter } from './renderWithRouter';

describe('App routing and pages', () => {
  beforeEach(() => {
    vi.spyOn(materialService, 'listMaterials').mockResolvedValue({
      materials: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('renders the dashboard at "/" with all primary sections', () => {
    renderWithRouter(<App />, { route: '/' });

    expect(
      screen.getByRole('heading', { level: 1, name: /welcome back, sam/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start Learning' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload Material' })).toBeInTheDocument();

    expect(screen.getByText('Materials uploaded')).toBeInTheDocument();
    expect(screen.getByText('Concepts reviewed')).toBeInTheDocument();
    expect(screen.getByText('Knowledge gaps identified')).toBeInTheDocument();
    expect(screen.getByText('Current learning streak')).toBeInTheDocument();

    expect(
      screen.getByRole('heading', { level: 2, name: 'Continue learning' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Distributed Systems: Consensus & Raft'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Memory Palace' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: 'Recent activity' }),
    ).toBeInTheDocument();
  });

  it('navigates across all primary sidebar links and updates active state', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });

    expect(within(primaryNav).getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
      'aria-current',
      'page',
    );

    const routes = [
      { label: 'My Materials', heading: 'My Materials', title: 'My Materials | Gaptera' },
      { label: 'Memory Palace', heading: 'Memory Palace', title: 'Memory Palace | Gaptera' },
      { label: 'Progress', heading: 'Progress', title: 'Progress | Gaptera' },
      { label: 'Settings', heading: 'Settings', title: 'Settings | Gaptera' },
    ];

    for (const route of routes) {
      const link = within(primaryNav).getByRole('link', { name: route.label });
      await user.click(link);

      expect(
        screen.getByRole('heading', { level: 1, name: route.heading }),
      ).toBeInTheDocument();
      expect(link).toHaveAttribute('aria-current', 'page');
      expect(document.title).toBe(route.title);
    }

    await user.click(within(primaryNav).getByRole('link', { name: 'Dashboard' }));
    expect(
      screen.getByRole('heading', { level: 1, name: /welcome back, sam/i }),
    ).toBeInTheDocument();
  });

  it('navigates from the Memory Palace preview card link', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    await user.click(screen.getByRole('link', { name: /explore memory palace/i }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'Memory Palace' }),
    ).toBeInTheDocument();
  });

  it('navigates from the dashboard "Upload Material" button to /materials', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    await user.click(screen.getByRole('button', { name: 'Upload Material' }));

    expect(
      await screen.findByRole('heading', { level: 1, name: 'My Materials' }),
    ).toBeInTheDocument();
    expect(document.title).toBe('My Materials | Gaptera');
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
