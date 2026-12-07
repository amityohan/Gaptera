import {
  AlertCircle,
  AlertTriangle,
  Check,
  Home,
  Loader2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { PalaceEnvironmentId } from '../../types/learning';
import {
  PALACE_ENVIRONMENT_META_BY_ID,
  PALACE_ENVIRONMENTS,
} from '../../utils/memoryPalaceLayout';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface RoomEnvironmentPickerProps {
  topicTitle: string;
  currentEnvironmentId: PalaceEnvironmentId | null;
  existingAssignmentCount: number;
  isSaving: boolean;
  errorMessage: string | null;
  onSelectEnvironment: (params: {
    environmentId: PalaceEnvironmentId;
    confirmClearAssignments: boolean;
  }) => Promise<boolean>;
  onCancel?: () => void;
}

/**
 * Lightweight static isometric SVG architectural previews derived from each
 * implemented 3D room's palette and furniture layout (no extra WebGL canvases).
 */
function EnvironmentPreviewSvg({ id }: { id: PalaceEnvironmentId }) {
  if (id === 'bedroom') {
    return (
      <svg
        viewBox="0 0 240 140"
        className="h-32 w-full rounded-[var(--radius-sm)] border border-border-subtle bg-[#eef1f8] dark:bg-[#1e2334]"
        aria-hidden="true"
      >
        {/* Floor diamond */}
        <polygon points="120,126 36,84 120,42 204,84" fill="#d2b38c" />
        {/* Left wall (muted blue-lavender) */}
        <polygon points="36,84 36,28 120,2 120,42" fill="#8596b8" />
        {/* Back wall */}
        <polygon points="120,42 120,2 204,28 204,84" fill="#95a1c2" />
        {/* Window + curtains */}
        <polygon points="54,60 54,32 82,22 82,50" fill="#e6f2fc" stroke="#f7f3ec" strokeWidth="2.5" />
        {/* Bed + lavender throw */}
        <polygon points="74,82 108,65 138,80 104,97" fill="#f6f1e9" stroke="#b48a64" strokeWidth="2" />
        <polygon points="90,90 124,73 138,80 104,97" fill="#958bb8" />
        {/* Wardrobe */}
        <polygon points="44,86 44,50 64,60 64,96" fill="#ebe4da" stroke="#c49b74" strokeWidth="1.5" />
        {/* Study desk */}
        <polygon points="142,66 176,82 162,90 128,74" fill="#d2ab84" stroke="#a87e58" strokeWidth="1.5" />
        {/* Wall posters */}
        <rect x="148" y="26" width="14" height="18" rx="1.5" fill="#f7f2ea" stroke="#b48a64" strokeWidth="1.5" />
        <rect x="166" y="31" width="14" height="18" rx="1.5" fill="#f7f2ea" stroke="#b48a64" strokeWidth="1.5" />
      </svg>
    );
  }

  if (id === 'library') {
    return (
      <svg
        viewBox="0 0 240 140"
        className="h-32 w-full rounded-[var(--radius-sm)] border border-border-subtle bg-[#efe9df] dark:bg-[#1c2320]"
        aria-hidden="true"
      >
        {/* Dark walnut floor diamond */}
        <polygon points="120,126 36,84 120,42 204,84" fill="#9a6c47" />
        {/* Heritage rug */}
        <polygon points="120,112 68,86 120,60 172,86" fill="#8c4f43" stroke="#eadec8" strokeWidth="3" />
        {/* Forest-green walls */}
        <polygon points="36,84 36,28 120,2 120,42" fill="#52705b" />
        <polygon points="120,42 120,2 204,28 204,84" fill="#5d7c66" />
        {/* Tall walnut bookcases */}
        <polygon points="84,58 84,18 128,32 128,72" fill="#6e482c" stroke="#cfa555" strokeWidth="1.2" />
        <polygon points="44,84 44,44 68,56 68,96" fill="#6e482c" />
        {/* Blackboard */}
        <polygon points="142,58 142,30 184,44 184,72" fill="#2c3e35" stroke="#7d5334" strokeWidth="2.5" />
        {/* Cognac armchair */}
        <polygon points="78,94 96,85 110,92 92,102" fill="#9e5a3c" />
        {/* Writing desk with emerald lamp */}
        <polygon points="124,84 162,66 184,78 146,96" fill="#7d5334" />
        <circle cx="164" cy="70" r="4.5" fill="#2f7a53" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 240 140"
      className="h-32 w-full rounded-[var(--radius-sm)] border border-border-subtle bg-[#f4eee4] dark:bg-[#1a2224]"
      aria-hidden="true"
    >
      {/* Honey-oak floor diamond */}
      <polygon points="120,126 36,84 120,42 204,84" fill="#c99c6e" />
      {/* Cream & terracotta rug */}
      <polygon points="110,112 64,89 106,68 152,91" fill="#efe6d6" stroke="#c97457" strokeWidth="2.5" />
      {/* Sage-teal walls */}
      <polygon points="36,84 36,28 120,2 120,42" fill="#6f9a97" />
      <polygon points="120,42 120,2 204,28 204,84" fill="#78a3a0" />
      {/* Window + cream curtains */}
      <polygon points="52,62 52,32 82,22 82,52" fill="#d8eef9" stroke="#f5f0e6" strokeWidth="2.5" />
      {/* Bookshelf */}
      <polygon points="94,54 94,18 118,26 118,62" fill="#8f6343" />
      {/* Plush sofa */}
      <polygon points="62,84 94,68 112,77 80,93" fill="#efe5d5" stroke="#dfd1bc" strokeWidth="1.5" />
      {/* Coffee table */}
      <polygon points="94,94 116,83 132,91 110,102" fill="#c89769" />
      {/* Study desk */}
      <polygon points="146,66 184,84 166,93 128,75" fill="#c69567" />
    </svg>
  );
}

export function RoomEnvironmentPicker({
  topicTitle,
  currentEnvironmentId,
  existingAssignmentCount,
  isSaving,
  errorMessage,
  onSelectEnvironment,
  onCancel,
}: RoomEnvironmentPickerProps) {
  const [pendingTargetId, setPendingTargetId] =
    useState<PalaceEnvironmentId | null>(null);

  const handleChooseCard = async (targetId: PalaceEnvironmentId) => {
    if (isSaving) return;

    // If switching away from an existing room with assignments, require explicit confirmation
    if (
      currentEnvironmentId &&
      currentEnvironmentId !== targetId &&
      existingAssignmentCount > 0
    ) {
      setPendingTargetId(targetId);
      return;
    }

    setPendingTargetId(null);
    await onSelectEnvironment({
      environmentId: targetId,
      confirmClearAssignments: false,
    });
  };

  const handleConfirmSwitch = async () => {
    if (!pendingTargetId || isSaving) return;
    const ok = await onSelectEnvironment({
      environmentId: pendingTargetId,
      confirmClearAssignments: true,
    });
    if (ok) {
      setPendingTargetId(null);
    }
  };

  return (
    <Card className="p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint text-mint-ink">
            <Home className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-lg font-extrabold tracking-tight text-text-primary">
              {currentEnvironmentId
                ? `Change Room for "${topicTitle}"`
                : `Choose a Room for "${topicTitle}"`}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-text-secondary">
              Pick the miniature 3D space where you want to anchor concepts for
              this topic. Each room has its own distinct furniture and
              landmarks.
            </p>
          </div>
        </div>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close room picker"
            className="rounded-md p-1.5 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Confirmation dialog when changing a room that has existing assignments */}
      {pendingTargetId ? (
        <div
          role="alertdialog"
          aria-labelledby="confirm-room-change-title"
          className="mt-4 rounded-[var(--radius-md)] border border-amber-border bg-surface-amber p-4"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-amber-ink"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <h3
                id="confirm-room-change-title"
                className="font-display text-sm font-bold text-text-primary"
              >
                Switch to {PALACE_ENVIRONMENT_META_BY_ID[pendingTargetId].name}{' '}
                and clear {existingAssignmentCount}{' '}
                {existingAssignmentCount === 1 ? 'assignment' : 'assignments'}?
              </h3>
              <p className="text-xs leading-relaxed text-text-secondary">
                Changing the room environment will clear your existing physical
                object assignments for{' '}
                <span className="font-semibold text-text-primary">
                  {topicTitle}
                </span>{' '}
                so you can place concepts on objects in the new room. All
                concept learning progress, assessment history, and completed
                learning sessions remain fully preserved.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isSaving}
                  onClick={() => void handleConfirmSwitch()}
                >
                  {isSaving ? (
                    <>
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                      <span>Switching Room…</span>
                    </>
                  ) : (
                    <span>Confirm &amp; Change Room</span>
                  )}
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isSaving}
                  onClick={() => setPendingTargetId(null)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {errorMessage ? (
        <div
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3.5 py-2.5 text-xs text-coral-ink"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <div className="mt-5 grid gap-4 md:grid-cols-3">
        {PALACE_ENVIRONMENTS.map((env) => {
          const isCurrent = currentEnvironmentId === env.id;
          return (
            <div
              key={env.id}
              className={`flex flex-col justify-between rounded-[var(--radius-md)] border p-4 transition-colors ${
                isCurrent
                  ? 'border-violet bg-surface-violet/45'
                  : 'border-border-strong bg-surface hover:border-violet-border'
              }`}
            >
              <div>
                <EnvironmentPreviewSvg id={env.id} />
                <div className="mt-3 flex items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-bold text-text-primary">
                    {env.name}
                  </h3>
                  <Badge tone={env.accentTone}>{env.tagline}</Badge>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">
                  {env.description}
                </p>
                <p className="mt-2 text-[11px] font-medium text-text-muted">
                  {env.objectCount} selectable physical objects
                </p>
              </div>

              <div className="mt-4">
                <Button
                  data-tour-id={
                    env.id === 'living_room'
                      ? 'palace-select-room-btn'
                      : undefined
                  }
                  variant={isCurrent ? 'secondary' : 'primary'}
                  size="sm"
                  disabled={isSaving || isCurrent}
                  onClick={() => void handleChooseCard(env.id)}
                  className="w-full justify-center"
                >
                  {isCurrent ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Current Room</span>
                    </>
                  ) : (
                    <span>Select {env.name}</span>
                  )}
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
