import {
  CheckCircle2,
  Compass,
  Link2,
  Play,
  RotateCcw,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import {
  GoogleSignInButton,
  isGoogleAuthClientConfigured,
} from '../components/auth/GoogleSignInButton';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { FormField } from '../components/ui/FormField';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useAuth } from '../hooks/useAuth';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

const STATUS_LABELS: Record<string, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
  skipped: 'Skipped',
};

const TOTAL_MILESTONES = 5;

export function SettingsPage() {
  useDocumentTitle('Settings');
  const navigate = useNavigate();
  const { user, linkGoogle } = useAuth();
  const { onboarding, isLoading, isGuideActive, isPaused, replayTour, resumeGuide } =
    useOnboarding();

  const [currentPassword, setCurrentPassword] = useState('');
  const [showLinkFlow, setShowLinkFlow] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);

  const googleConfigured = isGoogleAuthClientConfigured();
  const isGoogleConnected = Boolean(user?.googleConnected);
  const hasPassword = user?.hasPassword ?? true;

  const completedCount = onboarding?.completedMilestones.length ?? 0;
  const percent = Math.round((completedCount / TOTAL_MILESTONES) * 100);

  const handleReplay = async () => {
    await replayTour();
    navigate('/');
  };

  const handleResume = () => {
    resumeGuide();
    navigate('/');
  };

  const handleLinkGoogleCredential = async (credential: string) => {
    setLinkError(null);
    setLinkSuccess(null);
    if (!currentPassword) {
      setLinkError('Enter your current password before linking Google.');
      return;
    }
    await linkGoogle({ credential, currentPassword });
    setCurrentPassword('');
    setShowLinkFlow(false);
    setLinkSuccess('Your Google account is now linked to Gaptera.');
  };

  return (
    <div className="space-y-6">
      <Card className="border-border-subtle bg-hero p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral text-coral-ink">
            <Settings className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-text-primary">
              Settings
            </h1>
            <p className="mt-1 text-sm text-text-secondary">
              Manage your guided onboarding preferences and workspace options.
            </p>
          </div>
        </div>
      </Card>

      {/* Connected Accounts */}
      <Card className="border-border-subtle bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-violet-ink" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-text-primary">
              Connected Accounts
            </h2>
          </div>
          <Badge tone={isGoogleConnected ? 'mint' : 'neutral'}>
            {isGoogleConnected ? 'Google connected' : 'Not connected'}
          </Badge>
        </div>

        <p className="mt-1.5 max-w-[65ch] text-sm text-text-secondary">
          Connect your Google account for fast, passwordless sign-in while
          keeping all of your subjects, materials, learning sessions, and Memory
          Palaces under one Gaptera profile.
        </p>

        {linkSuccess && (
          <div
            role="status"
            className="mt-4 flex items-center gap-2 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-3.5 py-2.5 text-sm font-medium text-mint-ink"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{linkSuccess}</span>
          </div>
        )}

        {linkError && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-sm font-medium text-coral-ink"
          >
            {linkError}
          </div>
        )}

        <div className="mt-4 rounded-[var(--radius-md)] border border-border-subtle bg-canvas/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border-subtle bg-surface text-sm font-bold text-text-primary">
                G
              </div>
              <div>
                <p className="font-display text-sm font-bold text-text-primary">
                  Google
                </p>
                <p className="text-xs text-text-secondary">
                  {isGoogleConnected
                    ? hasPassword
                      ? `Linked to ${user?.email}. You can sign in with either Google or your email and password.`
                      : `Signed in with Google (${user?.email}).`
                    : `Link the Google account matching ${user?.email ?? 'your email'} after confirming your password.`}
                </p>
              </div>
            </div>

            {isGoogleConnected ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-mint-ink">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                <span>Connected</span>
              </span>
            ) : googleConfigured && hasPassword ? (
              <Button
                type="button"
                variant={showLinkFlow ? 'secondary' : 'primary'}
                size="sm"
                onClick={() => {
                  setShowLinkFlow((prev) => !prev);
                  setLinkError(null);
                  setLinkSuccess(null);
                }}
              >
                {showLinkFlow ? 'Cancel' : 'Link Google account'}
              </Button>
            ) : !googleConfigured ? (
              <span className="text-xs text-text-muted">
                Google Sign-In is not configured
              </span>
            ) : null}
          </div>

          {!isGoogleConnected && showLinkFlow && googleConfigured && hasPassword && (
            <div className="mt-4 space-y-4 border-t border-border-subtle pt-4">
              <p className="text-xs leading-relaxed text-text-secondary">
                Confirm your current Gaptera password first, then click Continue
                with Google using the account matching{' '}
                <strong className="font-semibold text-text-primary">
                  {user?.email}
                </strong>
                .
              </p>

              <div className="max-w-sm">
                <FormField
                  label="Current password"
                  name="currentPassword"
                  isPassword
                  autoComplete="current-password"
                  placeholder="Enter your current password"
                  value={currentPassword}
                  required
                  onChange={(event) => {
                    setCurrentPassword(event.target.value);
                    if (linkError) setLinkError(null);
                  }}
                />
              </div>

              <div className="max-w-sm">
                <GoogleSignInButton
                  purpose="link"
                  disabled={!currentPassword}
                  onCredential={handleLinkGoogleCredential}
                  onError={(message) => setLinkError(message)}
                />
                {!currentPassword && (
                  <p className="mt-1.5 text-[11px] text-text-muted">
                    Enter your current password above to enable the Google
                    linking button.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </Card>

      {/* Onboarding & Contextual Walkthrough Controls */}
      <Card className="border-border-subtle bg-surface p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Compass className="h-4 w-4 text-violet-ink" aria-hidden="true" />
            <h2 className="font-display text-base font-bold text-text-primary">
              Guided Onboarding
            </h2>
          </div>
          {!isLoading && onboarding && (
            <Badge
              tone={
                onboarding.tutorialStatus === 'completed' ? 'mint' : 'violet'
              }
            >
              Walkthrough:{' '}
              {isGuideActive && isPaused
                ? 'Paused'
                : (STATUS_LABELS[onboarding.tutorialStatus] ??
                  onboarding.tutorialStatus)}
            </Badge>
          )}
        </div>

        <p className="mt-1.5 max-w-[65ch] text-sm text-text-secondary">
          Follow contextual popovers anchored directly to Gaptera’s tools as
          you upload materials, structure concepts, practice Feynman recall,
          build your 3D Memory Palace, and review scheduled revisions. Replaying
          never erases your learning progress or completed milestones.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border-subtle bg-canvas/70 p-4">
            <div>
              <h3 className="font-display text-sm font-bold text-text-primary">
                Interactive Walkthrough
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                {isGuideActive && isPaused
                  ? 'Your contextual walkthrough is paused. Resume right where you left off or replay from the beginning.'
                  : 'Restart the contextual guide anytime to revisit each step of Gaptera’s active-learning workflow.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isGuideActive && isPaused && (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  onClick={handleResume}
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Resume walkthrough</span>
                </Button>
              )}
              <Button
                type="button"
                variant={isGuideActive && isPaused ? 'secondary' : 'primary'}
                size="sm"
                onClick={() => void handleReplay()}
                disabled={isLoading}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Replay guided tutorial</span>
              </Button>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-3 rounded-[var(--radius-md)] border border-border-subtle bg-canvas/70 p-4">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-text-primary">
                  Onboarding Milestones
                </h3>
                <span className="text-xs font-semibold text-violet-ink">
                  {completedCount} of {TOTAL_MILESTONES} completed
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                Milestones are tracked automatically from your real study
                activity and stay preserved even if you replay the walkthrough.
              </p>
            </div>
            <div className="space-y-2">
              <ProgressBar
                value={percent}
                accent={completedCount === TOTAL_MILESTONES ? 'mint' : 'violet'}
                label="Completed onboarding milestones"
              />
              {completedCount === TOTAL_MILESTONES && (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-mint-ink">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>All core workflows completed</span>
                </span>
              )}
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
