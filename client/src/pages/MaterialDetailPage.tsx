import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Brain,
  Calendar,
  Compass,
  Download,
  FileText,
  HardDrive,
  Hash,
  Layers,
  RefreshCw,
  Trash2,
  TrendingUp,
  Type,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { LearningProgressPanel } from '../components/learning/LearningProgressPanel';
import { LearningScopePanel } from '../components/learning/LearningScopePanel';
import { LearningSessionHistory } from '../components/learning/LearningSessionHistory';
import { StructuredContentExplorer } from '../components/learning/StructuredContentExplorer';
import { StructuringControlPanel } from '../components/learning/StructuringControlPanel';
import { DeleteMaterialDialog } from '../components/materials/DeleteMaterialDialog';
import { ExtractedTextViewer } from '../components/materials/ExtractedTextViewer';
import { MaterialStatusBadge } from '../components/materials/MaterialStatusBadge';
import { ProcessingControlPanel } from '../components/materials/ProcessingControlPanel';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import {
  deleteMaterial,
  downloadMaterial,
  getMaterial,
  processMaterial,
} from '../services/material.service';
import type { PublicMaterial } from '../types/material';
import {
  formatFileSize,
  formatMaterialDate,
  getProcessingErrorMessage,
} from '../utils/materialFormatters';

type MaterialTab = 'overview' | 'explore' | 'learn' | 'progress' | 'source';

