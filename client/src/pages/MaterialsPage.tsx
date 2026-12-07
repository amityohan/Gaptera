import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DeleteMaterialDialog } from '../components/materials/DeleteMaterialDialog';
import { MaterialCard } from '../components/materials/MaterialCard';
import { UploadMaterialDialog } from '../components/materials/UploadMaterialDialog';
import { useOnboarding } from '../components/onboarding/OnboardingContext';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import {
  deleteMaterial,
  downloadMaterial,
  listMaterials,
} from '../services/material.service';
import type { PublicMaterial } from '../types/material';

interface FeedbackBanner {
  tone: 'success' | 'error';
  message: string;
}

export function MaterialsPage() {
  useDocumentTitle('My Materials');
  const { notifyAction } = useOnboarding();

  const [materials, setMaterials] = useState<PublicMaterial[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [materialToDelete, setMaterialToDelete] =
    useState<PublicMaterial | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);

  const isMountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const fetchMaterials = useCallback(async () => {
    const currentRequestId = ++requestIdRef.current;
    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await listMaterials();
      if (!isMountedRef.current || currentRequestId !== requestIdRef.current) {
        return;
      }
      setMaterials(response.materials);
    } catch (error) {
      if (!isMountedRef.current || currentRequestId !== requestIdRef.current) {
        return;
      }
      const message =
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load your materials right now.';
      setLoadError(message);
    } finally {
      if (isMountedRef.current && currentRequestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void fetchMaterials();
  }, [fetchMaterials]);

  const handleUploaded = async (uploaded: PublicMaterial) => {
    notifyAction('material_uploaded');
    setFeedback({
      tone: 'success',
      message: `Uploaded "${uploaded.originalFileName}" to your study library.`,
    });

    const currentRequestId = ++requestIdRef.current;
    try {
      const refreshed = await listMaterials();
      if (isMountedRef.current && currentRequestId === requestIdRef.current) {
        setMaterials(refreshed.materials);
        setLoadError(null);
      }
    } catch {
      if (isMountedRef.current) {
        setMaterials((prev) => [
          uploaded,
          ...prev.filter((item) => item.id !== uploaded.id),
        ]);
      }
    }
  };

  const handleDownload = async (material: PublicMaterial) => {
    if (downloadingId === material.id) {
      return;
    }

    setDownloadingId(material.id);
    setFeedback(null);

    try {
      await downloadMaterial(material.id, material.originalFileName);
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      const message =
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to download this PDF right now.';
      setFeedback({ tone: 'error', message });
    } finally {
      if (isMountedRef.current) {
        setDownloadingId((current) =>
          current === material.id ? null : current,
        );
      }
    }
  };

  const handleConfirmDelete = async (material: PublicMaterial) => {
    if (isDeleting) {
      return;
    }

    setIsDeleting(true);
    setDeleteError(null);

    try {
      await deleteMaterial(material.id);
      if (!isMountedRef.current) {
        return;
      }
      setMaterials((prev) => prev.filter((item) => item.id !== material.id));
      setMaterialToDelete(null);
      setFeedback({
        tone: 'success',
        message: `Deleted "${material.originalFileName}".`,
      });
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      const message =
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to delete this material right now.';
      setDeleteError(message);
    } finally {
      if (isMountedRef.current) {
        setIsDeleting(false);
      }
    }
  };

  const readyCount = materials.filter((item) => item.status === 'ready').length;
  const uploadedCount = materials.filter(
    (item) => item.status === 'uploaded',
  ).length;

  return (
    <div className="space-y-6">
      {/* Study Library Hero Header */}
      <Card className="relative overflow-hidden border-blue-border bg-surface-blue p-6 sm:p-8">
        <div
          className="bg-dot-pattern pointer-events-none absolute inset-0 opacity-35"
          aria-hidden="true"
        />

        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-[60ch]">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-border bg-surface/90 px-3 py-1 text-xs font-semibold text-blue-ink shadow-2xs">
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Study Library</span>
            </div>

            <h1
              className="font-display mt-3 font-extrabold tracking-tight text-text-primary"
              style={{ fontSize: 'clamp(1.5rem, 1.25rem + 1vw, 2rem)' }}
            >
              My Materials
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              Upload your PDF textbooks, lecture slides, and papers to build a
              focused source library for active recall and Memory Palace study.
            </p>

            {!isLoading && !loadError ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Badge tone="violet">
                  {materials.length}{' '}
                  {materials.length === 1 ? 'material' : 'materials'}
                </Badge>
                {readyCount > 0 ? (
                  <Badge tone="mint">{readyCount} ready</Badge>
                ) : null}
                {uploadedCount > 0 ? (
                  <Badge tone="blue">{uploadedCount} uploaded</Badge>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="shrink-0" data-tour-id="materials-upload-btn">
            <Button
              variant="primary"
              onClick={() => setUploadDialogOpen(true)}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Upload Material</span>
            </Button>
          </div>
        </div>
      </Card>

      {/* Action feedback banner */}
      {feedback ? (
        <div
          role={feedback.tone === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-3 rounded-[var(--radius-md)] border px-4 py-3 text-sm ${
            feedback.tone === 'success'
              ? 'border-mint-border bg-surface-mint text-mint-ink'
              : 'border-coral-border bg-surface-coral text-coral-ink'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.tone === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>

          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-surface/60 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Main library states */}
      {isLoading ? (
        <section aria-label="Loading materials" aria-busy="true" className="space-y-4">
          <p className="text-sm font-medium text-text-secondary">
            Loading your study materials…
          </p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((slot) => (
              <Card key={slot} className="p-5">
                <div className="h-10 w-10 animate-pulse rounded-[var(--radius-sm)] bg-surface-subtle" />
                <div className="mt-4 h-5 w-3/4 animate-pulse rounded bg-surface-subtle" />
                <div className="mt-3 h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
                <div className="mt-6 h-8 w-full animate-pulse rounded bg-surface-subtle" />
              </Card>
            ))}
          </div>
        </section>
      ) : loadError ? (
        <Card className="border-coral-border bg-surface-coral p-6">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 h-5 w-5 shrink-0 text-coral-ink"
                aria-hidden="true"
              />
              <div>
                <h2 className="font-display text-base font-bold text-text-primary">
                  Could not load your materials
                </h2>
                <p className="mt-1 text-sm text-coral-ink">{loadError}</p>
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              onClick={() => void fetchMaterials()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Try again</span>
            </Button>
          </div>
        </Card>
      ) : materials.length === 0 ? (
        <Card className="relative overflow-hidden border-violet-border bg-surface-violet p-8 text-center sm:p-10">
          <div className="mx-auto max-w-md">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-violet-border bg-surface text-violet-ink shadow-xs">
              <BookOpen className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="font-display mt-4 text-lg font-bold text-text-primary">
              Your study library is empty
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              Upload your first PDF lecture slide deck, chapter, or research
              paper to get started.
            </p>
            <div className="mt-6 flex justify-center">
              <Button
                variant="primary"
                onClick={() => setUploadDialogOpen(true)}
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                <span>Upload your first PDF</span>
              </Button>
            </div>
          </div>
        </Card>
      ) : (
        <section aria-label="Uploaded materials">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {materials.map((material, idx) => (
              <div
                key={material.id}
                data-tour-id={idx === 0 ? 'material-open-card' : undefined}
              >
                <MaterialCard
                  material={material}
                  isDownloading={downloadingId === material.id}
                  onDownload={(item) => void handleDownload(item)}
                  onRequestDelete={(item) => {
                    setDeleteError(null);
                    setMaterialToDelete(item);
                  }}
                />
              </div>
            ))}
          </div>
        </section>
      )}

      <UploadMaterialDialog
        open={uploadDialogOpen}
        onClose={() => setUploadDialogOpen(false)}
        onUploaded={handleUploaded}
      />

      <DeleteMaterialDialog
        material={materialToDelete}
        isDeleting={isDeleting}
        errorMessage={deleteError}
        onCancel={() => {
          if (!isDeleting) {
            setDeleteError(null);
            setMaterialToDelete(null);
          }
        }}
        onConfirm={(item) => void handleConfirmDelete(item)}
      />
    </div>
  );
}
