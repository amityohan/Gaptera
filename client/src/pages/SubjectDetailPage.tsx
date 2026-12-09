import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CalendarClock,
  Compass,
  FolderPlus,
  Loader2,
  Pencil,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { UploadMaterialDialog } from '../components/materials/UploadMaterialDialog';
import { SubjectPalaceView } from '../components/palace/SubjectPalaceView';
import { AddExistingMaterialsDialog } from '../components/subjects/AddExistingMaterialsDialog';
import { DeleteSubjectDialog } from '../components/subjects/DeleteSubjectDialog';
import { SubjectFormDialog } from '../components/subjects/SubjectFormDialog';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import { createLearningSession } from '../services/learning.service';
import {
  addMaterialsToSubject,
  assignMaterialSubject,
  deleteSubject,
  getSubjectDetail,
  removeMaterialFromSubject,
  updateSubject,
} from '../services/subject.service';
import type { ConceptGapStatus } from '../types/learning';
import {
  getSubjectColorMeta,
  getSubjectIcon,
  type SubjectColorId,
  type SubjectDetailResponse,
  type SubjectIconId,
  type SubjectRevisionItem,
} from '../types/subject';
import { formatLocalDateTime } from '../utils/revisionFormatters';

type SubjectTab = 'materials' | 'palace' | 'progress' | 'revision';

const STATUS_BADGE: Record<
  ConceptGapStatus,
  { label: string; tone: 'mint' | 'amber' | 'coral' | 'blue' }
> = {
  covered: { label: 'Covered', tone: 'mint' },
  partial: { label: 'Partial', tone: 'amber' },
  incorrect: { label: 'Incorrect', tone: 'coral' },
  missing: { label: 'Missing', tone: 'blue' },
};

