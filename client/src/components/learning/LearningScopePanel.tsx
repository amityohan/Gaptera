import {
  AlertCircle,
  BookOpenCheck,
  Brain,
  CheckCircle2,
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
} from '../../services/learning.service';
import type {
  MaterialStructureResponse,
  PublicStructuredConcept,
  PublicTopicHierarchy,
} from '../../types/learning';
import type { PublicMaterial } from '../../types/material';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

interface SelectedScope {
  scopeType: 'topic' | 'concept';
  topicId: string;
  topicTitle: string;
  conceptId?: string;
  conceptTitle?: string;
  conceptCount: number;
}

interface LearningScopePanelProps {
  material: PublicMaterial;
  onRefreshMaterial: () => void;
}

function getAllTopicConcepts(
  topic: PublicTopicHierarchy,
): PublicStructuredConcept[] {
  const fromSubtopics = topic.subtopics.flatMap((sub) => sub.concepts);
  return [...topic.directConcepts, ...fromSubtopics];
}

export function LearningScopePanel({
  material,
  onRefreshMaterial,
}: LearningScopePanelProps) {
  const navigate = useNavigate();

  const [structure, setStructure] = useState<MaterialStructureResponse | null>(
    null,
  );
  const [isLoadingStructure, setIsLoadingStructure] = useState(false);
  const [structureError, setStructureError] = useState<string | null>(null);
  const [selectedScope, setSelectedScope] = useState<SelectedScope | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const isMountedRef = useRef(true);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const hasUsableGeneration =
    material.status === 'ready' &&
    material.structuringStatus === 'ready' &&
    (material.activeStructuringVersion ?? 0) > 0;

  const loadStructure = useCallback(async () => {
    if (!hasUsableGeneration) {
      setStructure(null);
      setStructureError(null);
      setSelectedScope(null);
      return;
    }

    const reqSeq = ++requestSeqRef.current;
    setIsLoadingStructure(true);
    setStructureError(null);

    try {
      const response = await getMaterialStructure(material.id, false);
      if (!isMountedRef.current || reqSeq !== requestSeqRef.current) {
        return;
      }
      setStructure(response);

      // Default-select the first topic that has usable concepts
      const firstUsableTopic = response.topics.find(
        (t) => getAllTopicConcepts(t).length > 0,
      );
      if (firstUsableTopic) {
        const count = getAllTopicConcepts(firstUsableTopic).length;
        setSelectedScope({
          scopeType: 'topic',
          topicId: firstUsableTopic.id,
          topicTitle: firstUsableTopic.title,
          conceptCount: count,
        });
      } else {
        setSelectedScope(null);
      }
    } catch (error) {
      if (!isMountedRef.current || reqSeq !== requestSeqRef.current) {
        return;
      }
      setStructure(null);
      setStructureError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to load structured topics for learning.',
      );
    } finally {
      if (isMountedRef.current && reqSeq === requestSeqRef.current) {
        setIsLoadingStructure(false);
      }
    }
  }, [hasUsableGeneration, material.id]);

  useEffect(() => {
    setStartError(null);
    void loadStructure();
  }, [loadStructure]);

  const usableTopicCount = useMemo(() => {
    if (!structure) return 0;
    return structure.topics.filter((t) => getAllTopicConcepts(t).length > 0)
      .length;
  }, [structure]);

  const handleStartLearning = async () => {
    if (!selectedScope || isStarting) {
      return;
    }

    setIsStarting(true);
    setStartError(null);

    try {
      const payload =
        selectedScope.scopeType === 'concept' && selectedScope.conceptId
          ? {
              topicId: selectedScope.topicId,
              conceptId: selectedScope.conceptId,
            }
          : { topicId: selectedScope.topicId };

      const { session } = await createLearningSession(material.id, payload);
      if (!isMountedRef.current) {
        return;
      }
      navigate(`/learn/session/${encodeURIComponent(session.id)}`);
    } catch (error) {
      if (!isMountedRef.current) {
        return;
      }
      setStartError(
        error instanceof ApiError || error instanceof Error
          ? error.message
          : 'Unable to start a learning session right now.',
      );
    } finally {
      if (isMountedRef.current) {
        setIsStarting(false);
      }
    }
  };

  return (
    <Card
      id="learning"
      className="overflow-hidden border-violet-border bg-surface"
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-violet-border bg-surface-violet px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-violet-border bg-surface text-violet-ink">
            <Brain className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-base font-bold text-text-primary sm:text-lg">
                Feynman Active Learning
              </h2>
              {hasUsableGeneration && material.activeStructuringVersion ? (
                <Badge tone="violet">
                  Generation v{material.activeStructuringVersion}
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-text-secondary sm:text-sm">
              Choose a topic or single concept to explain from memory and
              uncover knowledge gaps.
            </p>
          </div>
        </div>
      </div>

      {/* Body */}
      <div className="p-5 sm:p-6">
        {material.status !== 'ready' ? (
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-4 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">
              PDF text extraction is required first
            </p>
            <p className="mt-1">
              Extract text from this PDF and structure its topics before
              starting a learning session.
            </p>
          </div>
        ) : material.structuringStatus === 'structuring' ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-blue-border bg-surface-blue p-4">
            <div className="flex items-center gap-3">
              <Loader2
                className="h-5 w-5 shrink-0 animate-spin text-blue-ink"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-semibold text-text-primary">
                  Structuring learning concepts…
                </p>
                <p className="text-xs text-text-secondary">
                  Topics and concepts are being prepared. Refresh in a moment to
                  start learning.
                </p>
              </div>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={onRefreshMaterial}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Refresh status</span>
            </Button>
          </div>
        ) : material.structuringStatus === 'failed' &&
          (material.activeStructuringVersion ?? 0) <= 0 ? (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-[var(--radius-md)] border border-coral-border bg-surface-coral p-4 text-sm text-coral-ink"
          >
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0"
              aria-hidden="true"
            />
            <div>
              <p className="font-semibold text-text-primary">
                Content structuring failed
              </p>
              <p className="mt-1">
                This material does not have a structured concept map yet, so a
                learning session cannot be started.
              </p>
            </div>
          </div>
        ) : !hasUsableGeneration ? (
          <div className="rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-4 text-sm text-text-secondary">
            <p className="font-medium text-text-primary">
              Not structured for learning yet
            </p>
            <p className="mt-1">
              Once this material is structured into topics and concepts, you can
              pick a topic or concept here to start a Feynman recall session.
            </p>
          </div>
        ) : isLoadingStructure ? (
          <div aria-busy="true" className="space-y-3 py-2">
            <p className="text-sm text-text-secondary">
              Loading topics and concepts…
            </p>
            <div className="h-12 w-full animate-pulse rounded-[var(--radius-md)] bg-surface-subtle" />
            <div className="h-12 w-full animate-pulse rounded-[var(--radius-md)] bg-surface-subtle" />
          </div>
        ) : structureError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-coral-border bg-surface-coral p-4"
          >
            <div className="flex items-start gap-2.5 text-sm text-coral-ink">
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0"
                aria-hidden="true"
              />
              <span>{structureError}</span>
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
        ) : !structure || usableTopicCount === 0 ? (
          <div className="rounded-[var(--radius-md)] border border-amber-border bg-surface-amber p-4 text-sm text-text-secondary">
            <p className="font-semibold text-text-primary">
              No usable learning concepts found
            </p>
            <p className="mt-1">
              This structured generation does not contain any concepts available
              for evaluation.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            <p className="text-xs text-text-muted">
              Select an entire <strong className="text-text-secondary">Topic</strong>{' '}
              to explain all of its concepts together, or pick a single{' '}
              <strong className="text-text-secondary">Concept</strong> for a
              focused check. Answers and definitions stay hidden until after you
              submit.
            </p>

            {/* Topic & Concept Selector List */}
            <div
              role="radiogroup"
              aria-label="Choose learning scope"
              className="space-y-3"
            >
              {structure.topics.map((topic) => {
                const topicConcepts = getAllTopicConcepts(topic);
                const hasConcepts = topicConcepts.length > 0;
                const isTopicSelected =
                  selectedScope?.scopeType === 'topic' &&
                  selectedScope.topicId === topic.id;

                return (
                  <div
                    key={topic.id}
                    className={`rounded-[var(--radius-md)] border transition-colors ${
                      isTopicSelected
                        ? 'border-violet bg-surface-violet/60'
                        : 'border-border-subtle bg-surface-elevated/60'
                    }`}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={isTopicSelected}
                      disabled={!hasConcepts}
                      onClick={() => {
                        setStartError(null);
                        setSelectedScope({
                          scopeType: 'topic',
                          topicId: topic.id,
                          topicTitle: topic.title,
                          conceptCount: topicConcepts.length,
                        });
                      }}
                      className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-violet/40 disabled:cursor-not-allowed disabled:opacity-55"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${
                            isTopicSelected
                              ? 'border-violet bg-violet text-white'
                              : 'border-border-strong bg-surface'
                          }`}
                          aria-hidden="true"
                        >
                          {isTopicSelected ? (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          ) : null}
                        </span>
                        <div className="min-w-0">
                          <span className="block font-display text-sm font-bold text-text-primary">
                            {topic.title}
                          </span>
                          <span className="text-xs text-text-muted">
                            {hasConcepts
                              ? `Full topic · ${topicConcepts.length} ${topicConcepts.length === 1 ? 'concept' : 'concepts'}`
                              : 'No concepts available in this topic'}
                          </span>
                        </div>
                      </div>
                      <Badge tone={isTopicSelected ? 'violet' : 'neutral'}>
                        Topic
                      </Badge>
                    </button>

                    {hasConcepts ? (
                      <div className="border-t border-border-subtle/80 px-4 py-2.5">
                        <div className="flex flex-wrap gap-2">
                          {topicConcepts.map((concept) => {
                            const isConceptSelected =
                              selectedScope?.scopeType === 'concept' &&
                              selectedScope.conceptId === concept.id;

                            return (
                              <button
                                key={concept.id}
                                type="button"
                                role="radio"
                                aria-checked={isConceptSelected}
                                onClick={() => {
                                  setStartError(null);
                                  setSelectedScope({
                                    scopeType: 'concept',
                                    topicId: topic.id,
                                    topicTitle: topic.title,
                                    conceptId: concept.id,
                                    conceptTitle: concept.title,
                                    conceptCount: 1,
                                  });
                                }}
                                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                  isConceptSelected
                                    ? 'border-violet bg-violet text-white'
                                    : 'border-border-strong bg-surface text-text-secondary hover:border-violet-border hover:text-text-primary'
                                }`}
                              >
                                <Sparkles
                                  className="h-3 w-3 shrink-0"
                                  aria-hidden="true"
                                />
                                <span>{concept.title}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            {startError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-coral-border bg-surface-coral px-4 py-3 text-sm text-coral-ink"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0"
                  aria-hidden="true"
                />
                <span>{startError}</span>
              </div>
            ) : null}

            {/* Selected Scope Summary & Primary Start CTA */}
            <div className="flex flex-col gap-4 rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                  Selected Scope
                </p>
                {selectedScope ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-text-primary">
                      {selectedScope.scopeType === 'concept'
                        ? selectedScope.conceptTitle
                        : selectedScope.topicTitle}
                    </span>
                    <Badge
                      tone={
                        selectedScope.scopeType === 'concept'
                          ? 'blue'
                          : 'violet'
                      }
                    >
                      {selectedScope.scopeType === 'concept' ? (
                        <>
                          <BookOpenCheck
                            className="h-3 w-3"
                            aria-hidden="true"
                          />
                          <span>Single Concept</span>
                        </>
                      ) : (
                        <>
                          <Layers className="h-3 w-3" aria-hidden="true" />
                          <span>
                            Full Topic ({selectedScope.conceptCount}{' '}
                            {selectedScope.conceptCount === 1
                              ? 'concept'
                              : 'concepts'}
                            )
                          </span>
                        </>
                      )}
                    </Badge>
                  </div>
                ) : (
                  <p className="mt-1 text-sm text-text-secondary">
                    Choose a topic or concept above to begin.
                  </p>
                )}
              </div>

              <Button
                data-tour-id="feynman-start-learning-btn"
                variant="primary"
                size="md"
                disabled={!selectedScope || isStarting}
                onClick={() => void handleStartLearning()}
                className="shrink-0"
              >
                {isStarting ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Starting session…</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Start Learning</span>
                  </>
                )}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
