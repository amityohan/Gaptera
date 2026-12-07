import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Check,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  formatRoomSectionLabel,
  LANDMARK_STATUS_META,
  PALACE_OBJECTS_BY_ID,
  type RoomObjectState,
  type TopicConceptEntry,
} from '../../utils/memoryPalaceLayout';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface CustomizeObjectPanelProps {
  selectedObject: RoomObjectState | null;
  topicConcepts: TopicConceptEntry[];
  currentSectionId: string;
  isSaving: boolean;
  isRemoving: boolean;
  actionError: string | null;
  onSaveAssignment: (params: {
    conceptId: string;
    personalMemoryAssociation: string;
    confirmReassign: boolean;
  }) => Promise<boolean>;
  onRemoveAssignment: (assignmentId: string) => Promise<void>;
  onClose?: () => void;
}

export function CustomizeObjectPanel({
  selectedObject,
  topicConcepts,
  currentSectionId,
  isSaving,
  isRemoving,
  actionError,
  onSaveAssignment,
  onRemoveAssignment,
  onClose,
}: CustomizeObjectPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [pickedConceptId, setPickedConceptId] = useState<string>('');
  const [memoryAssociation, setMemoryAssociation] = useState('');
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  // Sync form state whenever the user selects a different physical object or its assignment changes
  useEffect(() => {
    setSearchQuery('');
    setSaveNotice(null);
    if (selectedObject?.assignment) {
      setPickedConceptId(selectedObject.assignment.conceptId);
      setMemoryAssociation(
        selectedObject.assignment.personalMemoryAssociation ?? '',
      );
    } else {
      setPickedConceptId('');
      setMemoryAssociation('');
    }
  }, [
    selectedObject?.objectDef.objectId,
    selectedObject?.assignment?.id,
    selectedObject?.assignment?.conceptId,
    selectedObject?.assignment?.personalMemoryAssociation,
  ]);

  const filteredConcepts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return topicConcepts;
    return topicConcepts.filter(
      (entry) =>
        entry.concept.title.toLowerCase().includes(q) ||
        (entry.subtopicTitle?.toLowerCase().includes(q) ?? false),
    );
  }, [searchQuery, topicConcepts]);

  const pickedConceptEntry = useMemo(
    () => topicConcepts.find((c) => c.concept.id === pickedConceptId) ?? null,
    [pickedConceptId, topicConcepts],
  );

  if (!selectedObject) {
    return (
      <Card className="border-violet-border bg-surface-violet/35 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-violet-border bg-surface text-violet-ink">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-display text-sm font-bold text-text-primary">
              Customize your Memory Palace
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-text-secondary">
              Click or tap any physical object in the room—such as the sofa,
              bookshelf, desk, globe, or lamp—to anchor a concept to it and add
              your own memory association.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  const currentAssignment = selectedObject.assignment;
  const currentConceptId = currentAssignment?.conceptId ?? null;

  // Detect whether saving requires an explicit move or overwrite confirmation
  const pickedExistingAssignment = pickedConceptEntry?.assignment ?? null;
  const conceptAssignedElsewhere = Boolean(
    pickedExistingAssignment &&
      (pickedExistingAssignment.objectId !== selectedObject.objectDef.objectId ||
        pickedExistingAssignment.roomSectionId !== currentSectionId),
  );
  const objectHasDifferentConcept = Boolean(
    currentConceptId &&
      pickedConceptId &&
      currentConceptId !== pickedConceptId,
  );
  const needsReassignConfirmation =
    conceptAssignedElsewhere || objectHasDifferentConcept;

  const isSameConceptUpdate = Boolean(
    currentAssignment && pickedConceptId === currentAssignment.conceptId,
  );

  const existingLocationLabel = pickedExistingAssignment
    ? `${PALACE_OBJECTS_BY_ID[pickedExistingAssignment.objectId]?.objectLabel ?? pickedExistingAssignment.objectId}${
        pickedExistingAssignment.roomSectionId !== currentSectionId
          ? ` (${formatRoomSectionLabel(pickedExistingAssignment.roomSectionId)})`
          : ''
      }`
    : null;

  const handleSubmit = async (confirmReassign: boolean) => {
    if (!pickedConceptId || isSaving) return;
    setSaveNotice(null);
    const ok = await onSaveAssignment({
      conceptId: pickedConceptId,
      personalMemoryAssociation: memoryAssociation.trim(),
      confirmReassign,
    });
    if (ok) {
      setSaveNotice('Saved to your Memory Palace.');
    }
  };

  return (
    <Card className="overflow-hidden border-violet-border bg-surface">
      <div className="border-b border-violet-border bg-surface-violet/50 px-4 py-3.5 sm:px-5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={currentAssignment ? 'mint' : 'neutral'}>
                {currentAssignment ? 'Assigned Landmark' : 'Unassigned Object'}
              </Badge>
              <span className="text-[11px] font-medium text-text-muted">
                {selectedObject.objectDef.areaLabel}
              </span>
            </div>
            <h2 className="font-display mt-1.5 text-base font-extrabold tracking-tight text-text-primary">
              {selectedObject.objectDef.objectLabel}
            </h2>
            {selectedObject.concept && selectedObject.status ? (
              <p className="mt-0.5 text-xs text-text-secondary">
                Currently holds:{' '}
                <span className="font-semibold text-text-primary">
                  {selectedObject.concept.title}
                </span>{' '}
                ({LANDMARK_STATUS_META[selectedObject.status].label})
              </p>
            ) : (
              <p className="mt-0.5 text-xs text-text-secondary">
                Choose a concept from this topic to anchor here.
              </p>
            )}
          </div>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assignment panel"
              className="rounded-md p-1 text-text-muted transition-colors hover:bg-surface-subtle hover:text-text-primary"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      <div data-tour-id="palace-assign-form" className="space-y-4 p-4 sm:p-5">
        {/* Searchable concept list (titles only — never reveals full definitions) */}
        <div className="space-y-2">
          <label
            htmlFor="palace-concept-search"
            className="block text-xs font-semibold text-text-primary"
          >
            Select Concept
          </label>
          <div className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              id="palace-concept-search"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter concepts in this topic…"
              className="w-full rounded-[var(--radius-sm)] border border-border-strong bg-surface py-1.5 pr-3 pl-8 text-xs text-text-primary placeholder:text-text-muted focus:border-violet focus:outline-none"
            />
          </div>

          <div
            role="listbox"
            aria-label="Available topic concepts"
            className="max-h-[190px] space-y-1 overflow-y-auto rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/40 p-1.5"
          >
            {filteredConcepts.length === 0 ? (
              <p className="px-2 py-3 text-center text-xs text-text-muted">
                No matching concepts in this topic.
              </p>
            ) : (
              filteredConcepts.map((entry) => {
                const isPicked = pickedConceptId === entry.concept.id;
                const assignedHere =
                  entry.assignment &&
                  entry.assignment.objectId ===
                    selectedObject.objectDef.objectId &&
                  entry.assignment.roomSectionId === currentSectionId;
                const assignedOther =
                  entry.assignment && !assignedHere ? entry.assignment : null;

                return (
                  <button
                    key={entry.concept.id}
                    type="button"
                    role="option"
                    aria-selected={isPicked}
                    onClick={() => {
                      setPickedConceptId(entry.concept.id);
                      setSaveNotice(null);
                      if (
                        entry.assignment &&
                        entry.assignment.conceptId !== currentConceptId &&
                        !memoryAssociation.trim()
                      ) {
                        setMemoryAssociation(
                          entry.assignment.personalMemoryAssociation ?? '',
                        );
                      }
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left transition-colors ${
                      isPicked
                        ? 'border-violet bg-surface-violet text-text-primary'
                        : 'border-transparent bg-surface hover:border-border-subtle'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-text-primary">
                        {entry.concept.title}
                      </p>
                      {assignedHere ? (
                        <p className="truncate text-[10px] font-medium text-mint-ink">
                          Assigned to this object
                        </p>
                      ) : assignedOther ? (
                        <p className="truncate text-[10px] text-amber-ink">
                          Assigned to{' '}
                          {PALACE_OBJECTS_BY_ID[assignedOther.objectId]
                            ?.objectLabel ?? assignedOther.objectId}
                          {assignedOther.roomSectionId !== currentSectionId
                            ? ` · ${formatRoomSectionLabel(assignedOther.roomSectionId)}`
                            : ''}
                        </p>
                      ) : (
                        <p className="truncate text-[10px] text-text-muted">
                          {entry.subtopicTitle
                            ? `${entry.subtopicTitle} · Unassigned`
                            : 'Unassigned'}
                        </p>
                      )}
                    </div>
                    {isPicked ? (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-violet-ink"
                        aria-hidden="true"
                      />
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Optional personal memory association */}
        <div className="space-y-1.5">
          <label
            htmlFor="palace-memory-cue"
            className="block text-xs font-semibold text-text-primary"
          >
            Personal Memory Association{' '}
            <span className="font-normal text-text-muted">(optional)</span>
          </label>
          <textarea
            id="palace-memory-cue"
            rows={3}
            maxLength={500}
            value={memoryAssociation}
            onChange={(e) => {
              setMemoryAssociation(e.target.value);
              setSaveNotice(null);
            }}
            placeholder="e.g., The different shelves remind me of the different network layers."
            className="w-full resize-none rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-2 text-xs leading-relaxed text-text-primary placeholder:text-text-muted focus:border-violet focus:outline-none"
          />
          <p className="text-[11px] text-text-muted">
            Shown as a recall cue in Practice Mode without revealing the full
            concept explanation.
          </p>
        </div>

        {/* Explicit Reassignment Warning (never silently overwrite) */}
        {needsReassignConfirmation ? (
          <div
            role="status"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-amber-border bg-surface-amber p-3 text-xs text-amber-ink"
          >
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-1">
              {conceptAssignedElsewhere && existingLocationLabel ? (
                <p>
                  <span className="font-semibold text-text-primary">
                    {pickedConceptEntry?.concept.title}
                  </span>{' '}
                  is currently assigned to{' '}
                  <span className="font-semibold text-text-primary">
                    {existingLocationLabel}
                  </span>
                  . Confirming will move it to{' '}
                  <span className="font-semibold text-text-primary">
                    {selectedObject.objectDef.objectLabel}
                  </span>
                  .
                </p>
              ) : null}
              {objectHasDifferentConcept && selectedObject.concept ? (
                <p>
                  This object currently holds{' '}
                  <span className="font-semibold text-text-primary">
                    {selectedObject.concept.title}
                  </span>
                  . Confirming will replace its assignment (its learning
                  progress remains preserved).
                </p>
              ) : null}
            </div>
          </div>
        ) : null}

        {actionError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3 py-2 text-xs text-coral-ink"
          >
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
              aria-hidden="true"
            />
            <span>{actionError}</span>
          </div>
        ) : null}

        {saveNotice ? (
          <div
            role="status"
            className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-3 py-2 text-xs font-medium text-mint-ink"
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{saveNotice}</span>
          </div>
        ) : null}

        {/* Actions */}
        <div className="flex flex-col gap-2">
          <Button
            variant="primary"
            size="md"
            disabled={!pickedConceptId || isSaving || isRemoving}
            onClick={() => void handleSubmit(needsReassignConfirmation)}
            className="w-full justify-center"
          >
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Saving…</span>
              </>
            ) : needsReassignConfirmation ? (
              <>
                <ArrowRightLeft className="h-4 w-4" aria-hidden="true" />
                <span>
                  {conceptAssignedElsewhere
                    ? 'Move Concept Here'
                    : 'Replace Assignment'}
                </span>
              </>
            ) : isSameConceptUpdate ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Save Memory Association</span>
              </>
            ) : (
              <>
                <MapPin className="h-4 w-4" aria-hidden="true" />
                <span>Assign Concept</span>
              </>
            )}
          </Button>

          {currentAssignment ? (
            <Button
              variant="secondary"
              size="sm"
              disabled={isSaving || isRemoving}
              onClick={() => void onRemoveAssignment(currentAssignment.id)}
              className="w-full justify-center text-coral-ink hover:border-coral-border hover:bg-surface-coral"
            >
              {isRemoving ? (
                <>
                  <Loader2
                    className="h-3.5 w-3.5 animate-spin"
                    aria-hidden="true"
                  />
                  <span>Removing…</span>
                </>
              ) : (
                <>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove Assignment</span>
                </>
              )}
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
