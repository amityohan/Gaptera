import type {
  IVisualReferenceCandidate,
  VisualReferenceKind,
} from '../../models/materialStructuringJob.model.js';
import {
  ContentStructuringError,
  type RawConceptDraft,
  type RawRelationshipDraft,
  type RawSourcePageRef,
  type RawStructuredMaterialDraft,
  type RawSubtopicDraft,
  type RawTopicDraft,
  type RawVisualReferenceDraft,
} from './structuring.types.js';
import { validateSlug } from './structuring.validator.js';

const VALID_VISUAL_KINDS = new Set<VisualReferenceKind>([
  'diagram',
  'chart',
  'table',
  'figure',
  'image',
]);

export interface ChunkAnalysisDraft extends Record<string, unknown> {
  topics: RawTopicDraft[];
  subtopics: RawSubtopicDraft[];
  concepts: RawConceptDraft[];
  relationships: RawRelationshipDraft[];
  visualReferences: RawVisualReferenceDraft[];
}

function normalizeSourcePages(
  rawRefs: RawSourcePageRef[] | undefined,
  allowedPages: Set<number>,
): RawSourcePageRef[] {
  if (!Array.isArray(rawRefs)) {
    return [];
  }
  const byPage = new Map<number, RawSourcePageRef>();
  for (const ref of rawRefs) {
    if (
      !ref ||
      typeof ref !== 'object' ||
      typeof ref.pageNumber !== 'number' ||
      !Number.isSafeInteger(ref.pageNumber) ||
      !allowedPages.has(ref.pageNumber)
    ) {
      continue;
    }
    if (!byPage.has(ref.pageNumber)) {
      byPage.set(ref.pageNumber, {
        pageNumber: ref.pageNumber,
        ...(typeof ref.excerpt === 'string' && ref.excerpt.trim()
          ? { excerpt: ref.excerpt.trim().slice(0, 300) }
          : {}),
        ...(ref.confidence ? { confidence: ref.confidence } : {}),
      });
    }
  }
  return [...byPage.values()].sort((a, b) => a.pageNumber - b.pageNumber);
}

/**
 * Strictly validates a single chunk's structured output from Gemini or stage cache.
 * Throws `INVALID_STRUCTURED_OUTPUT` on malformed or invalid payloads.
 */
