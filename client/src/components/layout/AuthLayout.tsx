import type { ReactNode } from 'react';
import { GapteraLogo } from '../../assets/GapteraLogo';
import { ThemeToggle } from '../navigation/ThemeToggle';
import { Badge } from '../ui/Badge';
import { Card } from '../ui/Card';

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-text-primary transition-colors duration-200">
      <header className="flex h-16 shrink-0 items-center justify-between border-b border-border-subtle bg-canvas/90 px-4 sm:px-6 lg:px-8">
        <GapteraLogo />
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="grid w-full max-w-5xl grid-cols-1 items-center gap-8 lg:grid-cols-12">
          {/* Playful knowledge-exploration visual panel on desktop */}
          <section
            aria-label="About Gaptera"
            className="hidden lg:col-span-6 lg:block"
          >
            <Card
              style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
              className="bg-dot-pattern relative overflow-hidden border-violet-border bg-surface-violet p-8"
            >
              <Badge tone="violet">Active Learning Platform</Badge>

              <h2 className="font-display mt-4 text-2xl font-bold tracking-tight text-text-primary">
                Turn blind spots into spatial clarity
              </h2>
              <p className="mt-2 max-w-[46ch] text-sm leading-relaxed text-text-secondary">
                Spot knowledge gaps with active recall, sharpen your intuition
                through the Feynman Technique, and anchor ideas inside your 3D
                Memory Palace.
              </p>

              <div className="relative mt-6 overflow-hidden rounded-[var(--radius-md)] border border-violet-border bg-surface/95 p-4 shadow-xs">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 340 170"
                  className="h-40 w-full"
                  fill="none"
                >
                  <circle
                    cx="82"
                    cy="88"
                    r="44"
                    fill="var(--palette-mint-soft)"
                  />
                  <circle
                    cx="254"
                    cy="64"
                    r="40"
                    fill="var(--palette-coral-soft)"
                  />
                  <circle
                    cx="208"
                    cy="128"
                    r="34"
                    fill="var(--palette-amber-soft)"
                  />

                  <path
                    d="M82 88 C 122 56, 148 56, 174 82"
                    stroke="var(--palette-mint)"
                    strokeWidth="2.2"
                  />
                  <path
                    d="M174 82 C 204 68, 224 64, 254 64"
                    stroke="var(--palette-coral)"
                    strokeWidth="2.2"
                    strokeDasharray="5 4"
                  />
                  <path
                    d="M174 82 C 190 108, 198 118, 208 128"
                    stroke="var(--palette-amber)"
                    strokeWidth="2"
                  />

                  <circle
                    cx="174"
                    cy="82"
                    r="14"
                    fill="var(--theme-surface)"
                    stroke="var(--palette-violet)"
                    strokeWidth="2.8"
                  />
                  <circle cx="174" cy="82" r="5" fill="var(--palette-violet)" />

                  <circle
                    cx="82"
                    cy="88"
                    r="11"
                    fill="var(--theme-surface)"
                    stroke="var(--palette-mint)"
                    strokeWidth="2.4"
                  />
                  <circle cx="82" cy="88" r="4" fill="var(--palette-mint)" />

                  <circle
                    cx="254"
                    cy="64"
                    r="11"
                    fill="var(--theme-surface)"
                    stroke="var(--palette-coral)"
                    strokeWidth="2.4"
                  />
                  <circle cx="254" cy="64" r="4" fill="var(--palette-coral)" />

                  <circle
                    cx="208"
                    cy="128"
                    r="10"
                    fill="var(--theme-surface)"
                    stroke="var(--palette-amber)"
                    strokeWidth="2.2"
                  />
                  <circle cx="208" cy="128" r="3.5" fill="var(--palette-amber)" />
                </svg>

                <div className="mt-2 flex flex-wrap gap-2">
                  <Badge tone="mint">Active Recall</Badge>
                  <Badge tone="coral">Gap Detection</Badge>
                  <Badge tone="amber">Feynman Notes</Badge>
                  <Badge tone="blue">Memory Palace</Badge>
                </div>
              </div>
            </Card>
          </section>

          {/* Focused authentication form */}
          <section className="mx-auto w-full max-w-md lg:col-span-6">
            <Card
              style={{ boxShadow: 'var(--theme-card-shadow-elevated)' }}
              className="border-border-subtle bg-surface p-6 sm:p-8"
            >
              <div className="mb-6">
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-text-primary">
                  {title}
                </h1>
                <p className="mt-1.5 text-sm text-text-secondary">{subtitle}</p>
              </div>

              {children}
            </Card>
          </section>
        </div>
      </main>
    </div>
  );
}
