import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  Compass,
  Layers,
  MapPin,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { ProgressBar } from '../components/ui/ProgressBar';
import { useDocumentTitle } from '../hooks/useDocumentTitle';
import { ApiError } from '../services/api';
import { getMaterialLearningProgress } from '../services/learning.service';
import { listMaterials } from '../services/material.service';
import type { MaterialLearningProgressResponse } from '../types/learning';
import type { PublicMaterial } from '../types/material';
import { formatMaterialDate } from '../utils/materialFormatters';

interface PalaceEntry {
  material: PublicMaterial;
  progress: MaterialLearningProgressResponse | null;
}

export function MemoryPalacePage() {
  useDocumentTitle('Memory Palace');

  const [materials, setMaterials] = useState<PublicMaterial[]>([]);
  const [progressByMaterialId, setProgressByMaterialId] = useState<
    Record<string, MaterialLearningProgressResponse | null>
  >({});
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadPalaces = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const { materials: list } = await listMaterials();
      if (!isMountedRef.current) {
        return;
      }
      setMaterials(list);

      const structured = list.filter(
        (m) =>
          m.structuringStatus === 'ready' &&
          (m.activeStructuringVersion ?? 0) > 0,
      );

      const entries = await Promise.all(
        structured.map(async (mat) => {
          try {
            const progress = await getMaterialLearningProgress(mat.id);
            return [mat.id, progress] as const;
          } catch {
            return [mat.id, null] as const;
          }
        }),
      );

      if (!isMountedRef.current) {
        return;
      }
      const nextMap: Record<string, MaterialLearningProgressResponse | null> =
        {};
      for (const [id, prog] of entries) {
        nextMap[id] = prog;
      }
      setProgressByMaterialId(nextMap);
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      setErrorMessage(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load your Memory Palaces right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadPalaces();
  }, [loadPalaces]);

  const { readyPalaces, unstructuredMaterials } = useMemo(() => {
    const ready: PalaceEntry[] = [];
    const pending: PublicMaterial[] = [];

    for (const mat of materials) {
      if (
        mat.structuringStatus === 'ready' &&
        (mat.activeStructuringVersion ?? 0) > 0
      ) {
        ready.push({
          material: mat,
          progress: progressByMaterialId[mat.id] ?? null,
        });
      } else {
        pending.push(mat);
      }
    }

    return { readyPalaces: ready, unstructuredMaterials: pending };
  }, [materials, progressByMaterialId]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <Card className="border-mint-border bg-hero p-5 sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-mint-border bg-surface-mint text-mint-ink">
              <Compass className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-xl font-extrabold tracking-tight text-text-primary sm:text-2xl">
                  Memory Palace
                </h1>
                <Badge tone="mint">3D Spatial Recall</Badge>
              </div>
              <p className="mt-1 max-w-[65ch] text-sm leading-relaxed text-text-secondary">
                Walk through your structured study materials as cozy miniature
                rooms. Every topic becomes a room and every concept is anchored
                to a stable physical landmark linked to your Feynman recall
                progress.
              </p>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadPalaces()}
            disabled={isLoading}
            className="self-start sm:self-center"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Refresh</span>
          </Button>
        </div>
      </Card>

      {errorMessage ? (
        <Card
          role="alert"
          className="border-coral-border bg-surface-coral p-5 text-sm text-coral-ink"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{errorMessage}</span>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void loadPalaces()}
            >
              Try again
            </Button>
          </div>
        </Card>
      ) : null}

      {isLoading ? (
        <div
          aria-busy="true"
          className="grid gap-4 md:grid-cols-2 lg:grid-cols-3"
        >
          {[0, 1, 2].map((i) => (
            <Card key={i} className="space-y-4 p-5">
              <div className="h-5 w-2/3 animate-pulse rounded bg-surface-subtle" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-surface-subtle" />
              <div className="h-2.5 w-full animate-pulse rounded bg-surface-subtle" />
              <div className="h-9 w-full animate-pulse rounded bg-surface-subtle" />
            </Card>
          ))}
        </div>
      ) : readyPalaces.length === 0 && unstructuredMaterials.length === 0 ? (
        <Card className="p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated text-text-muted">
            <BookOpen className="h-5 w-5" aria-hidden="true" />
          </div>
          <h2 className="font-display mt-4 text-lg font-bold text-text-primary">
            No Memory Palaces yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-[48ch] text-sm text-text-secondary">
            Upload a PDF study material and run AI Content Structuring to
            automatically generate its interactive 3D Memory Palace.
          </p>
          <div className="mt-5">
            <Link
              to="/materials"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-violet px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-hover"
            >
              <span>Go to My Materials</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {/* Ready Palaces */}
          <section aria-labelledby="available-palaces-heading" className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2
                id="available-palaces-heading"
                className="font-display text-base font-bold text-text-primary"
              >
                Available Palaces ({readyPalaces.length})
              </h2>
            </div>

            {readyPalaces.length === 0 ? (
              <Card className="border-amber-border bg-surface-amber/60 p-5">
                <p className="text-sm font-semibold text-text-primary">
                  Your uploaded materials are not structured yet
                </p>
                <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                  Open any material below and run AI Content Structuring. As
                  soon as its topics and concepts are ready, its 3D Memory
                  Palace will appear here automatically.
                </p>
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {readyPalaces.map(({ material, progress }) => {
                  const roomCount = material.topicCount ?? 0;
                  const landmarkCount =
                    progress?.summary.totalConcepts ??
                    material.conceptCount ??
                    0;
                  const coveragePct =
                    progress?.summary.assessmentCoveragePercent ?? 0;
                  const understandingPct =
                    progress?.summary.coveredPercent ?? 0;
                  const needsAttention =
                    progress?.summary.needsAttentionCount ?? 0;

                  return (
                    <Card
                      key={material.id}
                      className="flex flex-col justify-between overflow-hidden border-border-strong bg-surface transition-shadow hover:shadow-md"
                    >
                      <div className="space-y-4 p-5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="mint">
                                v{material.activeStructuringVersion}
                              </Badge>
                              {needsAttention > 0 ? (
                                <Badge tone="amber">
                                  {needsAttention} to review
                                </Badge>
                              ) : null}
                            </div>
                            <h3 className="font-display mt-2 truncate text-base font-bold text-text-primary">
                              {material.originalFileName}
                            </h3>
                            {material.structuredAt ? (
                              <p className="mt-0.5 text-[11px] text-text-muted">
                                Updated {formatMaterialDate(material.structuredAt)}
                              </p>
                            ) : null}
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated/60 p-3 text-xs">
                          <div className="flex items-center gap-2">
                            <Layers
                              className="h-3.5 w-3.5 shrink-0 text-violet-ink"
                              aria-hidden="true"
                            />
                            <div>
                              <p className="text-[11px] text-text-muted">Rooms</p>
                              <p className="font-semibold text-text-primary">
                                {roomCount}{' '}
                                {roomCount === 1 ? 'topic' : 'topics'}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <MapPin
                              className="h-3.5 w-3.5 shrink-0 text-mint-ink"
                              aria-hidden="true"
                            />
                            <div>
                              <p className="text-[11px] text-text-muted">
                                Landmarks
                              </p>
                              <p className="font-semibold text-text-primary">
                                {landmarkCount}{' '}
                                {landmarkCount === 1 ? 'concept' : 'concepts'}
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-text-secondary">
                                Assessment coverage
                              </span>
                              <span className="font-semibold text-text-primary">
                                {coveragePct}%
                              </span>
                            </div>
                            <div className="mt-1">
                              <ProgressBar
                                value={coveragePct}
                                accent="blue"
                                label={`Assessment coverage for ${material.originalFileName}`}
                              />
                            </div>
                          </div>

                          <div>
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-text-secondary">
                                Latest demonstrated understanding
                              </span>
                              <span className="font-semibold text-text-primary">
                                {understandingPct}%
                              </span>
                            </div>
                            <div className="mt-1">
                              <ProgressBar
                                value={understandingPct}
                                accent="mint"
                                label={`Latest demonstrated understanding for ${material.originalFileName}`}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="border-t border-border-subtle bg-surface-elevated/50 px-5 py-3.5">
                        <Link
                          to={`/memory-palace/${material.id}`}
                          data-tour-id="palace-open-room-btn"
                          className="inline-flex min-h-9 w-full items-center justify-center gap-2 rounded-[var(--radius-sm)] bg-violet px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-violet-hover"
                        >
                          <Compass className="h-4 w-4" aria-hidden="true" />
                          <span>Enter Palace</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </Link>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>

          {/* Unstructured Materials Guidance */}
          {unstructuredMaterials.length > 0 ? (
            <section
              aria-labelledby="unstructured-palaces-heading"
              className="space-y-3"
            >
              <div>
                <h2
                  id="unstructured-palaces-heading"
                  className="font-display text-sm font-bold text-text-primary"
                >
                  Needs Structuring First ({unstructuredMaterials.length})
                </h2>
                <p className="text-xs text-text-secondary">
                  Process and structure these materials to unlock their 3D
                  Memory Palaces.
                </p>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                {unstructuredMaterials.map((mat) => (
                  <Card
                    key={mat.id}
                    className="flex items-center justify-between gap-3 p-4"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-text-primary">
                        {mat.originalFileName}
                      </p>
                      <p className="mt-0.5 text-xs text-text-muted">
                        {mat.status !== 'ready'
                          ? 'Text extraction pending'
                          : mat.structuringStatus === 'structuring'
                            ? 'AI structuring in progress…'
                            : 'Ready for AI content structuring'}
                      </p>
                    </div>
                    <Link
                      to={`/materials/${mat.id}`}
                      className="inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-[var(--radius-sm)] border border-border-strong bg-surface-elevated px-3 py-1.5 text-xs font-semibold text-text-primary transition-colors hover:bg-surface-subtle"
                    >
                      <Sparkles className="h-3.5 w-3.5 text-violet-ink" aria-hidden="true" />
                      <span>Open Material</span>
                    </Link>
                  </Card>
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
