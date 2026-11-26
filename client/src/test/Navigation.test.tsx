import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from '../App';
import { renderWithRouter } from './renderWithRouter';

describe('Sidebar and mobile drawer interactions', () => {
  it('collapses and expands the desktop sidebar while keeping nav links accessible', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    const collapseBtn = screen.getByRole('button', { name: 'Collapse sidebar' });
    expect(collapseBtn).toHaveAttribute('aria-expanded', 'true');

    await user.click(collapseBtn);

    const expandBtn = screen.getByRole('button', { name: 'Expand sidebar' });
    expect(expandBtn).toHaveAttribute('aria-expanded', 'false');

    const primaryNav = screen.getByRole('navigation', { name: 'Primary' });
    expect(within(primaryNav).getByRole('link', { name: 'My Materials' })).toBeInTheDocument();

    await user.click(expandBtn);
    expect(screen.getByRole('button', { name: 'Collapse sidebar' })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  });

  it('opens the mobile navigation drawer, navigates, and closes', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    const openMenuBtn = screen.getByRole('button', { name: 'Open navigation menu' });
    expect(openMenuBtn).toHaveAttribute('aria-expanded', 'false');

    await user.click(openMenuBtn);

    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(drawer).toHaveAttribute('open');
    expect(openMenuBtn).toHaveAttribute('aria-expanded', 'true');

    await user.click(within(drawer).getByRole('link', { name: 'Progress' }));

    expect(
      screen.getByRole('heading', { level: 1, name: 'Progress' }),
    ).toBeInTheDocument();
    expect(drawer).not.toHaveAttribute('open');
  });

  it('closes the mobile navigation drawer via its close button', async () => {
    const user = userEvent.setup();
    renderWithRouter(<App />, { route: '/' });

    await user.click(screen.getByRole('button', { name: 'Open navigation menu' }));
    const drawer = screen.getByRole('dialog', { name: 'Navigation menu' });
    expect(drawer).toHaveAttribute('open');

    await user.click(within(drawer).getByRole('button', { name: 'Close navigation menu' }));
    expect(drawer).not.toHaveAttribute('open');
  });
});
