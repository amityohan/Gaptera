import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CalendarClock,
  FolderPlus,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { SubjectFormDialog } from '../components/subjects/SubjectFormDialog';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import { createSubject, listSubjects } from '../services/subject.service';
import {
  getSubjectColorMeta,
  getSubjectIcon,
  type SubjectColorId,
  type SubjectIconId,
  type SubjectListResponse,
} from '../types/subject';

export function SubjectsPage() {
  useDocumentTitle('Subjects');
  const { notifyAction } = useOnboarding();

  const [data, setData] = useState<SubjectListResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchSubjects = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await listSubjects();
      setData(res);
    } catch (error) {
      setLoadError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load subjects right now.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchSubjects();
  }, [fetchSubjects]);

  const handleCreate = async (values: {
    name: string;
    description: string;
    color: SubjectColorId;
    icon: SubjectIconId;
  }) => {
    setIsCreating(true);
    setCreateError(null);
    try {
      await createSubject(values);
      setCreateOpen(false);
      notifyAction('subject_created');
      await fetchSubjects();
    } catch (error) {
      setCreateError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to create subject right now.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <Card className="relative overflow-hidden border-violet-border bg-hero p-6 sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-[62ch]">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-violet-border bg-surface-violet px-3 py-1 text-xs font-semibold text-violet-ink">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Academic Subjects</span>
            </div>
            <h1 className="font-display mt-3 text-2xl font-extrabold tracking-tight text-text-primary sm:text-3xl">
              Subjects &amp; Architectural Palaces
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">
              Organize related PDFs under a single academic subject and explore
              all of its Memory Palaces together as one connected 3D building.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="primary"
              data-tour-id="subjects-create-btn"
              onClick={() => {
                setCreateError(null);
                setCreateOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Create Subject</span>
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void fetchSubjects()}
              disabled={isLoading}
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Unassigned Materials Notice */}
      {!isLoading && data && data.unassignedMaterialsCount > 0 && (
        <Card className="border-border-subtle bg-surface px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-text-secondary">
              <BookOpen className="h-4 w-4 text-blue-ink shrink-0" aria-hidden="true" />
              <span>
                You have{' '}
                <strong className="text-text-primary">
                  {data.unassignedMaterialsCount} unassigned{' '}
                  {data.unassignedMaterialsCount === 1 ? 'material' : 'materials'}
                </strong>{' '}
                in My Materials. Open any subject to add them.
              </span>
            </div>
            <Link
              to="/materials"
              className="inline-flex items-center gap-1 text-xs font-semibold text-violet-ink hover:underline"
            >
              <span>View My Materials</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      )}

      {loadError ? (
        <Card
          role="alert"
          className="border-coral-border bg-surface-coral p-5 text-sm text-coral-ink"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{loadError}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void fetchSubjects()}
            >
              Try again
            </Button>
          </div>
        </Card>
      ) : isLoading ? (
        <div className="flex items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-surface p-12 text-sm text-text-secondary">
          <Loader2 className="mr-2 h-4 w-4 animate-spin text-violet-ink" aria-hidden="true" />
          Loading subjects…
        </div>
      ) : !data || data.subjects.length === 0 ? (
        <Card className="border-violet-border bg-surface-violet p-10 text-center">
          <div className="mx-auto max-w-md">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-border bg-surface text-violet-ink shadow-xs">
              <FolderPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="font-display mt-4 text-lg font-bold text-text-primary">
              Create your first academic subject
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              Group related lecture slides and chapters under a subject to track
              combined mastery, review subject-wide revisions, and walk through
              a unified 3D architectural Memory Palace.
            </p>
            <div className="mt-6 flex justify-center">
              <Button
                variant="primary"
                onClick={() => {
                  setCreateError(null);
                  setCreateOpen(true);
                }}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Create Subject</span>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <section
          aria-label="Your subjects"
          className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
        >
          {data.subjects.map(({ subject, stats }) => {
            const colorMeta = getSubjectColorMeta(subject.color);
            const Icon = getSubjectIcon(subject.icon);

            return (
              <Card
                key={subject.id}
                className="flex flex-col justify-between overflow-hidden border-border-subtle bg-surface transition-all duration-150 hover:border-border-strong"
              >
                <div className="p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div
                      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${colorMeta.border} ${colorMeta.softBg} ${colorMeta.ink}`}
                    >
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    {stats.dueForRevisionCount > 0 ? (
                      <Badge tone="amber">
                        <CalendarClock className="mr-1 h-3 w-3 inline" aria-hidden="true" />
                        {stats.dueForRevisionCount} due
                      </Badge>
                    ) : (
                      <Badge tone="neutral">
                        {stats.totalMaterials}{' '}
                        {stats.totalMaterials === 1 ? 'material' : 'materials'}
                      </Badge>
                    )}
                  </div>

                  <h2 className="font-display mt-3.5 text-base font-bold tracking-tight text-text-primary">
                    {subject.name}
                  </h2>
                  {subject.description ? (
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-text-secondary">
                      {subject.description}
                    </p>
                  ) : (
                    <p className="mt-1 text-xs italic text-text-muted">
                      No description added
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-3 gap-2 rounded-[var(--radius-sm)] border border-border-subtle bg-canvas/70 p-2.5 text-center">
                    <div>
                      <p className="text-sm font-bold text-text-primary tabular-nums">
                        {stats.totalMaterials}
                      </p>
                      <p className="text-[10px] font-medium text-text-muted uppercase">
                        PDFs
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-text-primary tabular-nums">
                        {stats.totalActiveConcepts}
                      </p>
                      <p className="text-[10px] font-medium text-text-muted uppercase">
                        Concepts
                      </p>
                    </div>
                    <div>
                      <p className="text-sm font-bold text-text-primary tabular-nums">
                        {stats.coveredPercent}%
                      </p>
                      <p className="text-[10px] font-medium text-text-muted uppercase">
                        Covered
                      </p>
                    </div>
                  </div>

                  <div className="mt-3.5">
                    <ProgressBar
                      value={stats.coveredPercent}
                      accent={subject.color}
                      label={`Learning progress for ${subject.name}`}
                    />
                  </div>
                </div>

                <div className="border-t border-border-subtle bg-surface-elevated/40 px-5 py-3">
                  <Link
                    to={`/subjects/${encodeURIComponent(subject.id)}`}
                    className="inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-[var(--radius-sm)] bg-violet px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-violet-hover"
                  >
                    <span>Open Subject</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </Card>
            );
          })}
        </section>
      )}

      <SubjectFormDialog
        open={createOpen}
        isSubmitting={isCreating}
        errorMessage={createError}
        onClose={() => setCreateOpen(false)}
        onSubmit={handleCreate}
      />
    </div>
  );
}
