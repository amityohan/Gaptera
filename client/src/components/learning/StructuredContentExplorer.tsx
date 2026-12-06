import {
  AlertCircle,
  BookOpen,
  Eye,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { ApiError } from '../../services/api';
import {
  createLearningSession,
  getMaterialStructure,
  getVisualAssetImageUrl,
} from '../../services/learning.service';
import type {
  MaterialStructureResponse,
  PublicConceptRelationship,
  PublicStructuredConcept,
  PublicTopicHierarchy,
  PublicVisualInterpretation,
} from '../../types/learning';
import type { PublicMaterial } from '../../types/material';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface StructuredContentExplorerProps {
  material: PublicMaterial;
  initialConceptId?: string | null;
  onOpenSourcePage: (pageNumber: number) => void;
}

type ExplorerSelection =
  | { type: 'topic'; topicId: string }
  | { type: 'concept'; topicId: string; conceptId: string };

function getTopicConcepts(topic: PublicTopicHierarchy): PublicStructuredConcept[] {
  return [
    ...topic.directConcepts,
    ...topic.subtopics.flatMap((s) => s.concepts),
  ];
}

export function StructuredContentExplorer({
  material,
  initialConceptId,
  onOpenSourcePage,
}: StructuredContentExplorerProps) {
  const navigate = useNavigate();

  const [structure, setStructure] = useState<MaterialStructureResponse | null>(
    null,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selection, setSelection] = useState<ExplorerSelection | null>(null);
  const [isStartingSession, setIsStartingSession] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const loadStructure = useCallback(async () => {
    if ((material.activeStructuringVersion ?? 0) <= 0) {
      setStructure(null);
      return;
    }

    const seq = ++reqSeqRef.current;
    setIsLoading(true);
    setLoadError(null);

    try {
      const response = await getMaterialStructure(material.id, true);
      if (!isMountedRef.current || seq !== reqSeqRef.current) {
        return;
      }
      setStructure(response);
      if (response.topics.length > 0) {
        if (initialConceptId) {
          for (const t of response.topics) {
            const match = getTopicConcepts(t).find(
              (c) => c.id === initialConceptId,
            );
            if (match) {
              setSelection({
                type: 'concept',
                topicId: t.id,
                conceptId: match.id,
              });
              return;
            }
          }
        }
        const firstTopic = response.topics[0];
        const firstConcept = getTopicConcepts(firstTopic)[0];
        setSelection(
          firstConcept
            ? {
                type: 'concept',
                topicId: firstTopic.id,
                conceptId: firstConcept.id,
              }
            : { type: 'topic', topicId: firstTopic.id },
        );
      }
    } catch (error) {
      if (!isMountedRef.current || seq !== reqSeqRef.current) {
        return;
      }
      setLoadError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load structured learning content.',
      );
    } finally {
      if (isMountedRef.current && seq === reqSeqRef.current) {
        setIsLoading(false);
      }
    }
  }, [initialConceptId, material.activeStructuringVersion, material.id]);

  useEffect(() => {
    void loadStructure();
  }, [loadStructure]);

  // Allow jumping to a concept from the Progress & Gaps tab
  useEffect(() => {
    if (!initialConceptId || !structure) {
      return;
    }
    for (const t of structure.topics) {
      const match = getTopicConcepts(t).find((c) => c.id === initialConceptId);
      if (match) {
        setSelection({ type: 'concept', topicId: t.id, conceptId: match.id });
        return;
      }
    }
  }, [initialConceptId, structure]);

  const conceptById = useMemo(() => {
    const map = new Map<string, PublicStructuredConcept>();
    for (const t of structure?.topics ?? []) {
      for (const c of getTopicConcepts(t)) {
        map.set(c.id, c);
      }
    }
    return map;
  }, [structure]);

  const selectedTopic = useMemo(() => {
    if (!structure || !selection) return null;
    return structure.topics.find((t) => t.id === selection.topicId) ?? null;
  }, [selection, structure]);

  const selectedConcept = useMemo(() => {
    if (!selection || selection.type !== 'concept') return null;
    return conceptById.get(selection.conceptId) ?? null;
  }, [conceptById, selection]);

  const relatedRelationships = useMemo<PublicConceptRelationship[]>(() => {
    if (!selectedConcept || !structure?.relationships) return [];
    return structure.relationships.filter(
      (r) =>
        r.sourceConceptId === selectedConcept.id ||
        r.targetConceptId === selectedConcept.id,
    );
  }, [selectedConcept, structure?.relationships]);

  const relatedVisuals = useMemo<PublicVisualInterpretation[]>(() => {
    if (!structure?.visuals) return [];
    if (selectedConcept) {
      return structure.visuals.filter((v) =>
        v.relatedConceptIds.includes(selectedConcept.id),
      );
    }
    if (selectedTopic) {
      return structure.visuals.filter((v) =>
        v.relatedTopicIds.includes(selectedTopic.id),
      );
    }
    return [];
  }, [selectedConcept, selectedTopic, structure?.visuals]);

  const handleStartPractice = async (payload: {
    topicId: string;
    conceptId?: string;
  }) => {
    if (isStartingSession) return;
    setIsStartingSession(true);
    setStartError(null);
    try {
      const { session } = await createLearningSession(material.id, payload);
      if (isMountedRef.current) {
        navigate(`/learn/session/${encodeURIComponent(session.id)}`);
      }
    } catch (error) {
      if (isMountedRef.current) {
        setStartError(
          error instanceof ApiError || error instanceof Error
            ? error.message
            : 'Could not start learning session.',
        );
      }
    } finally {
      if (isMountedRef.current) {
        setIsStartingSession(false);
      }
    }
  };

  if (isLoading) {
    return (
      <Card aria-busy="true" className="p-6">
        <p className="text-sm text-text-secondary">
          Loading structured topics and concepts…
        </p>
        <div className="mt-4 h-32 animate-pulse rounded-[var(--radius-md)] bg-surface-subtle" />
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card className="border-coral-border bg-surface-coral p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-coral-ink">
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{loadError}</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadStructure()}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      </Card>
    );
  }

  if (!structure || structure.topics.length === 0) {
    return (
      <Card className="p-6 text-center">
        <p className="font-display text-sm font-bold text-text-primary">
          No structured content available yet
        </p>
        <p className="mt-1 text-xs text-text-secondary">
          Run AI Content Structuring on the Overview tab to explore topics,
          concepts, and diagrams.
        </p>
      </Card>
    );
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[290px_minmax(0,1fr)]">
      {/* Left: Navigable Topic / Subtopic / Concept Hierarchy */}
      <Card className="h-fit overflow-hidden p-3">
        <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
          Topics & Concepts (v{structure.version})
        </p>
        <nav aria-label="Structured content hierarchy" className="space-y-2">
          {structure.topics.map((topic) => {
            const isTopicActive =
              selection?.type === 'topic' && selection.topicId === topic.id;
            return (
              <div key={topic.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setSelection({ type: 'topic', topicId: topic.id })
                  }
                  className={`flex w-full items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-2 text-left text-xs font-bold transition-colors ${
                    isTopicActive
                      ? 'bg-surface-violet text-violet-ink'
                      : 'text-text-primary hover:bg-surface-elevated'
                  }`}
                >
                  <span className="truncate">{topic.title}</span>
                  <span className="shrink-0 text-[11px] font-medium text-text-muted">
                    {getTopicConcepts(topic).length}
                  </span>
                </button>

                {/* Direct concepts */}
                <div className="space-y-0.5 pl-3">
                  {topic.directConcepts.map((c) => {
                    const active =
                      selection?.type === 'concept' &&
                      selection.conceptId === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() =>
                          setSelection({
                            type: 'concept',
                            topicId: topic.id,
                            conceptId: c.id,
                          })
                        }
                        className={`block w-full truncate rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-xs transition-colors ${
                          active
                            ? 'bg-violet text-white font-semibold'
                            : 'text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
                        }`}
                      >
                        {c.title}
                      </button>
                    );
                  })}

                  {/* Subtopics & nested concepts */}
                  {topic.subtopics.map((sub) => (
                    <div key={sub.id} className="pt-1">
                      <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
                        {sub.title}
                      </p>
                      <div className="space-y-0.5 pl-2">
                        {sub.concepts.map((c) => {
                          const active =
                            selection?.type === 'concept' &&
                            selection.conceptId === c.id;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() =>
                                setSelection({
                                  type: 'concept',
                                  topicId: topic.id,
                                  conceptId: c.id,
                                })
                              }
                              className={`block w-full truncate rounded-[var(--radius-sm)] px-2.5 py-1.5 text-left text-xs transition-colors ${
                                active
                                  ? 'bg-violet text-white font-semibold'
                                  : 'text-text-secondary hover:bg-surface-elevated hover:text-text-primary'
                              }`}
                            >
                              {c.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
      </Card>

      {/* Main: Selected Topic or Concept Content */}
      <div className="min-w-0 space-y-5">
        {startError ? (
          <div
            role="alert"
            className="rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-4 py-2.5 text-xs text-coral-ink"
          >
            {startError}
          </div>
        ) : null}

        {selectedConcept && selectedTopic ? (
          <Card className="space-y-5 p-5 sm:p-6">
            <div className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="blue">Concept</Badge>
                  <span className="text-xs text-text-muted">
                    Topic: {selectedTopic.title}
                  </span>
                </div>
                <h2 className="font-display mt-2 text-xl font-extrabold text-text-primary">
                  {selectedConcept.title}
                </h2>
              </div>

              <Button
                variant="primary"
                size="sm"
                disabled={isStartingSession}
                onClick={() =>
                  void handleStartPractice({
                    topicId: selectedTopic.id,
                    conceptId: selectedConcept.id,
                  })
                }
                className="shrink-0"
              >
                {isStartingSession ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Play className="h-4 w-4" aria-hidden="true" />
                )}
                <span>Practice Concept</span>
              </Button>
            </div>

            {selectedConcept.explanation ? (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Explanation
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-text-primary">
                  {selectedConcept.explanation}
                </p>
              </div>
            ) : null}

            {selectedConcept.keyPoints && selectedConcept.keyPoints.length > 0 ? (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Key Points
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-text-primary">
                  {selectedConcept.keyPoints.map((pt, i) => (
                    <li key={i}>{pt}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {selectedConcept.keyTerms && selectedConcept.keyTerms.length > 0 ? (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Key Terminology
                </h3>
                <dl className="mt-2 grid gap-2.5 sm:grid-cols-2">
                  {selectedConcept.keyTerms.map((kt, i) => (
                    <div
                      key={i}
                      className="rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated p-3"
                    >
                      <dt className="font-display text-xs font-bold text-text-primary">
                        {kt.term}
                      </dt>
                      <dd className="mt-1 text-xs leading-relaxed text-text-secondary">
                        {kt.definition}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}

            {/* Source Pages */}
            {selectedConcept.sourcePages.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-text-muted">
                  Source pages:
                </span>
                {[
                  ...new Set(
                    selectedConcept.sourcePages.map((sp) => sp.pageNumber),
                  ),
                ]
                  .sort((a, b) => a - b)
                  .map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      onClick={() => onOpenSourcePage(pageNum)}
                      className="inline-flex items-center gap-1 rounded-full border border-border-strong bg-surface px-2.5 py-0.5 text-xs font-medium text-text-primary transition-colors hover:border-violet-border hover:bg-surface-violet hover:text-violet-ink"
                    >
                      <BookOpen className="h-3 w-3" aria-hidden="true" />
                      <span>Page {pageNum}</span>
                    </button>
                  ))}
              </div>
            ) : null}

            {/* Related Concepts */}
            {relatedRelationships.length > 0 ? (
              <div className="border-t border-border-subtle pt-4">
                <div className="flex items-center gap-1.5 text-text-muted">
                  <GitBranch className="h-4 w-4" aria-hidden="true" />
                  <h3 className="text-xs font-semibold uppercase tracking-wider">
                    Related Concepts
                  </h3>
                </div>
                <div className="mt-2.5 space-y-2">
                  {relatedRelationships.map((rel) => {
                    const otherId =
                      rel.sourceConceptId === selectedConcept.id
                        ? rel.targetConceptId
                        : rel.sourceConceptId;
                    const other = conceptById.get(otherId);
                    if (!other) return null;
                    return (
                      <div
                        key={rel.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated p-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setSelection({
                                  type: 'concept',
                                  topicId: other.topicId,
                                  conceptId: other.id,
                                })
                              }
                              className="font-display text-xs font-bold text-violet-ink hover:underline"
                            >
                              {other.title}
                            </button>
                            <Badge tone="neutral">{rel.type}</Badge>
                          </div>
                          {rel.rationale ? (
                            <p className="mt-1 text-xs text-text-secondary">
                              {rel.rationale}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </Card>
        ) : selectedTopic ? (
          <Card className="space-y-4 p-5 sm:p-6">
            <div className="flex flex-col gap-3 border-b border-border-subtle pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <Badge tone="violet">
                  <Layers className="h-3 w-3" aria-hidden="true" />
                  <span>Topic</span>
                </Badge>
                <h2 className="font-display mt-2 text-xl font-extrabold text-text-primary">
                  {selectedTopic.title}
                </h2>
              </div>

              {getTopicConcepts(selectedTopic).length > 0 ? (
                <Button
                  variant="primary"
                  size="sm"
                  disabled={isStartingSession}
                  onClick={() =>
                    void handleStartPractice({ topicId: selectedTopic.id })
                  }
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  <span>Practice Full Topic</span>
                </Button>
              ) : null}
            </div>

            {selectedTopic.summary ? (
              <p className="text-sm leading-relaxed text-text-primary">
                {selectedTopic.summary}
              </p>
            ) : null}

            <div className="flex flex-wrap gap-2">
              {getTopicConcepts(selectedTopic).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() =>
                    setSelection({
                      type: 'concept',
                      topicId: selectedTopic.id,
                      conceptId: c.id,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-full border border-border-strong bg-surface-elevated px-3 py-1 text-xs font-semibold text-text-primary transition-colors hover:border-violet-border hover:bg-surface-violet hover:text-violet-ink"
                >
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  <span>{c.title}</span>
                </button>
              ))}
            </div>
          </Card>
        ) : null}

        {/* Associated Visual Material (extracted image + observed vs inferred) */}
        {relatedVisuals.length > 0 ? (
          <div className="space-y-4">
            {relatedVisuals.map((vis) => (
              <Card key={vis.id} className="overflow-hidden p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ImageIcon
                      className="h-4 w-4 text-violet-ink"
                      aria-hidden="true"
                    />
                    <h3 className="font-display text-sm font-bold text-text-primary">
                      {vis.title}
                    </h3>
                    <Badge tone="neutral">{vis.visualType}</Badge>
                    {vis.analysisStatus === 'budget_skipped' ? (
                      <Badge tone="amber">Skipped (budget)</Badge>
                    ) : null}
                  </div>
                  {vis.sourcePages.length > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenSourcePage(vis.sourcePages[0].pageNumber)
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-violet-ink hover:underline"
                    >
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Page {vis.sourcePages[0].pageNumber}</span>
                    </button>
                  ) : null}
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,260px)_minmax(0,1fr)]">
                  <div className="overflow-hidden rounded-[var(--radius-sm)] border border-border-subtle bg-surface-elevated p-2">
                    <img
                      src={getVisualAssetImageUrl(
                        material.id,
                        vis.materialVisualAssetId,
                      )}
                      crossOrigin="use-credentials"
                      alt={vis.title}
                      loading="lazy"
                      className="max-h-60 w-full rounded object-contain"
                    />
                  </div>

                  <div className="space-y-3 text-xs leading-relaxed">
                    {vis.educationalTakeaway ? (
                      <div className="rounded-[var(--radius-sm)] border border-violet-border bg-surface-violet/60 p-3">
                        <p className="font-bold text-violet-ink">
                          Educational Takeaway
                        </p>
                        <p className="mt-1 text-text-primary">
                          {vis.educationalTakeaway}
                        </p>
                      </div>
                    ) : null}

                    {vis.visibleDescription ? (
                      <div>
                        <p className="flex items-center gap-1 font-bold text-text-primary">
                          <Eye className="h-3.5 w-3.5 text-mint-ink" aria-hidden="true" />
                          <span>Directly Observed in Visual</span>
                        </p>
                        <p className="mt-0.5 text-text-secondary">
                          {vis.visibleDescription}
                        </p>
                      </div>
                    ) : null}

                    {vis.inferredMeaning ? (
                      <div>
                        <p className="font-bold text-text-primary">
                          Inferred Meaning
                        </p>
                        <p className="mt-0.5 text-text-secondary">
                          {vis.inferredMeaning}
                        </p>
                      </div>
                    ) : null}

                    {vis.labelsAndComponents.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {vis.labelsAndComponents.map((lbl, idx) => (
                          <Badge key={idx} tone="neutral">
                            {lbl}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
