import type {
  ConceptAttributionStatus,
  IConceptKeyTerm,
} from '../../models/concept.model.js';
import { CONCEPT_RELATIONSHIP_TYPES } from '../../models/conceptRelationship.model.js';
import {
  SOURCE_CONFIDENCES,
  type IPageRange,
  type ISourcePageRef,
  type SourceConfidence,
} from '../../models/sourcePageRef.schema.js';
import {
  ContentStructuringError,
  type PageIdByNumberMap,
  type RawConceptDraft,
  type RawRelationshipDraft,
  type RawSourcePageRef,
  type RawStructuredMaterialDraft,
  type RawSubtopicDraft,
  type RawTopicDraft,
  type ValidatedConceptDraft,
  type ValidatedRelationshipDraft,
  type ValidatedStructuredDraft,
  type ValidatedSubtopicDraft,
  type ValidatedTopicDraft,
} from './structuring.types.js';

const MAX_TOPICS = 50;
const MAX_SUBTOPICS = 200;
const MAX_CONCEPTS = 500;
const MAX_RELATIONSHIPS = 1500;
const MAX_SOURCE_REFS_PER_NODE = 50;
const MAX_KEY_POINTS = 15;
const MAX_KEY_TERMS = 20;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const CONFIDENCE_RANK: Record<SourceConfidence, number> = {
  high: 3,
  medium: 2,
  low: 1,
};

function failValidation(message: string): never {
  throw new ContentStructuringError('INVALID_STRUCTURED_OUTPUT', 422, message);
}

export function validateSlug(rawSlug: unknown, entityLabel: string): string {
  if (typeof rawSlug !== 'string') {
    failValidation(`${entityLabel} slug must be a string`);
  }
  const normalized = rawSlug.trim().toLowerCase();
  if (!normalized || normalized.length > 120 || !SLUG_PATTERN.test(normalized)) {
    failValidation(
      `${entityLabel} slug "${rawSlug}" must be a valid lowercase kebab-case identifier`,
    );
  }
  return normalized;
}

