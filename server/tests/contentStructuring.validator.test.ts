import { Types } from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  ContentStructuringError,
  type PageIdByNumberMap,
  type RawStructuredMaterialDraft,
} from '../src/services/structuring/structuring.types.js';
import {
  validateKeyPoints,
  validateKeyTerms,
  validateOrder,
  validateRequiredText,
  validateSlug,
  validateSourcePageRefs,
  validateStructuredDraft,
} from '../src/services/structuring/structuring.validator.js';

function makePageMap(...pageNumbers: number[]): PageIdByNumberMap {
  const map: PageIdByNumberMap = new Map();
  for (const num of pageNumbers) {
    map.set(num, new Types.ObjectId());
  }
  return map;
}

function makeBaseDraft(): RawStructuredMaterialDraft {
  return {
    topics: [
      {
        slug: 'memory-systems',
        title: 'Memory Systems',
        summary: 'Overview of memory stages',
        sourcePages: [{ pageNumber: 1, excerpt: 'Memory stages', confidence: 'high' }],
      },
    ],
    subtopics: [
      {
        topicSlug: 'memory-systems',
        slug: 'long-term-memory',
        title: 'Long-Term Memory',
        sourcePages: [{ pageNumber: 2, confidence: 'medium' }],
      },
    ],
    concepts: [
      {
        topicSlug: 'memory-systems',
        subtopicSlug: 'long-term-memory',
        slug: 'consolidation',
        title: 'Consolidation',
        explanation: 'Stabilizing newly encoded memories over time.',
        keyPoints: ['Occurs during sleep'],
        keyTerms: [{ term: 'Synapse', definition: 'Junction between neurons' }],
        sourcePages: [
          { pageNumber: 2, confidence: 'low', excerpt: 'first mention' },
          { pageNumber: 2, confidence: 'high', excerpt: 'stronger match' },
          { pageNumber: 1, confidence: 'medium' },
        ],
      },
      {
        topicSlug: 'memory-systems',
        subtopicSlug: null,
        slug: 'sensory-buffer',
        title: 'Sensory Buffer',
        explanation: 'Brief persistence of sensory impressions.',
        attributionStatus: 'unattributed',
      },
    ],
    relationships: [
      {
        sourceConceptSlug: 'sensory-buffer',
        targetConceptSlug: 'consolidation',
        type: 'prerequisite',
        rationale: 'Information enters sensory memory before consolidation.',
        strength: 0.9,
        sourcePages: [{ pageNumber: 1 }],
      },
    ],
  };
}