export function validateChunkAnalysisOutput(
  raw: unknown,
  allowedPageNumbers?: number[],
): ChunkAnalysisDraft {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ContentStructuringError(
      'INVALID_STRUCTURED_OUTPUT',
      422,
      'Chunk analysis output must be a JSON object',
    );
  }

  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.topics) || !Array.isArray(obj.concepts)) {
    throw new ContentStructuringError(
      'INVALID_STRUCTURED_OUTPUT',
      422,
      'Chunk analysis output must include topics and concepts arrays',
    );
  }

  const allowedPages = allowedPageNumbers ? new Set(allowedPageNumbers) : null;
  const fallbackPage = allowedPageNumbers?.[0];

  const topics: RawTopicDraft[] = obj.topics.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new ContentStructuringError(
        'INVALID_STRUCTURED_OUTPUT',
        422,
        `Topic at index ${idx} must be an object`,
      );
    }
    const rec = item as Record<string, unknown>;
    const slug = validateSlug(rec.slug, 'Topic');
    const title =
      typeof rec.title === 'string' ? rec.title.trim() : '';
    if (!title) {
      throw new ContentStructuringError(
        'INVALID_STRUCTURED_OUTPUT',
        422,
        `Topic "${slug}" title cannot be empty`,
      );
    }
    const sourcePages = allowedPages
      ? normalizeSourcePages(rec.sourcePages as RawSourcePageRef[] | undefined, allowedPages)
      : ((rec.sourcePages as RawSourcePageRef[] | undefined) ?? []);

    return {
      slug,
      title: title.slice(0, 200),
      summary:
        typeof rec.summary === 'string' ? rec.summary.trim().slice(0, 1000) : '',
      order: typeof rec.order === 'number' && Number.isSafeInteger(rec.order) && rec.order >= 0 ? rec.order : idx,
      sourcePages:
        sourcePages.length > 0 || fallbackPage === undefined
          ? sourcePages
          : [{ pageNumber: fallbackPage, confidence: 'medium' }],
    };
  });

  const subtopics: RawSubtopicDraft[] = Array.isArray(obj.subtopics)
    ? obj.subtopics.map((item, idx) => {
        if (!item || typeof item !== 'object') {
          throw new ContentStructuringError(
            'INVALID_STRUCTURED_OUTPUT',
            422,
            `Subtopic at index ${idx} must be an object`,
          );
        }
        const rec = item as Record<string, unknown>;
        const topicSlug = validateSlug(rec.topicSlug, 'Subtopic topicSlug');
        const slug = validateSlug(rec.slug, 'Subtopic');
        const title =
          typeof rec.title === 'string' ? rec.title.trim() : '';
        if (!title) {
          throw new ContentStructuringError(
            'INVALID_STRUCTURED_OUTPUT',
            422,
            `Subtopic "${slug}" title cannot be empty`,
          );
        }
        const sourcePages = allowedPages
          ? normalizeSourcePages(rec.sourcePages as RawSourcePageRef[] | undefined, allowedPages)
          : ((rec.sourcePages as RawSourcePageRef[] | undefined) ?? []);

        return {
          topicSlug,
          slug,
          title: title.slice(0, 200),
          summary:
            typeof rec.summary === 'string' ? rec.summary.trim().slice(0, 1000) : '',
          order:
            typeof rec.order === 'number' && Number.isSafeInteger(rec.order) && rec.order >= 0
              ? rec.order
              : idx,
          sourcePages,
        };
      })
    : [];

  const concepts: RawConceptDraft[] = obj.concepts.map((item, idx) => {
    if (!item || typeof item !== 'object') {
      throw new ContentStructuringError(
        'INVALID_STRUCTURED_OUTPUT',
        422,
        `Concept at index ${idx} must be an object`,
      );
    }
    const rec = item as Record<string, unknown>;
    const topicSlug = validateSlug(rec.topicSlug, 'Concept topicSlug');
    const subtopicSlug =
      typeof rec.subtopicSlug === 'string' && rec.subtopicSlug.trim()
        ? validateSlug(rec.subtopicSlug, 'Concept subtopicSlug')
        : null;
    const slug = validateSlug(rec.slug, 'Concept');
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const explanation =
      typeof rec.explanation === 'string' ? rec.explanation.trim() : '';
    if (!title || !explanation) {
      throw new ContentStructuringError(
        'INVALID_STRUCTURED_OUTPUT',
        422,
        `Concept "${slug}" must have non-empty title and explanation`,
      );
    }

    const keyPoints = Array.isArray(rec.keyPoints)
      ? rec.keyPoints
          .filter((kp): kp is string => typeof kp === 'string' && kp.trim().length > 0)
          .map((kp) => kp.trim().slice(0, 400))
          .slice(0, 15)
      : [];

    const keyTerms = Array.isArray(rec.keyTerms)
      ? rec.keyTerms
          .filter(
            (kt): kt is { term: string; definition: string } =>
              Boolean(kt) &&
              typeof kt === 'object' &&
              typeof (kt as Record<string, unknown>).term === 'string' &&
              typeof (kt as Record<string, unknown>).definition === 'string' &&
              ((kt as Record<string, unknown>).term as string).trim().length > 0 &&
              ((kt as Record<string, unknown>).definition as string).trim().length > 0,
          )
          .map((kt) => ({
            term: kt.term.trim().slice(0, 120),
            definition: kt.definition.trim().slice(0, 500),
          }))
          .slice(0, 20)
      : [];

    const sourcePages = allowedPages
      ? normalizeSourcePages(rec.sourcePages as RawSourcePageRef[] | undefined, allowedPages)
      : ((rec.sourcePages as RawSourcePageRef[] | undefined) ?? []);

    return {
      topicSlug,
      subtopicSlug,
      slug,
      title: title.slice(0, 200),
      explanation: explanation.slice(0, 4000),
      keyPoints,
      keyTerms,
      order:
        typeof rec.order === 'number' && Number.isSafeInteger(rec.order) && rec.order >= 0
          ? rec.order
          : idx,
      sourcePages:
        sourcePages.length > 0 || fallbackPage === undefined
          ? sourcePages
          : [{ pageNumber: fallbackPage, confidence: 'medium' }],
      attributionStatus:
        rec.attributionStatus === 'grounded' ||
        rec.attributionStatus === 'uncertain' ||
        rec.attributionStatus === 'unattributed'
          ? rec.attributionStatus
          : sourcePages.length > 0
            ? 'grounded'
            : 'unattributed',
    };
  });

  const relationships: RawRelationshipDraft[] = Array.isArray(obj.relationships)
    ? obj.relationships
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((rec) => ({
          sourceConceptSlug: validateSlug(rec.sourceConceptSlug, 'Relationship source'),
          targetConceptSlug: validateSlug(rec.targetConceptSlug, 'Relationship target'),
          type:
            rec.type === 'prerequisite' ||
            rec.type === 'related' ||
            rec.type === 'part_of'
              ? rec.type
              : ('related' as const),
          rationale:
            typeof rec.rationale === 'string' ? rec.rationale.trim().slice(0, 500) : '',
          strength:
            typeof rec.strength === 'number' &&
            Number.isFinite(rec.strength) &&
            rec.strength >= 0 &&
            rec.strength <= 1
              ? rec.strength
              : 0.7,
          sourcePages: allowedPages
            ? normalizeSourcePages(rec.sourcePages as RawSourcePageRef[] | undefined, allowedPages)
            : ((rec.sourcePages as RawSourcePageRef[] | undefined) ?? []),
        }))
    : [];

  const visualReferences: RawVisualReferenceDraft[] = Array.isArray(
    obj.visualReferences,
  )
    ? obj.visualReferences
        .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
        .map((rec) => {
          const rawPage = rec.pageNumber;
          const pageNumber =
            typeof rawPage === 'number' &&
            Number.isSafeInteger(rawPage) &&
            rawPage >= 1 &&
            (!allowedPages || allowedPages.has(rawPage))
              ? rawPage
              : fallbackPage ?? 1;
          const label =
            typeof rec.label === 'string' && rec.label.trim()
              ? rec.label.trim().slice(0, 200)
              : 'Referenced visual';
          const kind: VisualReferenceKind =
            typeof rec.kind === 'string' &&
            VALID_VISUAL_KINDS.has(rec.kind as VisualReferenceKind)
              ? (rec.kind as VisualReferenceKind)
              : 'figure';
          const description =
            typeof rec.description === 'string'
              ? rec.description.trim().slice(0, 500)
              : '';
          const conceptSlugs = Array.isArray(rec.conceptSlugs)
            ? [
                ...new Set(
                  rec.conceptSlugs
                    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
                    .map((s) => s.trim().toLowerCase()),
                ),
              ]
            : [];

          return {
            pageNumber,
            label,
            kind,
            description,
            conceptSlugs,
          };
        })
    : [];

  return {
    topics,
    subtopics,
    concepts,
    relationships,
    visualReferences,
  };
}

