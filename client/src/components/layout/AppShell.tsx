import { useId, useState } from 'react';
import { Outlet, useLocation } from 'react-router';
import { MobileDrawer } from '../navigation/MobileDrawer';
import { Sidebar } from '../navigation/Sidebar';
import { TopBar } from '../navigation/TopBar';
import { getRouteMeta } from '../navigation/navigationConfig';
import { OnboardingProvider } from '../onboarding/OnboardingContext';

export function AppShell() {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const drawerId = useId();
  const { pathname } = useLocation();
  const routeMeta = getRouteMeta(pathname);

  return (
    <OnboardingProvider>
      <div className="flex min-h-screen w-full overflow-x-hidden bg-canvas text-text-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-accent focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      <Sidebar
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
      />

      <MobileDrawer
        id={drawerId}
        open={mobileMenuOpen}
        onClose={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar
          routeMeta={routeMeta}
          mobileMenuOpen={mobileMenuOpen}
          drawerId={drawerId}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
        />

        <main
          id="main-content"
          tabIndex={-1}
          className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-8"
        >
          <div className="mx-auto w-full max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>
      </div>
    </OnboardingProvider>
  );
}