export function SubjectDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawTab = searchParams.get('tab');
  const activeTab: SubjectTab =
    rawTab === 'palace' || rawTab === 'progress' || rawTab === 'revision'
      ? rawTab
      : 'materials';

  const [detail, setDetail] = useState<SubjectDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [addExistingOpen, setAddExistingOpen] = useState(false);
  const [isAddingExisting, setIsAddingExisting] = useState(false);
  const [addExistingError, setAddExistingError] = useState<string | null>(null);

  const [busyMaterialId, setBusyMaterialId] = useState<string | null>(null);
  const [startingConceptId, setStartingConceptId] = useState<string | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);

  useDocumentTitle(detail ? detail.subject.name : 'Subject Details');

  const fetchDetail = useCallback(async () => {
    if (!id) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await getSubjectDetail(id);
      setDetail(res);
    } catch (error) {
      setLoadError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load subject details.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  const setTab = (tab: SubjectTab) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    if (tab !== 'palace') {
      next.delete('materialId');
      next.delete('topicId');
      next.delete('section');
      next.delete('objectId');
    }
    setSearchParams(next, { replace: true });
  };

  const handleEdit = async (values: {
    name: string;
    description: string;
    color: SubjectColorId;
    icon: SubjectIconId;
  }) => {
    if (!id) return;
    setIsSavingEdit(true);
    setEditError(null);
    try {
      await updateSubject(id, values);
      setEditOpen(false);
      await fetchDetail();
    } catch (error) {
      setEditError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to update subject.',
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!id) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteSubject(id);
      navigate('/subjects', { replace: true });
    } catch (error) {
      setDeleteError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to delete subject.',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const handleAddExisting = async (materialIds: string[]) => {
    if (!id) return;
    setIsAddingExisting(true);
    setAddExistingError(null);
    try {
      await addMaterialsToSubject(id, materialIds);
      setAddExistingOpen(false);
      await fetchDetail();
    } catch (error) {
      setAddExistingError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to add materials.',
      );
    } finally {
      setIsAddingExisting(false);
    }
  };

  const handleRemoveMaterial = async (materialId: string) => {
    if (!id) return;
    setBusyMaterialId(materialId);
    setActionError(null);
    try {
      await removeMaterialFromSubject(id, materialId);
      await fetchDetail();
    } catch (error) {
      setActionError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to remove material from subject.',
      );
    } finally {
      setBusyMaterialId(null);
    }
  };

  const handleMoveMaterial = async (
    materialId: string,
    targetSubjectId: string,
  ) => {
    if (!targetSubjectId) return;
    setBusyMaterialId(materialId);
    setActionError(null);
    try {
      await assignMaterialSubject(materialId, targetSubjectId);
      await fetchDetail();
    } catch (error) {
      setActionError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to move material.',
      );
    } finally {
      setBusyMaterialId(null);
    }
  };

  const handlePracticeRevision = async (
    materialId: string,
    conceptId: string,
  ) => {
    if (!id || startingConceptId) return;
    setStartingConceptId(conceptId);
    setActionError(null);
    try {
      const { session } = await createLearningSession(materialId, {
        conceptId,
        sessionPurpose: 'revision',
      });
      const returnPath = `/subjects/${encodeURIComponent(id)}?tab=revision`;
      navigate(
        `/learn/session/${encodeURIComponent(session.id)}?returnTo=${encodeURIComponent(returnPath)}`,
      );
    } catch (error) {
      setActionError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to start revision session.',
      );
    } finally {
      setStartingConceptId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-surface p-12 text-sm text-text-secondary">
        <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-ink" />
        Loading subject…
      </div>
    );
  }

  if (loadError || !detail) {
    return (
      <Card
        role="alert"
        className="border-coral-border bg-surface-coral p-6 text-sm text-coral-ink"
      >
        <div className="flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{loadError ?? 'Subject not found.'}</span>
        </div>
        <Link
          to="/subjects"
          className="mt-3 inline-flex items-center gap-1 text-xs font-semibold text-violet-ink hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Subjects</span>
        </Link>
      </Card>
    );
  }

  const { subject, stats } = detail;
  const colorMeta = getSubjectColorMeta(subject.color);
  const SubjectIcon = getSubjectIcon(subject.icon);

  const renderRevisionRow = (item: SubjectRevisionItem) => {
    const status = STATUS_BADGE[item.latestStatus];
    const isStarting = startingConceptId === item.conceptId;
    return (
      <div
        key={item.conceptId}
        className="flex flex-col justify-between gap-3 rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-3.5 sm:flex-row sm:items-center"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display text-sm font-bold text-text-primary">
              {item.conceptTitle}
            </span>
            <Badge tone={status.tone}>{status.label}</Badge>
          </div>
          <p className="mt-0.5 text-xs text-text-muted">
            {item.materialTitle} · {item.topicTitle} · Due{' '}
            {formatLocalDateTime(item.nextRevisionAt)}
          </p>
        </div>
        <Button
          variant="primary"
          size="sm"
          disabled={startingConceptId !== null}
          onClick={() =>
            void handlePracticeRevision(item.materialId, item.conceptId)
          }
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isStarting ? 'Starting…' : 'Practice'}</span>
        </Button>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <Link
        to="/subjects"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-secondary transition-colors hover:text-text-primary"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to Subjects</span>
      </Link>

      {/* Subject Header */}
      <Card className={`border ${colorMeta.border} bg-hero p-5 sm:p-6`}>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border ${colorMeta.border} ${colorMeta.softBg} ${colorMeta.ink}`}
            >
              <SubjectIcon className="h-6 w-6" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-2xl font-extrabold tracking-tight text-text-primary">
                {subject.name}
              </h1>
              {subject.description ? (
                <p className="mt-1 max-w-[62ch] text-sm text-text-secondary">
                  {subject.description}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={() => setUploadOpen(true)}
            >
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload PDF</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setAddExistingError(null);
                setAddExistingOpen(true);
              }}
            >
              <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Add Existing</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setEditError(null);
                setEditOpen(true);
              }}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                setDeleteError(null);
                setDeleteOpen(true);
              }}
            >
              <Trash2 className="h-3.5 w-3.5 text-coral-ink" aria-hidden="true" />
              <span>Delete</span>
            </Button>
          </div>
        </div>

        {/* Subject-Level Stats Strip */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-3">
            <p className="text-[11px] font-medium text-text-muted">Materials</p>
            <p className="font-display mt-0.5 text-lg font-extrabold text-text-primary tabular-nums">
              {stats.totalMaterials}
            </p>
            <p className="text-[11px] text-text-muted">
              {stats.structuredMaterials} structured
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-3">
            <p className="text-[11px] font-medium text-text-muted">Concepts</p>
            <p className="font-display mt-0.5 text-lg font-extrabold text-text-primary tabular-nums">
              {stats.totalActiveConcepts}
            </p>
            <p className="text-[11px] text-text-muted">
              {stats.assessedConcepts} assessed
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint/60 p-3">
            <p className="text-[11px] font-medium text-mint-ink">Covered</p>
            <p className="font-display mt-0.5 text-lg font-extrabold text-mint-ink tabular-nums">
              {stats.coveredPercent}%
            </p>
            <p className="text-[11px] text-mint-ink/80">
              {stats.coveredCount} concepts
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-amber-border bg-surface-amber/60 p-3">
            <p className="text-[11px] font-medium text-amber-ink">Due Revision</p>
            <p className="font-display mt-0.5 text-lg font-extrabold text-amber-ink tabular-nums">
              {stats.dueForRevisionCount}
            </p>
            <p className="text-[11px] text-amber-ink/80">
              {stats.overdueCount} overdue
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-3">
            <p className="text-[11px] font-medium text-text-muted">Sessions</p>
            <p className="font-display mt-0.5 text-lg font-extrabold text-text-primary tabular-nums">
              {stats.completedSessionsCount}
            </p>
            <p className="text-[11px] text-text-muted">completed</p>
          </div>
        </div>
      </Card>

      {actionError && (
        <Card
          role="alert"
          className="border-coral-border bg-surface-coral px-4 py-3 text-xs text-coral-ink"
        >
          {actionError}
        </Card>
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Subject sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-border-subtle pb-px"
      >
        {(
          [
            {
              id: 'materials' as const,
              label: `Materials (${stats.totalMaterials})`,
              icon: BookOpen,
            },
            {
              id: 'palace' as const,
              label: 'Memory Palace',
              icon: Compass,
            },
            {
              id: 'progress' as const,
              label: 'Progress',
              icon: TrendingUp,
            },
            {
              id: 'revision' as const,
              label: `Revision (${detail.revision.summary.totalDueNow})`,
              icon: CalendarClock,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={selected}
              data-tour-id={
                tab.id === 'palace' ? 'subject-palace-tab' : undefined
              }
              onClick={() => setTab(tab.id)}
              className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                selected
                  ? 'border-violet text-violet-ink'
                  : 'border-transparent text-text-secondary hover:text-text-primary'
              }`}
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Materials */}
      {activeTab === 'materials' && (
        <div className="space-y-3">
          {detail.materials.length === 0 ? (
            <Card className="border-border-subtle bg-surface p-8 text-center">
              <p className="font-display text-sm font-bold text-text-primary">
                No materials in {subject.name} yet
              </p>
              <p className="mt-1 text-xs text-text-secondary">
                Upload a new study PDF directly into this subject or add
                existing unassigned materials from your library.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => setUploadOpen(true)}
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Upload PDF</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setAddExistingOpen(true)}
                >
                  <FolderPlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add Existing</span>
                </Button>
              </div>
            </Card>
          ) : (
            detail.materials.map((entry) => {
              const isBusy = busyMaterialId === entry.material.id;
              return (
                <Card
                  key={entry.material.id}
                  className="flex flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/materials/${encodeURIComponent(entry.material.id)}`}
                        className="font-display truncate text-sm font-bold text-text-primary hover:text-violet-ink"
                      >
                        {entry.material.originalFileName}
                      </Link>
                      <Badge
                        tone={
                          entry.material.structuringStatus === 'ready'
                            ? 'mint'
                            : 'blue'
                        }
                      >
                        {entry.material.structuringStatus === 'ready'
                          ? `${entry.totalConcepts} concepts`
                          : 'Needs structuring'}
                      </Badge>
                      {entry.dueForRevisionCount > 0 && (
                        <Badge tone="amber">
                          {entry.dueForRevisionCount} due
                        </Badge>
                      )}
                    </div>

                    <div className="max-w-xs">
                      <ProgressBar
                        value={entry.coveredPercent}
                        accent={subject.color}
                        label={`Understanding for ${entry.material.originalFileName}`}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Link
                      to={`/materials/${encodeURIComponent(entry.material.id)}`}
                      className="inline-flex min-h-8 items-center rounded-[var(--radius-sm)] bg-violet px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-hover"
                    >
                      Open
                    </Link>

                    {entry.material.structuringStatus === 'ready' && (
                      <Link
                        to={`/memory-palace/${encodeURIComponent(entry.material.id)}`}
                        className="inline-flex min-h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint px-2.5 py-1.5 text-xs font-semibold text-mint-ink"
                      >
                        <Compass className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Palace</span>
                      </Link>
                    )}

                    {detail.otherSubjects.length > 0 && (
                      <select
                        aria-label={`Move ${entry.material.originalFileName} to another subject`}
                        disabled={isBusy}
                        defaultValue=""
                        onChange={(e) => {
                          if (e.target.value) {
                            void handleMoveMaterial(
                              entry.material.id,
                              e.target.value,
                            );
                          }
                        }}
                        className="h-8 rounded-[var(--radius-sm)] border border-border-strong bg-canvas px-2 text-xs text-text-secondary"
                      >
                        <option value="">Move to…</option>
                        {detail.otherSubjects.map((other) => (
                          <option key={other.id} value={other.id}>
                            {other.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isBusy}
                      onClick={() =>
                        void handleRemoveMaterial(entry.material.id)
                      }
                    >
                      Remove
                    </Button>
                  </div>
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* Tab 2: Combined Architectural Memory Palace */}
      {activeTab === 'palace' && (
        <SubjectPalaceView detail={detail} onRefreshSubject={fetchDetail} />
      )}

      {/* Tab 3: Subject-Level Progress */}
      {activeTab === 'progress' && (
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="font-display text-sm font-bold text-text-primary">
              Concept Mastery Breakdown
            </h2>
            <p className="mt-0.5 text-xs text-text-secondary">
              Aggregated across active generations of all materials in{' '}
              {subject.name}.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="rounded-[var(--radius-sm)] border border-mint-border bg-surface-mint p-3 text-center">
                <p className="text-lg font-extrabold text-mint-ink tabular-nums">
                  {stats.coveredCount}
                </p>
                <p className="text-[11px] font-semibold text-mint-ink">
                  Covered
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-amber-border bg-surface-amber p-3 text-center">
                <p className="text-lg font-extrabold text-amber-ink tabular-nums">
                  {stats.partialCount}
                </p>
                <p className="text-[11px] font-semibold text-amber-ink">
                  Partial
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral p-3 text-center">
                <p className="text-lg font-extrabold text-coral-ink tabular-nums">
                  {stats.incorrectCount}
                </p>
                <p className="text-[11px] font-semibold text-coral-ink">
                  Incorrect
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-blue-border bg-surface-blue p-3 text-center">
                <p className="text-lg font-extrabold text-blue-ink tabular-nums">
                  {stats.missingCount}
                </p>
                <p className="text-[11px] font-semibold text-blue-ink">
                  Missing
                </p>
              </div>
              <div className="rounded-[var(--radius-sm)] border border-border-subtle bg-canvas p-3 text-center">
                <p className="text-lg font-extrabold text-text-primary tabular-nums">
                  {stats.notAssessedCount}
                </p>
                <p className="text-[11px] font-semibold text-text-muted">
                  Not Assessed
                </p>
              </div>
            </div>
          </Card>

          {detail.materials.length > 0 && (
            <Card className="space-y-3 p-5">
              <h3 className="font-display text-sm font-bold text-text-primary">
                Progress by Material
              </h3>
              <div className="space-y-3">
                {detail.materials.map((m) => (
                  <div key={m.material.id} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-text-primary truncate">
                        {m.material.originalFileName}
                      </span>
                      <span className="shrink-0 text-text-muted">
                        {m.coveredCount}/{m.totalConcepts} covered
                      </span>
                    </div>
                    <ProgressBar
                      value={m.coveredPercent}
                      accent={subject.color}
                      label={`Progress for ${m.material.originalFileName}`}
                    />
                  </div>
                ))}
              </div>
            </Card>
          )}
        </div>
      )}

      {/* Tab 4: Subject-Scoped Revision Queue */}
      {activeTab === 'revision' && (
        <div className="space-y-4">
          {detail.revision.overdue.length === 0 &&
          detail.revision.dueToday.length === 0 &&
          detail.revision.upcoming.length === 0 &&
          detail.revision.notAssessed.length === 0 ? (
            <Card className="p-8 text-center text-xs text-text-secondary">
              No structured concepts available for revision in this subject yet.
            </Card>
          ) : (
            <>
              {detail.revision.overdue.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wide text-coral-ink">
                    Overdue ({detail.revision.overdue.length})
                  </h3>
                  {detail.revision.overdue.map(renderRevisionRow)}
                </section>
              )}

              {detail.revision.dueToday.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wide text-amber-ink">
                    Due Today ({detail.revision.dueToday.length})
                  </h3>
                  {detail.revision.dueToday.map(renderRevisionRow)}
                </section>
              )}

              {detail.revision.upcoming.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wide text-text-muted">
                    Upcoming ({detail.revision.upcoming.length})
                  </h3>
                  {detail.revision.upcoming.map(renderRevisionRow)}
                </section>
              )}

              {detail.revision.notAssessed.length > 0 && (
                <section className="space-y-2">
                  <h3 className="font-display text-xs font-bold uppercase tracking-wide text-text-muted">
                    Not Yet Assessed ({detail.revision.notAssessed.length})
                  </h3>
                  {detail.revision.notAssessed.slice(0, 10).map((item) => (
                    <div
                      key={item.conceptId}
                      className="flex flex-col justify-between gap-2 rounded-[var(--radius-sm)] border border-border-subtle bg-surface p-3.5 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-text-primary">
                          {item.conceptTitle}
                        </p>
                        <p className="text-xs text-text-muted">
                          {item.materialTitle} · {item.topicTitle}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={startingConceptId !== null}
                        onClick={() =>
                          void handlePracticeRevision(
                            item.materialId,
                            item.conceptId,
                          )
                        }
                      >
                        Start Practice
                      </Button>
                    </div>
                  ))}
                </section>
              )}
            </>
          )}
        </div>
      )}

      {/* Dialogs */}
      <SubjectFormDialog
        open={editOpen}
        initialSubject={subject}
        isSubmitting={isSavingEdit}
        errorMessage={editError}
        onClose={() => setEditOpen(false)}
        onSubmit={handleEdit}
      />

      <DeleteSubjectDialog
        subject={deleteOpen ? subject : null}
        materialCount={stats.totalMaterials}
        isDeleting={isDeleting}
        errorMessage={deleteError}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={handleDelete}
      />

      <AddExistingMaterialsDialog
        open={addExistingOpen}
        subjectName={subject.name}
        unassignedMaterials={detail.unassignedMaterials}
        isSubmitting={isAddingExisting}
        errorMessage={addExistingError}
        onClose={() => setAddExistingOpen(false)}
        onAdd={handleAddExisting}
      />

      <UploadMaterialDialog
        open={uploadOpen}
        subjectId={subject.id}
        onClose={() => setUploadOpen(false)}
        onUploaded={async () => {
          await fetchDetail();
        }}
      />
    </div>
  );
}