function mergeSourcePageLists(
  a: RawSourcePageRef[] | undefined,
  b: RawSourcePageRef[] | undefined,
): RawSourcePageRef[] {
  const map = new Map<number, RawSourcePageRef>();
  for (const ref of [...(a ?? []), ...(b ?? [])]) {
    const existing = map.get(ref.pageNumber);
    if (!existing) {
      map.set(ref.pageNumber, { ...ref });
    } else if (!existing.excerpt && ref.excerpt) {
      map.set(ref.pageNumber, { ...existing, excerpt: ref.excerpt });
    }
  }
  return [...map.values()].sort((x, y) => x.pageNumber - y.pageNumber);
}

function wouldCreatePrerequisiteCycle(
  prereqAdj: Map<string, Set<string>>,
  source: string,
  target: string,
): boolean {
  // Adding source -> target creates a cycle if target can already reach source.
  const visited = new Set<string>();
  const stack = [target];
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node === source) {
      return true;
    }
    if (visited.has(node)) {
      continue;
    }
    visited.add(node);
    const neighbors = prereqAdj.get(node);
    if (neighbors) {
      for (const next of neighbors) {
        if (!visited.has(next)) {
          stack.push(next);
        }
      }
    }
  }
  return false;
}

/**
 * Deterministically merges multiple validated chunk drafts into a single
 * coherent `RawStructuredMaterialDraft` + deduplicated visual candidate references.
 */