describe('structuring.validator', () => {
  describe('primitive validators', () => {
    it('normalizes and validates kebab-case slugs', () => {
      expect(validateSlug('  Active-Recall_1 '.replace('_', '-'), 'Topic')).toBe(
        'active-recall-1',
      );
      expect(() => validateSlug('Invalid Slug!', 'Topic')).toThrow(
        ContentStructuringError,
      );
      expect(() => validateSlug(123, 'Topic')).toThrow(
        ContentStructuringError,
      );
      expect(() => validateSlug('a'.repeat(121), 'Topic')).toThrow(
        ContentStructuringError,
      );
    });

    it('enforces required text, optional bounds, order, keyPoints, and keyTerms', () => {
      expect(validateRequiredText('  Title  ', 'title', 20)).toBe('Title');
      expect(() => validateRequiredText('   ', 'title', 20)).toThrow(
        ContentStructuringError,
      );
      expect(() => validateRequiredText('x'.repeat(21), 'title', 20)).toThrow(
        ContentStructuringError,
      );

      expect(validateOrder(undefined, 3)).toBe(3);
      expect(validateOrder(0, 3)).toBe(0);
      expect(() => validateOrder(-1, 0)).toThrow(ContentStructuringError);
      expect(() => validateOrder(1.5, 0)).toThrow(ContentStructuringError);

      expect(validateKeyPoints([' Point 1 ', 'Point 2'])).toEqual([
        'Point 1',
        'Point 2',
      ]);
      expect(() => validateKeyPoints([''])).toThrow(ContentStructuringError);
      expect(() => validateKeyPoints(Array(16).fill('ok'))).toThrow(
        ContentStructuringError,
      );

      expect(
        validateKeyTerms([{ term: ' ATP ', definition: ' Energy carrier ' }]),
      ).toEqual([{ term: 'ATP', definition: 'Energy carrier' }]);
      expect(() => validateKeyTerms([{ term: 'ATP' }])).toThrow(
        ContentStructuringError,
      );
    });

    it('deduplicates sourcePages by pageNumber keeping highest confidence, sorts, and computes pageRange', () => {
      const pageMap = makePageMap(1, 2, 3);
      const { sourcePages, pageRange } = validateSourcePageRefs(
        [
          { pageNumber: 3, excerpt: 'third', confidence: 'low' },
          { pageNumber: 1, excerpt: 'weak', confidence: 'low' },
          { pageNumber: 1, excerpt: 'strong', confidence: 'high' },
        ],
        pageMap,
        'Concept "test"',
      );

      expect(sourcePages).toEqual([
        {
          pageNumber: 1,
          materialPageId: pageMap.get(1),
          excerpt: 'strong',
          confidence: 'high',
        },
        {
          pageNumber: 3,
          materialPageId: pageMap.get(3),
          excerpt: 'third',
          confidence: 'low',
        },
      ]);
      expect(pageRange).toEqual({ startPage: 1, endPage: 3 });
    });

    it('rejects non-existent or out-of-range page numbers in sourcePages', () => {
      const pageMap = makePageMap(1, 2);
      expect(() =>
        validateSourcePageRefs([{ pageNumber: 0 }], pageMap, 'Topic "t"'),
      ).toThrow(ContentStructuringError);
      expect(() =>
        validateSourcePageRefs([{ pageNumber: 99 }], pageMap, 'Topic "t"'),
      ).toThrow(/non-existent pageNumber 99/);
    });
  });

  describe('validateStructuredDraft', () => {
    it('accepts valid hierarchy with direct concepts, subtopic concepts, grounded & unattributed states', () => {
      const pageMap = makePageMap(1, 2);
      const validated = validateStructuredDraft(makeBaseDraft(), pageMap);

      expect(validated.topics).toHaveLength(1);
      expect(validated.subtopics).toHaveLength(1);
      expect(validated.concepts).toHaveLength(2);
      expect(validated.concepts[0].attributionStatus).toBe('grounded');
      expect(validated.concepts[0].pageRange).toEqual({
        startPage: 1,
        endPage: 2,
      });
      expect(validated.concepts[1].subtopicSlug).toBeNull();
      expect(validated.concepts[1].attributionStatus).toBe('unattributed');
      expect(validated.concepts[1].pageRange).toBeNull();
      expect(validated.relationships).toHaveLength(1);
    });

    it('rejects empty topics or concepts and duplicate slugs', () => {
      const pageMap = makePageMap(1, 2);

      const noTopics = makeBaseDraft();
      noTopics.topics = [];
      expect(() => validateStructuredDraft(noTopics, pageMap)).toThrow(
        ContentStructuringError,
      );

      const dupTopics = makeBaseDraft();
      dupTopics.topics.push({
        slug: 'memory-systems',
        title: 'Duplicate',
      });
      expect(() => validateStructuredDraft(dupTopics, pageMap)).toThrow(
        /Duplicate topic slug/,
      );

      const dupSubtopics = makeBaseDraft();
      dupSubtopics.subtopics!.push({
        topicSlug: 'memory-systems',
        slug: 'long-term-memory',
        title: 'Duplicate Subtopic',
      });
      expect(() => validateStructuredDraft(dupSubtopics, pageMap)).toThrow(
        /Duplicate subtopic slug/,
      );

      const dupConcepts = makeBaseDraft();
      dupConcepts.concepts.push({
        topicSlug: 'memory-systems',
        slug: 'consolidation',
        title: 'Dup Concept',
        explanation: 'Duplicate slug',
      });
      expect(() => validateStructuredDraft(dupConcepts, pageMap)).toThrow(
        /Duplicate concept slug/,
      );
    });

    it('rejects broken topic/subtopic hierarchy references and mismatched parent pairs', () => {
      const pageMap = makePageMap(1, 2);
      const draft = makeBaseDraft();
      draft.topics.push({ slug: 'second-topic', title: 'Second Topic' });
      draft.subtopics!.push({
        topicSlug: 'second-topic',
        slug: 'second-subtopic',
        title: 'Second Subtopic',
      });
      // Concept claims first topic but subtopic from second-topic
      draft.concepts[0].topicSlug = 'memory-systems';
      draft.concepts[0].subtopicSlug = 'second-subtopic';

      expect(() => validateStructuredDraft(draft, pageMap)).toThrow(
        /unknown subtopic "second-subtopic" in topic "memory-systems"/,
      );

      const badSubtopicTopic = makeBaseDraft();
      badSubtopicTopic.subtopics![0].topicSlug = 'missing-topic';
      expect(() => validateStructuredDraft(badSubtopicTopic, pageMap)).toThrow(
        /unknown topic "missing-topic"/,
      );
    });

    it('rejects inconsistent attributionStatus combinations', () => {
      const pageMap = makePageMap(1, 2);

      const groundedNoPages = makeBaseDraft();
      groundedNoPages.concepts[1].attributionStatus = 'grounded';
      expect(() => validateStructuredDraft(groundedNoPages, pageMap)).toThrow(
        /marked grounded must reference at least one valid page/,
      );

      const unattributedWithPages = makeBaseDraft();
      unattributedWithPages.concepts[0].attributionStatus = 'unattributed';
      expect(() =>
        validateStructuredDraft(unattributedWithPages, pageMap),
      ).toThrow(/marked unattributed cannot carry sourcePages/);
    });

    it('rejects relationship self-loops, unknown concept slugs, symmetric related duplicates, and prerequisite cycles', () => {
      const pageMap = makePageMap(1, 2);

      const selfLoop = makeBaseDraft();
      selfLoop.relationships = [
        {
          sourceConceptSlug: 'consolidation',
          targetConceptSlug: 'consolidation',
          type: 'related',
        },
      ];
      expect(() => validateStructuredDraft(selfLoop, pageMap)).toThrow(
        /cannot have a relationship with itself/,
      );

      const unknownConcept = makeBaseDraft();
      unknownConcept.relationships = [
        {
          sourceConceptSlug: 'consolidation',
          targetConceptSlug: 'non-existent',
          type: 'related',
        },
      ];
      expect(() => validateStructuredDraft(unknownConcept, pageMap)).toThrow(
        /unknown target concept/,
      );

      const symmetricDup = makeBaseDraft();
      symmetricDup.relationships = [
        {
          sourceConceptSlug: 'consolidation',
          targetConceptSlug: 'sensory-buffer',
          type: 'related',
        },
        {
          sourceConceptSlug: 'sensory-buffer',
          targetConceptSlug: 'consolidation',
          type: 'related',
        },
      ];
      expect(() => validateStructuredDraft(symmetricDup, pageMap)).toThrow(
        /Duplicate related relationship/,
      );

      const cyclic = makeBaseDraft();
      cyclic.concepts.push({
        topicSlug: 'memory-systems',
        slug: 'working-memory',
        title: 'Working Memory',
        explanation: 'Short-term buffer.',
        sourcePages: [{ pageNumber: 1 }],
      });
      cyclic.relationships = [
        {
          sourceConceptSlug: 'sensory-buffer',
          targetConceptSlug: 'working-memory',
          type: 'prerequisite',
        },
        {
          sourceConceptSlug: 'working-memory',
          targetConceptSlug: 'consolidation',
          type: 'prerequisite',
        },
        {
          sourceConceptSlug: 'consolidation',
          targetConceptSlug: 'sensory-buffer',
          type: 'prerequisite',
        },
      ];
      expect(() => validateStructuredDraft(cyclic, pageMap)).toThrow(
        /Prerequisite relationships cannot contain cycles/,
      );
    });
  });
});