export function validateRequiredText(
  value: unknown,
  fieldName: string,
  maxLength: number,
): string {
  if (typeof value !== 'string') {
    failValidation(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    failValidation(`${fieldName} cannot be empty`);
  }
  if (trimmed.length > maxLength) {
    failValidation(`${fieldName} exceeds maximum length of ${maxLength}`);
  }
  return trimmed;
}

export function validateOptionalText(
  value: unknown,
  fieldName: string,
  maxLength: number,
): string {
  if (value === undefined || value === null) {
    return '';
  }
  if (typeof value !== 'string') {
    failValidation(`${fieldName} must be a string`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    failValidation(`${fieldName} exceeds maximum length of ${maxLength}`);
  }
  return trimmed;
}

export function validateOrder(value: unknown, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    failValidation('Order must be a non-negative integer');
  }
  return value;
}

export function validateSourcePageRefs(
  rawRefs: unknown,
  pageIdByNumber: PageIdByNumberMap,
  contextLabel: string,
): { sourcePages: ISourcePageRef[]; pageRange: IPageRange | null } {
  if (rawRefs === undefined) {
    return { sourcePages: [], pageRange: null };
  }
  if (!Array.isArray(rawRefs)) {
    failValidation(`${contextLabel} sourcePages must be an array`);
  }
  if (rawRefs.length > MAX_SOURCE_REFS_PER_NODE) {
    failValidation(
      `${contextLabel} exceeds maximum of ${MAX_SOURCE_REFS_PER_NODE} source page references`,
    );
  }

  const dedupedByPage = new Map<number, ISourcePageRef>();

  for (const item of rawRefs) {
    if (!item || typeof item !== 'object') {
      failValidation(`${contextLabel} contains an invalid sourcePage entry`);
    }
    const candidate = item as Partial<RawSourcePageRef>;
    const pageNumber = candidate.pageNumber;
    if (
      typeof pageNumber !== 'number' ||
      !Number.isSafeInteger(pageNumber) ||
      pageNumber < 1
    ) {
      failValidation(
        `${contextLabel} source pageNumber must be a positive integer`,
      );
    }

    const materialPageId = pageIdByNumber.get(pageNumber);
    if (!materialPageId) {
      failValidation(
        `${contextLabel} references non-existent pageNumber ${pageNumber}`,
      );
    }

    const excerpt = validateOptionalText(
      candidate.excerpt,
      `${contextLabel} excerpt`,
      300,
    );
    const confidence = candidate.confidence ?? 'high';
    if (!SOURCE_CONFIDENCES.includes(confidence)) {
      failValidation(
        `${contextLabel} source confidence must be high, medium, or low`,
      );
    }

    const existing = dedupedByPage.get(pageNumber);
    if (
      !existing ||
      CONFIDENCE_RANK[confidence] > CONFIDENCE_RANK[existing.confidence]
    ) {
      dedupedByPage.set(pageNumber, {
        pageNumber,
        materialPageId,
        excerpt,
        confidence,
      });
    }
  }

  const sourcePages = Array.from(dedupedByPage.values()).sort(
    (a, b) => a.pageNumber - b.pageNumber,
  );
  const pageRange =
    sourcePages.length > 0
      ? {
          startPage: sourcePages[0].pageNumber,
          endPage: sourcePages[sourcePages.length - 1].pageNumber,
        }
      : null;

  return { sourcePages, pageRange };
}

function resolveAttributionStatus(
  rawStatus: unknown,
  sourcePages: ISourcePageRef[],
  conceptTitle: string,
): ConceptAttributionStatus {
  if (rawStatus !== undefined) {
    if (
      rawStatus !== 'grounded' &&
      rawStatus !== 'uncertain' &&
      rawStatus !== 'unattributed'
    ) {
      failValidation(
        `Concept "${conceptTitle}" has invalid attributionStatus`,
      );
    }
    if (rawStatus === 'grounded' && sourcePages.length === 0) {
      failValidation(
        `Concept "${conceptTitle}" marked grounded must reference at least one valid page`,
      );
    }
    if (rawStatus === 'unattributed' && sourcePages.length > 0) {
      failValidation(
        `Concept "${conceptTitle}" marked unattributed cannot carry sourcePages`,
      );
    }
    return rawStatus;
  }

  return sourcePages.length > 0 ? 'grounded' : 'unattributed';
}

export function validateKeyPoints(rawKeyPoints: unknown): string[] {
  if (rawKeyPoints === undefined) {
    return [];
  }
  if (!Array.isArray(rawKeyPoints)) {
    failValidation('keyPoints must be an array');
  }
  if (rawKeyPoints.length > MAX_KEY_POINTS) {
    failValidation(`keyPoints exceeds maximum of ${MAX_KEY_POINTS}`);
  }

  return rawKeyPoints.map((entry, idx) =>
    validateRequiredText(entry, `keyPoints[${idx}]`, 400),
  );
}

export function validateKeyTerms(rawKeyTerms: unknown): IConceptKeyTerm[] {
  if (rawKeyTerms === undefined) {
    return [];
  }
  if (!Array.isArray(rawKeyTerms)) {
    failValidation('keyTerms must be an array');
  }
  if (rawKeyTerms.length > MAX_KEY_TERMS) {
    failValidation(`keyTerms exceeds maximum of ${MAX_KEY_TERMS}`);
  }

  return rawKeyTerms.map((entry, idx) => {
    if (!entry || typeof entry !== 'object') {
      failValidation(`keyTerms[${idx}] must be an object`);
    }
    const item = entry as Partial<IConceptKeyTerm>;
    return {
      term: validateRequiredText(item.term, `keyTerms[${idx}].term`, 120),
      definition: validateRequiredText(
        item.definition,
        `keyTerms[${idx}].definition`,
        600,
      ),
    };
  });
}

function assertNoPrerequisiteCycles(
  relationships: ValidatedRelationshipDraft[],
): void {
  const adjacency = new Map<string, string[]>();
  for (const rel of relationships) {
    if (rel.type !== 'prerequisite') {
      continue;
    }
    const list = adjacency.get(rel.sourceConceptSlug) ?? [];
    list.push(rel.targetConceptSlug);
    adjacency.set(rel.sourceConceptSlug, list);
  }

  // 0 = unvisited, 1 = visiting (on active stack), 2 = visited
  const state = new Map<string, 0 | 1 | 2>();

  const dfs = (node: string): void => {
    state.set(node, 1);
    const neighbors = adjacency.get(node) ?? [];
    for (const next of neighbors) {
      const nextState = state.get(next) ?? 0;
      if (nextState === 1) {
        failValidation('Prerequisite relationships cannot contain cycles');
      }
      if (nextState === 0) {
        dfs(next);
      }
    }
    state.set(node, 2);
  };

  for (const node of adjacency.keys()) {
    if ((state.get(node) ?? 0) === 0) {
      dfs(node);
    }
  }
}

export function validateStructuredDraft(
  draft: RawStructuredMaterialDraft,
  pageIdByNumber: PageIdByNumberMap,
): ValidatedStructuredDraft {
  if (!draft || typeof draft !== 'object') {
    failValidation('Structured draft payload must be an object');
  }

  if (!Array.isArray(draft.topics) || draft.topics.length === 0) {
    failValidation('Structured output must contain at least one topic');
  }
  if (draft.topics.length > MAX_TOPICS) {
    failValidation(`Structured output exceeds maximum of ${MAX_TOPICS} topics`);
  }

  const rawSubtopics = draft.subtopics ?? [];
  if (!Array.isArray(rawSubtopics)) {
    failValidation('subtopics must be an array');
  }
  if (rawSubtopics.length > MAX_SUBTOPICS) {
    failValidation(
      `Structured output exceeds maximum of ${MAX_SUBTOPICS} subtopics`,
    );
  }

  if (!Array.isArray(draft.concepts) || draft.concepts.length === 0) {
    failValidation('Structured output must contain at least one concept');
  }
  if (draft.concepts.length > MAX_CONCEPTS) {
    failValidation(
      `Structured output exceeds maximum of ${MAX_CONCEPTS} concepts`,
    );
  }

  const rawRelationships = draft.relationships ?? [];
  if (!Array.isArray(rawRelationships)) {
    failValidation('relationships must be an array');
  }
  if (rawRelationships.length > MAX_RELATIONSHIPS) {
    failValidation(
      `Structured output exceeds maximum of ${MAX_RELATIONSHIPS} relationships`,
    );
  }

  // 1) Topics
  const topicSlugs = new Set<string>();
  const topics: ValidatedTopicDraft[] = draft.topics.map(
    (rawTopic: RawTopicDraft, idx: number) => {
      if (!rawTopic || typeof rawTopic !== 'object') {
        failValidation(`topics[${idx}] must be an object`);
      }
      const slug = validateSlug(rawTopic.slug, `topics[${idx}]`);
      if (topicSlugs.has(slug)) {
        failValidation(`Duplicate topic slug "${slug}"`);
      }
      topicSlugs.add(slug);

      const title = validateRequiredText(
        rawTopic.title,
        `topics[${idx}].title`,
        200,
      );
      const summary = validateOptionalText(
        rawTopic.summary,
        `topics[${idx}].summary`,
        1500,
      );
      const order = validateOrder(rawTopic.order, idx);
      const { sourcePages, pageRange } = validateSourcePageRefs(
        rawTopic.sourcePages,
        pageIdByNumber,
        `Topic "${slug}"`,
      );

      return { slug, title, summary, order, sourcePages, pageRange };
    },
  );

  // 2) Subtopics
  const subtopicKeys = new Set<string>();
  const subtopicTopicBySlug = new Map<string, string>();
  const subtopics: ValidatedSubtopicDraft[] = rawSubtopics.map(
    (rawSub: RawSubtopicDraft, idx: number) => {
      if (!rawSub || typeof rawSub !== 'object') {
        failValidation(`subtopics[${idx}] must be an object`);
      }
      const topicSlug = validateSlug(rawSub.topicSlug, `subtopics[${idx}].topic`);
      if (!topicSlugs.has(topicSlug)) {
        failValidation(
          `Subtopic "${rawSub.slug}" references unknown topic "${topicSlug}"`,
        );
      }

      const slug = validateSlug(rawSub.slug, `subtopics[${idx}]`);
      const scopedKey = `${topicSlug}::${slug}`;
      if (subtopicKeys.has(scopedKey)) {
        failValidation(
          `Duplicate subtopic slug "${slug}" within topic "${topicSlug}"`,
        );
      }
      subtopicKeys.add(scopedKey);
      subtopicTopicBySlug.set(scopedKey, topicSlug);

      const title = validateRequiredText(
        rawSub.title,
        `subtopics[${idx}].title`,
        200,
      );
      const summary = validateOptionalText(
        rawSub.summary,
        `subtopics[${idx}].summary`,
        1500,
      );
      const order = validateOrder(rawSub.order, idx);
      const { sourcePages, pageRange } = validateSourcePageRefs(
        rawSub.sourcePages,
        pageIdByNumber,
        `Subtopic "${slug}"`,
      );

      return { topicSlug, slug, title, summary, order, sourcePages, pageRange };
    },
  );

  // 3) Concepts
  const conceptSlugs = new Set<string>();
  const concepts: ValidatedConceptDraft[] = draft.concepts.map(
    (rawConcept: RawConceptDraft, idx: number) => {
      if (!rawConcept || typeof rawConcept !== 'object') {
        failValidation(`concepts[${idx}] must be an object`);
      }
      const topicSlug = validateSlug(
        rawConcept.topicSlug,
        `concepts[${idx}].topic`,
      );
      if (!topicSlugs.has(topicSlug)) {
        failValidation(
          `Concept "${rawConcept.slug}" references unknown topic "${topicSlug}"`,
        );
      }

      let subtopicSlug: string | null = null;
      if (
        rawConcept.subtopicSlug !== undefined &&
        rawConcept.subtopicSlug !== null &&
        String(rawConcept.subtopicSlug).trim() !== ''
      ) {
        subtopicSlug = validateSlug(
          rawConcept.subtopicSlug,
          `concepts[${idx}].subtopic`,
        );
        if (!subtopicKeys.has(`${topicSlug}::${subtopicSlug}`)) {
          failValidation(
            `Concept "${rawConcept.slug}" references unknown subtopic "${subtopicSlug}" in topic "${topicSlug}"`,
          );
        }
      }

      const slug = validateSlug(rawConcept.slug, `concepts[${idx}]`);
      if (conceptSlugs.has(slug)) {
        failValidation(`Duplicate concept slug "${slug}"`);
      }
      conceptSlugs.add(slug);

      const title = validateRequiredText(
        rawConcept.title,
        `concepts[${idx}].title`,
        200,
      );
      const explanation = validateRequiredText(
        rawConcept.explanation,
        `concepts[${idx}].explanation`,
        4000,
      );
      const keyPoints = validateKeyPoints(rawConcept.keyPoints);
      const keyTerms = validateKeyTerms(rawConcept.keyTerms);
      const order = validateOrder(rawConcept.order, idx);
      const { sourcePages, pageRange } = validateSourcePageRefs(
        rawConcept.sourcePages,
        pageIdByNumber,
        `Concept "${slug}"`,
      );
      const attributionStatus = resolveAttributionStatus(
        rawConcept.attributionStatus,
        sourcePages,
        title,
      );

      return {
        topicSlug,
        subtopicSlug,
        slug,
        title,
        explanation,
        keyPoints,
        keyTerms,
        order,
        sourcePages,
        pageRange,
        attributionStatus,
      };
    },
  );

  // 4) Relationships
  const edgeKeys = new Set<string>();
  const relationships: ValidatedRelationshipDraft[] = rawRelationships.map(
    (rawRel: RawRelationshipDraft, idx: number) => {
      if (!rawRel || typeof rawRel !== 'object') {
        failValidation(`relationships[${idx}] must be an object`);
      }
      const sourceConceptSlug = validateSlug(
        rawRel.sourceConceptSlug,
        `relationships[${idx}].sourceConceptSlug`,
      );
      const targetConceptSlug = validateSlug(
        rawRel.targetConceptSlug,
        `relationships[${idx}].targetConceptSlug`,
      );

      if (!conceptSlugs.has(sourceConceptSlug)) {
        failValidation(
          `Relationship references unknown source concept "${sourceConceptSlug}"`,
        );
      }
      if (!conceptSlugs.has(targetConceptSlug)) {
        failValidation(
          `Relationship references unknown target concept "${targetConceptSlug}"`,
        );
      }
      if (sourceConceptSlug === targetConceptSlug) {
        failValidation(
          `Concept "${sourceConceptSlug}" cannot have a relationship with itself`,
        );
      }

      if (!CONCEPT_RELATIONSHIP_TYPES.includes(rawRel.type)) {
        failValidation(`Invalid relationship type "${String(rawRel.type)}"`);
      }

      let edgeKey: string;
      if (rawRel.type === 'related') {
        const [first, second] = [sourceConceptSlug, targetConceptSlug].sort();
        edgeKey = `${first}::${second}::related`;
      } else {
        edgeKey = `${sourceConceptSlug}::${targetConceptSlug}::${rawRel.type}`;
      }

      if (edgeKeys.has(edgeKey)) {
        failValidation(
          `Duplicate ${rawRel.type} relationship between "${sourceConceptSlug}" and "${targetConceptSlug}"`,
        );
      }
      edgeKeys.add(edgeKey);

      const strength = rawRel.strength ?? 0.8;
      if (typeof strength !== 'number' || !Number.isFinite(strength) || strength < 0 || strength > 1) {
        failValidation('Relationship strength must be a number between 0 and 1');
      }

      const rationale = validateOptionalText(
        rawRel.rationale,
        `relationships[${idx}].rationale`,
        500,
      );
      const { sourcePages } = validateSourcePageRefs(
        rawRel.sourcePages,
        pageIdByNumber,
        `Relationship "${sourceConceptSlug}->${targetConceptSlug}"`,
      );

      return {
        sourceConceptSlug,
        targetConceptSlug,
        type: rawRel.type,
        rationale,
        strength,
        sourcePages,
      };
    },
  );

  assertNoPrerequisiteCycles(relationships);

  return {
    topics,
    subtopics,
    concepts,
    relationships,
  };
}