export function mergeChunkDrafts(
  chunkDrafts: ChunkAnalysisDraft[],
): {
  draft: RawStructuredMaterialDraft;
  visualReferences: IVisualReferenceCandidate[];
} {
  const topicBySlug = new Map<string, RawTopicDraft>();
  const subtopicByScopedKey = new Map<string, RawSubtopicDraft>();
  const conceptBySlug = new Map<string, RawConceptDraft>();
  const relationships: RawRelationshipDraft[] = [];
  const seenRelKeys = new Set<string>();
  const prereqAdj = new Map<string, Set<string>>();
  const visualRefByKey = new Map<string, IVisualReferenceCandidate>();

  for (const chunk of chunkDrafts) {
    for (const topic of chunk.topics) {
      const existing = topicBySlug.get(topic.slug);
      if (!existing) {
        topicBySlug.set(topic.slug, {
          ...topic,
          order: topicBySlug.size,
          sourcePages: mergeSourcePageLists(topic.sourcePages, []),
        });
      } else {
        existing.sourcePages = mergeSourcePageLists(
          existing.sourcePages,
          topic.sourcePages,
        );
        if (!existing.summary && topic.summary) {
          existing.summary = topic.summary;
        }
      }
    }

    for (const subtopic of chunk.subtopics) {
      if (!topicBySlug.has(subtopic.topicSlug)) {
        continue;
      }
      const key = `${subtopic.topicSlug}::${subtopic.slug}`;
      const existing = subtopicByScopedKey.get(key);
      if (!existing) {
        subtopicByScopedKey.set(key, {
          ...subtopic,
          order: subtopicByScopedKey.size,
          sourcePages: mergeSourcePageLists(subtopic.sourcePages, []),
        });
      } else {
        existing.sourcePages = mergeSourcePageLists(
          existing.sourcePages,
          subtopic.sourcePages,
        );
        if (!existing.summary && subtopic.summary) {
          existing.summary = subtopic.summary;
        }
      }
    }

    for (const concept of chunk.concepts) {
      if (!topicBySlug.has(concept.topicSlug)) {
        continue;
      }
      const normalizedSubtopic =
        concept.subtopicSlug &&
        subtopicByScopedKey.has(`${concept.topicSlug}::${concept.subtopicSlug}`)
          ? concept.subtopicSlug
          : null;

      const existing = conceptBySlug.get(concept.slug);
      if (!existing) {
        conceptBySlug.set(concept.slug, {
          ...concept,
          subtopicSlug: normalizedSubtopic,
          order: conceptBySlug.size,
          keyPoints: [...new Set(concept.keyPoints ?? [])].slice(0, 15),
          keyTerms: [...(concept.keyTerms ?? [])].slice(0, 20),
          sourcePages: mergeSourcePageLists(concept.sourcePages, []),
        });
      } else {
        existing.sourcePages = mergeSourcePageLists(
          existing.sourcePages,
          concept.sourcePages,
        );
        existing.keyPoints = [
          ...new Set([...(existing.keyPoints ?? []), ...(concept.keyPoints ?? [])]),
        ].slice(0, 15);

        const termMap = new Map<string, { term: string; definition: string }>();
        for (const kt of [
          ...(existing.keyTerms ?? []),
          ...(concept.keyTerms ?? []),
        ]) {
          const termKey = kt.term.toLowerCase();
          if (!termMap.has(termKey)) {
            termMap.set(termKey, kt);
          }
        }
        existing.keyTerms = [...termMap.values()].slice(0, 20);
      }
    }

    for (const rel of chunk.relationships) {
      if (rel.sourceConceptSlug === rel.targetConceptSlug) {
        continue;
      }
      if (
        !conceptBySlug.has(rel.sourceConceptSlug) ||
        !conceptBySlug.has(rel.targetConceptSlug)
      ) {
        continue;
      }

      const [canonicalSrc, canonicalTgt] =
        rel.type === 'related' && rel.sourceConceptSlug > rel.targetConceptSlug
          ? [rel.targetConceptSlug, rel.sourceConceptSlug]
          : [rel.sourceConceptSlug, rel.targetConceptSlug];

      const relKey = `${canonicalSrc}::${canonicalTgt}::${rel.type}`;
      if (seenRelKeys.has(relKey)) {
        continue;
      }

      if (rel.type === 'prerequisite') {
        if (wouldCreatePrerequisiteCycle(prereqAdj, canonicalSrc, canonicalTgt)) {
          continue;
        }
        const adj = prereqAdj.get(canonicalSrc) ?? new Set<string>();
        adj.add(canonicalTgt);
        prereqAdj.set(canonicalSrc, adj);
      }

      seenRelKeys.add(relKey);
      relationships.push({
        ...rel,
        sourceConceptSlug: canonicalSrc,
        targetConceptSlug: canonicalTgt,
      });
    }

    for (const ref of chunk.visualReferences) {
      const key = `${ref.pageNumber}::${ref.kind}::${ref.label.toLowerCase()}`;
      const existing = visualRefByKey.get(key);
      if (!existing) {
        visualRefByKey.set(key, {
          pageNumber: ref.pageNumber,
          label: ref.label,
          kind: ref.kind,
          description: ref.description ?? '',
          conceptSlugs: [...new Set(ref.conceptSlugs ?? [])],
        });
      } else {
        existing.conceptSlugs = [
          ...new Set([...existing.conceptSlugs, ...(ref.conceptSlugs ?? [])]),
        ];
        if (!existing.description && ref.description) {
          existing.description = ref.description;
        }
      }
    }
  }

  return {
    draft: {
      topics: [...topicBySlug.values()],
      subtopics: [...subtopicByScopedKey.values()],
      concepts: [...conceptBySlug.values()],
      relationships,
      visualReferences: [...visualRefByKey.values()],
    },
    visualReferences: [...visualRefByKey.values()].sort(
      (a, b) => a.pageNumber - b.pageNumber || a.label.localeCompare(b.label),
    ),
  };
}