export function MaterialDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { notifyAction } = useOnboarding();

  const rawPageParam = searchParams.get('page');
  const requestedPage = rawPageParam ? Number(rawPageParam) : undefined;
  const initialReaderPage =
    requestedPage && Number.isInteger(requestedPage) && requestedPage >= 1
      ? requestedPage
      : undefined;

  const [activeTab, setActiveTab] = useState<MaterialTab>(() => {
    if (initialReaderPage) return 'source';
    if (location.hash === '#learning') return 'learn';
    return 'overview';
  });
  const [explorerConceptId, setExplorerConceptId] = useState<string | null>(
    null,
  );
  const [readerPageOverride, setReaderPageOverride] = useState<
    number | undefined
  >(initialReaderPage);

  const [material, setMaterial] = useState<PublicMaterial | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<{
    message: string;
    isNotFound: boolean;
  } | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processError, setProcessError] = useState<string | null>(null);
  const [processNotice, setProcessNotice] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useDocumentTitle(
    material?.originalFileName
      ? `${material.originalFileName}`
      : 'Material Details',
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadMaterial = useCallback(async () => {
    if (!id) {
      setIsLoading(false);
      setMaterial(null);
      setLoadError({
        message: 'No material identifier was provided.',
        isNotFound: true,
      });
      return;
    }

    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await getMaterial(id);
      if (!isMountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      setMaterial(response.material);
    } catch (error) {
      if (!isMountedRef.current || requestId !== requestIdRef.current) {
        return;
      }
      const isNotFound =
        error instanceof ApiError &&
        (error.status === 404 || error.status === 400);
      const message = isNotFound
        ? 'This material could not be found or you do not have access to it.'
        : error instanceof Error
          ? error.message
          : 'Unable to load material details right now.';
      setMaterial(null);
      setLoadError({ message, isNotFound });
    } finally {
      if (isMountedRef.current && requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [id]);

  useEffect(() => {
    setProcessError(null);
    setProcessNotice(null);
    setDownloadError(null);
    setDeleteError(null);
    setDeleteDialogOpen(false);
    void loadMaterial();
  }, [loadMaterial]);

  const handleProcess = async () => {
    if (!material || isProcessing || material.status === 'processing') {
      return;
    }

    setIsProcessing(true);
    setProcessError(null);
    setProcessNotice(null);

    try {
      const result = await processMaterial(material.id);
      if (!isMountedRef.current) {
        return;
      }
      try {
        const refreshed = await getMaterial(material.id);
        if (isMountedRef.current) {
          setMaterial(refreshed.material);
        }
      } catch {
        if (isMountedRef.current) {
          setMaterial(result.material);
        }
      }
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      if (error instanceof ApiError) {
        if (error.status === 409) {
          setProcessNotice(
            'This material is already being processed. Showing the latest saved state.',
          );
          try {
            const refreshed = await getMaterial(material.id);
            if (isMountedRef.current) {
              setMaterial(refreshed.material);
            }
          } catch {
            // Leave current material visible if status refresh fails.
          }
          return;
        }

        if (error.material) {
          setMaterial(error.material);
        }

        setProcessError(
          getProcessingErrorMessage(error.code, error.message),
        );
        return;
      }

      setProcessError(
        error instanceof Error
          ? error.message
          : 'Failed to process PDF material. Please try again.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsProcessing(false);
      }
    }
  };

  const handleDownload = async () => {
    if (!material || isDownloading) {
      return;
    }

    setIsDownloading(true);
    setDownloadError(null);
    try {
      await downloadMaterial(material.id, material.originalFileName);
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      setDownloadError(
        error instanceof Error
          ? error.message
          : 'Unable to download this PDF right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsDownloading(false);
      }
    }
  };

  const handleConfirmDelete = async (target: PublicMaterial) => {
    if (isDeleting) {
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);
    try {
      await deleteMaterial(target.id);
      if (!isMountedRef.current) {
        return;
      }
      navigate('/materials', { replace: true });
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      setDeleteError(
        error instanceof Error
          ? error.message
          : 'Unable to delete this material right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsDeleting(false);
      }
    }
  };

  useEffect(() => {
    if (initialReaderPage) {
      setReaderPageOverride(initialReaderPage);
      setActiveTab('source');
    }
  }, [initialReaderPage]);

  useEffect(() => {
    if (location.hash === '#learning') {
      setActiveTab('learn');
    }
  }, [location.hash]);

  const handleOpenSourcePage = useCallback(
    (pageNumber: number) => {
      setReaderPageOverride(pageNumber);
      setSearchParams({ page: String(pageNumber) }, { replace: true });
      setActiveTab('source');
    },
    [setSearchParams],
  );

  const handleReviewConcept = useCallback((conceptId: string) => {
    setExplorerConceptId(conceptId);
    setActiveTab('explore');
  }, []);

  const hasStructuredGeneration =
    material !== null &&
    material.status === 'ready' &&
    (material.activeStructuringVersion ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/materials"
          className="inline-flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 text-sm font-medium text-text-secondary transition-colors hover:bg-surface-elevated hover:text-text-primary"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to My Materials</span>
        </Link>
      </div>

      {isLoading ? (
        <Card aria-busy="true" className="p-6 sm:p-8">
          <p className="text-sm font-medium text-text-secondary">
            Loading material details…
          </p>
          <div className="mt-4 h-7 w-2/3 animate-pulse rounded bg-surface-subtle" />
          <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
          <div className="mt-6 h-10 w-48 animate-pulse rounded bg-surface-subtle" />
        </Card>
      ) : loadError || !material ? (
        <Card className="border-coral-border bg-surface-coral p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-coral-ink"
                aria-hidden="true"
              />
              <div>
                <h1 className="font-display text-lg font-bold text-text-primary">
                  {loadError?.isNotFound
                    ? 'Material not found'
                    : 'Could not load material'}
                </h1>
                <p className="mt-1 text-sm text-coral-ink">
                  {loadError?.message ??
                    'Unable to load the requested study material.'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!loadError?.isNotFound ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadMaterial()}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Try again</span>
                </Button>
              ) : null}
              <Link
                to="/materials"
                className="inline-flex min-h-8 items-center justify-center rounded-[var(--radius-sm)] border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-text-primary transition-colors hover:bg-surface-elevated"
              >
                Return to Library
              </Link>
            </div>
          </div>
        </Card>
      ) : (
        <>
          {/* Material Overview Header */}
          <Card className="relative overflow-hidden border-blue-border bg-surface-blue p-6 sm:p-8">
            <div
              className="bg-dot-pattern pointer-events-none absolute inset-0 opacity-30"
              aria-hidden="true"
            />

            <div className="relative flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-blue-border bg-surface text-blue-ink">
                    <FileText className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <Badge tone="neutral">PDF</Badge>
                  <MaterialStatusBadge status={material.status} />
                </div>

                <h1 className="font-display mt-4 text-2xl font-extrabold tracking-tight text-text-primary break-words sm:text-3xl">
                  {material.originalFileName}
                </h1>

                <dl className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-text-secondary">
                  <div className="inline-flex items-center gap-1.5">
                    <HardDrive
                      className="h-4 w-4 text-text-muted"
                      aria-hidden="true"
                    />
                    <dt className="sr-only">File size</dt>
                    <dd>{formatFileSize(material.sizeBytes)}</dd>
                  </div>

                  <div className="inline-flex items-center gap-1.5">
                    <Calendar
                      className="h-4 w-4 text-text-muted"
                      aria-hidden="true"
                    />
                    <dt className="text-text-muted">Uploaded</dt>
                    <dd>{formatMaterialDate(material.createdAt)}</dd>
                  </div>

                  {material.pageCount !== null ? (
                    <div className="inline-flex items-center gap-1.5">
                      <Layers
                        className="h-4 w-4 text-text-muted"
                        aria-hidden="true"
                      />
                      <dt className="sr-only">Page count</dt>
                      <dd>
                        {material.pageCount}{' '}
                        {material.pageCount === 1 ? 'page' : 'pages'}
                      </dd>
                    </div>
                  ) : null}

                  {material.pagesWithText !== null &&
                  material.pageCount !== null ? (
                    <div className="inline-flex items-center gap-1.5">
                      <Hash
                        className="h-4 w-4 text-text-muted"
                        aria-hidden="true"
                      />
                      <dt className="sr-only">Pages with text</dt>
                      <dd>
                        {material.pagesWithText} of {material.pageCount} pages
                        with text
                      </dd>
                    </div>
                  ) : null}

                  {material.characterCount !== null ? (
                    <div className="inline-flex items-center gap-1.5">
                      <Type
                        className="h-4 w-4 text-text-muted"
                        aria-hidden="true"
                      />
                      <dt className="sr-only">Character count</dt>
                      <dd>
                        {material.characterCount.toLocaleString()} characters
                      </dd>
                    </div>
                  ) : null}
                </dl>

                {material.extractedAt ? (
                  <p className="mt-2 text-xs text-text-muted">
                    Extracted on {formatMaterialDate(material.extractedAt)}
                  </p>
                ) : null}
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isDownloading}
                  onClick={() => void handleDownload()}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{isDownloading ? 'Downloading…' : 'Download PDF'}</span>
                </Button>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setDeleteError(null);
                    setDeleteDialogOpen(true);
                  }}
                  className="bg-surface/80 text-text-secondary hover:bg-surface-coral hover:text-coral-ink"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>Delete</span>
                </Button>
              </div>
            </div>
          </Card>

          {downloadError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-coral-border bg-surface-coral px-4 py-3 text-sm text-coral-ink"
            >
              {downloadError}
            </div>
          ) : null}

          {hasStructuredGeneration ? (
            <div className="space-y-6">
              {/* Single-row horizontally scrollable tablist (no wrapping) */}
              <div
                role="tablist"
                aria-label="Material workspace sections"
                className="flex items-center gap-1 overflow-x-auto border-b border-border-subtle pb-px"
              >
                {(
                  [
                    { id: 'overview' as const, label: 'Overview', icon: Layers },
                    {
                      id: 'explore' as const,
                      label: 'Explore Content',
                      icon: Compass,
                    },
                    {
                      id: 'learn' as const,
                      label: 'Learn & Sessions',
                      icon: Brain,
                    },
                    {
                      id: 'progress' as const,
                      label: 'Progress & Gaps',
                      icon: TrendingUp,
                    },
                    {
                      id: 'source' as const,
                      label: 'Source Reader',
                      icon: BookOpen,
                    },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const isSelected = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      id={`material-tab-${tab.id}`}
                      data-tour-id={tab.id === 'learn' ? 'start-feynman-btn' : undefined}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={(e) => {
                        setActiveTab(tab.id);
                        e.currentTarget.scrollIntoView?.({
                          block: 'nearest',
                          inline: 'nearest',
                        });
                      }}
                      className={`relative flex shrink-0 items-center gap-2 px-3.5 py-2.5 text-xs font-semibold transition-colors sm:text-sm ${
                        isSelected
                          ? 'text-violet-ink after:absolute after:inset-x-0 after:bottom-0 after:border-b-[3px] after:border-violet'
                          : 'text-text-secondary hover:text-text-primary'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {activeTab === 'overview' ? (
                <div
                  role="tabpanel"
                  aria-labelledby="material-tab-overview"
                  className="space-y-6"
                >
                  <ProcessingControlPanel
                    material={material}
                    isProcessing={isProcessing}
                    errorMessage={processError}
                    noticeMessage={processNotice}
                    onProcess={() => void handleProcess()}
                    onRefreshStatus={() => void loadMaterial()}
                  />
                  <StructuringControlPanel
                    material={material}
                    onStructuringComplete={() => void loadMaterial()}
                    onOpenExplorer={() => setActiveTab('explore')}
                    onOpenLearning={() => setActiveTab('learn')}
                  />
                </div>
              ) : activeTab === 'explore' ? (
                <div
                  role="tabpanel"
                  aria-labelledby="material-tab-explore"
                >
                  <StructuredContentExplorer
                    material={material}
                    initialConceptId={explorerConceptId}
                    onOpenSourcePage={handleOpenSourcePage}
                  />
                </div>
              ) : activeTab === 'learn' ? (
                <div
                  role="tabpanel"
                  aria-labelledby="material-tab-learn"
                  className="space-y-6"
                >
                  <LearningScopePanel
                    material={material}
                    onRefreshMaterial={() => void loadMaterial()}
                  />
                  <LearningSessionHistory material={material} />
                </div>
              ) : activeTab === 'progress' ? (
                <div
                  role="tabpanel"
                  aria-labelledby="material-tab-progress"
                >
                  <LearningProgressPanel
                    material={material}
                    onReviewConcept={handleReviewConcept}
                    onOpenSourcePage={handleOpenSourcePage}
                  />
                </div>
              ) : (
                <div
                  role="tabpanel"
                  aria-labelledby="material-tab-source"
                >
                  <ExtractedTextViewer
                    material={material}
                    initialPage={readerPageOverride}
                  />
                </div>
              )}
            </div>
          ) : (
            <>
              <ProcessingControlPanel
                material={material}
                isProcessing={isProcessing}
                errorMessage={processError}
                noticeMessage={processNotice}
                onProcess={() => void handleProcess()}
                onRefreshStatus={() => void loadMaterial()}
              />

              <div data-tour-id="material-structure-btn">
                <StructuringControlPanel
                  material={material}
                  onStructuringComplete={() => {
                    notifyAction('structure_completed');
                    void loadMaterial();
                  }}
                />
              </div>

              {material.status === 'ready' ? (
                <ExtractedTextViewer
                  material={material}
                  initialPage={readerPageOverride}
                />
              ) : null}
            </>
          )}

          <DeleteMaterialDialog
            material={deleteDialogOpen ? material : null}
            isDeleting={isDeleting}
            errorMessage={deleteError}
            onCancel={() => {
              if (!isDeleting) {
                setDeleteError(null);
                setDeleteDialogOpen(false);
              }
            }}
            onConfirm={(target) => void handleConfirmDelete(target)}
          />
        </>
      )}
    </div>
  );
}
