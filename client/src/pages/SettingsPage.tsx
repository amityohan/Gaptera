import {
  CheckCircle2,
  Compass,
  Play,
  RotateCcw,
  Settings,
} from 'lucide-react';
import { useNavigate } from 'react-router';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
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
  const { onboarding, isLoading, isGuideActive, isPaused, replayTour, resumeGuide } =
    useOnboarding();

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
