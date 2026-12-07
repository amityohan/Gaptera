import { Outlet } from 'react-router';
import { GapteraLogo } from '../../assets/GapteraLogo';
import { AuthHeroFallback } from '../auth/AuthHeroFallback';
import { AuthHeroPanel } from '../auth/AuthHeroPanel';
import { ThemeToggle } from '../navigation/ThemeToggle';

/**
 * Persistent split-screen authentication layout route.
 * Keeps the interactive 3D study-room scene mounted seamlessly across /login and /register.
 */
export function AuthLayout() {
  return (
    <div className="flex min-h-screen w-full flex-col bg-canvas text-text-primary transition-colors duration-200 lg:h-screen lg:flex-row lg:overflow-hidden">
      {/* Left 55% desktop interactive 3D hero panel */}
      <AuthHeroPanel />

      {/* Mobile & tablet compact header */}
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border-subtle bg-canvas/95 px-4 sm:px-6 lg:hidden">
        <GapteraLogo />
        <ThemeToggle defaultScheme="dark" />
      </header>

      {/* Right 45% calm centered authentication form panel */}
      <div className="relative flex flex-1 flex-col bg-canvas lg:w-[45%] lg:overflow-y-auto">
        {/* Desktop top-right theme toggle */}
        <div className="hidden lg:flex lg:justify-end lg:px-8 lg:pt-6">
          <ThemeToggle defaultScheme="dark" />
        </div>

        <main className="flex flex-1 flex-col items-center justify-center px-5 py-8 sm:px-8 lg:px-12 lg:py-6">
          {/* Compact mobile branded intro above the form (no WebGL overhead on small screens) */}
          <div className="mb-6 flex w-full max-w-[420px] items-center justify-between gap-4 rounded-[var(--radius-md)] border border-border-subtle bg-surface-violet px-4 py-3 lg:hidden">
            <div className="min-w-0">
              <p className="font-display text-sm font-bold tracking-tight text-text-primary">
                Learn deeply. Remember longer.
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">
                Active recall, Feynman explanations &amp; 3D Memory Palaces.
              </p>
            </div>
            <div className="w-24 shrink-0">
              <AuthHeroFallback compact />
            </div>
          </div>

          <div className="w-full max-w-[420px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
