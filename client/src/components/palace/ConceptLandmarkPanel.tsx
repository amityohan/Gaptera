import {
  AlertCircle,
  BookOpen,
  Brain,
  ChevronDown,
  ChevronUp,
  Eye,
  FileText,
  Image as ImageIcon,
  Lightbulb,
  Loader2,
  MapPin,
  Sparkles,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { getVisualAssetImageUrl } from '../../services/learning.service';
import { formatMaterialDate } from '../../utils/materialFormatters';
import {
  formatLocalDateTime,
  formatRevisionInterval,
} from '../../utils/revisionFormatters';
import {
  LANDMARK_STATUS_META,
  type RoomObjectState,
} from '../../utils/memoryPalaceLayout';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface ConceptLandmarkPanelProps {
  materialId: string;
  landmark: RoomObjectState | null;
  hasAnyAssignmentsInRoom: boolean;
  isStartingRecall: boolean;
  recallError: string | null;
  onRecallConcept: (landmark: RoomObjectState) => void;
  onViewSourcePage: (pageNumber: number) => void;
  onSwitchToCustomize?: () => void;
  onClose?: () => void;
}

export function ConceptLandmarkPanel({
  materialId,
  landmark,
  hasAnyAssignmentsInRoom,
  isStartingRecall,
  recallError,
  onRecallConcept,
  onViewSourcePage,
  onSwitchToCustomize,
  onClose,
}: ConceptLandmarkPanelProps) {
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  // Always hide the answer when switching to a different landmark so recall stays active
  useEffect(() => {
    setIsReviewOpen(false);
  }, [landmark?.concept?.id]);

  if (!landmark || !landmark.concept || !landmark.status || !landmark.assignment) {
    return (
      <Card className="p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint text-mint-ink">
            <MapPin className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-text-primary">
              {hasAnyAssignmentsInRoom
                ? 'Select an assigned landmark'
                : 'No landmarks placed in this room yet'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-text-secondary">
              {hasAnyAssignmentsInRoom
                ? 'Click or tap any assigned object with a status marker in the 3D room—or pick one from the landmark list below—to recall it in your own words.'
                : 'Switch to Customize Palace mode and click any physical object in the room to create your first spatial concept association.'}
            </p>
            {!hasAnyAssignmentsInRoom && onSwitchToCustomize ? (
              <div className="mt-3">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={onSwitchToCustomize}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Customize Palace</span>
                </Button>
              </div>
            ) : null}
          </div>
        </div>
      </Card>
    );
  }

  const statusMeta = LANDMARK_STATUS_META[landmark.status];
  const primaryPage = landmark.concept.sourcePages[0]?.pageNumber ?? null;
  const attemptCount = landmark.progress?.attemptCount ?? 0;
  const lastAssessedAt = landmark.progress?.lastAssessedAt ?? null;
  const nextRevisionAt = landmark.progress?.nextRevisionAt ?? null;
  const revisionIntervalMinutes =
    landmark.progress?.revisionIntervalMinutes ?? 0;
  const isDueForRevision = landmark.progress?.isDueForRevision === true;
  const memoryCue = landmark.assignment.personalMemoryAssociation.trim();

  return (
    <Card className="overflow-hidden border-border-strong bg-surface">
      <div className="border-b border-border-subtle bg-surface-elevated/70 px-4 py-3.5 sm:px-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={statusMeta.badgeTone}>{statusMeta.label}</Badge>
              {isDueForRevision ? (
                <Badge tone="amber">Due for revision</Badge>
              ) : null}
              <span className="text-[11px] font-medium text-text-muted">
                {landmark.objectDef.objectLabel} · {landmark.objectDef.areaLabel}
              </span>
            </div>
            <h2 className="font-display mt-2 text-base font-extrabold tracking-tight text-text-primary">
              {landmark.concept.title}
            </h2>
            {landmark.subtopicTitle ? (
              <p className="mt-0.5 text-xs text-text-secondary">
                Subtopic: {landmark.subtopicTitle}
              </p>
            ) : null}
          </div>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close concept panel"
              className="rounded-md p-1 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {/* Optional personal memory association cue (never reveals full explanation) */}
        {memoryCue ? (
          <div className="rounded-[var(--radius-sm)] border border-amber-border bg-surface-amber/60 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-ink">
              <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Your Memory Cue</span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-text-primary">
              {memoryCue}
            </p>
          </div>
        ) : null}

        {/* Progress facts */}
        <div className="grid grid-cols-2 gap-2.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/50 p-3 text-xs">
          <div>
            <p className="text-[11px] text-text-muted">Learning attempts</p>
            <p className="mt-0.5 font-semibold text-text-primary">
              {attemptCount === 0
                ? 'Not yet practiced'
                : `${attemptCount} ${attemptCount === 1 ? 'attempt' : 'attempts'}`}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-text-muted">Last assessed</p>
            <p className="mt-0.5 font-semibold text-text-primary">
              {lastAssessedAt ? formatMaterialDate(lastAssessedAt) : '—'}
            </p>
          </div>
          {nextRevisionAt ? (
            <div className="col-span-2 border-t border-border-subtle pt-2">
              <p className="text-[11px] text-text-muted">Next revision</p>
              <p className="mt-0.5 font-semibold text-text-primary">
                {formatLocalDateTime(nextRevisionAt)}
                {revisionIntervalMinutes > 0
                  ? ` · Interval ${formatRevisionInterval(revisionIntervalMinutes)}`
                  : ''}
              </p>
            </div>
          ) : null}
        </div>

        <p className="text-xs leading-relaxed text-text-secondary">
          {statusMeta.description}. Try recalling this concept from memory
          before opening the explanation.
        </p>

        {recallError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3 py-2 text-xs text-coral-ink"
          >
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{recallError}</span>
          </div>
        ) : null}

        {/* Learning actions */}
        <div className="flex flex-col gap-2">
          <Button
            variant="primary"
            size="md"
            disabled={isStartingRecall}
            onClick={() => onRecallConcept(landmark)}
            className="w-full justify-center"
          >
            {isStartingRecall ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Starting Recall Session…</span>
              </>
            ) : (
              <>
                <Brain className="h-4 w-4" aria-hidden="true" />
                <span>Recall Concept</span>
              </>
            )}
          </Button>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setIsReviewOpen((prev) => !prev)}
              aria-expanded={isReviewOpen}
              className="w-full justify-center"
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isReviewOpen ? 'Hide Review' : 'Review Concept'}</span>
              {isReviewOpen ? (
                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => onViewSourcePage(primaryPage ?? 1)}
              className="w-full justify-center"
            >
              <FileText className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {primaryPage
                  ? `View Source (p. ${primaryPage})`
                  : 'View Source Material'}
              </span>
            </Button>
          </div>
        </div>

        {/* Collapsible Review Concept section */}
        {isReviewOpen ? (
          <div className="space-y-3 rounded-[var(--radius-md)] border border-violet-border bg-surface-violet/40 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-violet-ink">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Structured Explanation</span>
            </div>
            {landmark.concept.explanation ? (
              <p className="text-xs leading-relaxed text-text-primary">
                {landmark.concept.explanation}
              </p>
            ) : (
              <p className="text-xs italic text-text-muted">
                No detailed explanation recorded for this concept.
              </p>
            )}

            {landmark.concept.keyPoints &&
            landmark.concept.keyPoints.length > 0 ? (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Key Points
                </p>
                <ul className="mt-1.5 space-y-1 text-xs text-text-secondary">
                  {landmark.concept.keyPoints.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-1.5">
                      <Sparkles
                        className="mt-0.5 h-3 w-3 shrink-0 text-violet-ink"
                        aria-hidden="true"
                      />
                      <span>{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {landmark.concept.keyTerms &&
            landmark.concept.keyTerms.length > 0 ? (
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  Key Terms
                </p>
                <dl className="mt-1.5 space-y-1.5 text-xs">
                  {landmark.concept.keyTerms.map((kt, idx) => (
                    <div key={idx}>
                      <dt className="font-semibold text-text-primary">
                        {kt.term}
                      </dt>
                      <dd className="text-text-secondary">{kt.definition}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            {landmark.relatedVisuals.length > 0 ? (
              <div className="space-y-2 border-t border-border-subtle pt-2.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                  <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Related Visual Material</span>
                </div>
                {landmark.relatedVisuals.map((visual) => (
                  <div
                    key={visual.id}
                    className="overflow-hidden rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-2.5"
                  >
                    <p className="text-xs font-semibold text-text-primary">
                      {visual.title}
                    </p>
                    <img
                      src={getVisualAssetImageUrl(
                        materialId,
                        visual.materialVisualAssetId,
                      )}
                      alt={visual.title}
                      loading="lazy"
                      className="mt-2 max-h-40 w-full rounded border border-border-subtle bg-surface-elevated object-contain"
                    />
                    {visual.educationalTakeaway ? (
                      <p className="mt-2 text-[11px] leading-relaxed text-text-secondary">
                        {visual.educationalTakeaway}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
