import { render, type RenderOptions } from '@testing-library/react';
import type { ReactElement } from 'react';
import { MemoryRouter } from 'react-router';
import { AuthProvider } from '../context/AuthContext';
import type { User } from '../types/api';

export const DEFAULT_TEST_USER: User = {
  id: 'test-user-1',
  name: 'Sam Miller',
  email: 'sam@gaptera.dev',
  createdAt: '2026-11-29T00:00:00.000Z',
};

interface RenderWithRouterOptions extends Omit<RenderOptions, 'wrapper'> {
  route?: string;
  user?: User | null;
  skipHydration?: boolean;
}

export function renderWithRouter(
  ui: ReactElement,
  {
    route = '/',
    user = DEFAULT_TEST_USER,
    skipHydration = true,
    ...options
  }: RenderWithRouterOptions = {},
) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider initialUser={user} skipInitialHydration={skipHydration}>
        {ui}
      </AuthProvider>
    </MemoryRouter>,
    options,
  );
}
