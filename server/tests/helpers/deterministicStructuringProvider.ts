import type {
  ContentStructuringInput,
  ContentStructuringProvider,
  RawStructuredMaterialDraft,
} from '../../src/services/structuring/structuring.types.js';

export type DeterministicProviderBehavior =
  | { kind: 'valid' }
  | { kind: 'override'; draft: RawStructuredMaterialDraft }
  | { kind: 'throw'; error: Error };

/**
 * Deterministic in-memory ContentStructuringProvider for unit and integration tests.
 * Produces structured topics, subtopics, concepts (including direct topic concepts and
 * unattributed concepts when multi-page), and non-cyclic prerequisite + symmetric related edges.
 */
export class DeterministicStructuringProvider implements ContentStructuringProvider {
  readonly isConfigured = true;
  public calls: ContentStructuringInput[] = [];
  private behavior: DeterministicProviderBehavior;
  private onBeforeReturn?: () => Promise<void> | void;

  constructor(
    behavior: DeterministicProviderBehavior = { kind: 'valid' },
    onBeforeReturn?: () => Promise<void> | void,
  ) {
    this.behavior = behavior;
    this.onBeforeReturn = onBeforeReturn;
  }

  setBehavior(behavior: DeterministicProviderBehavior): void {
    this.behavior = behavior;
  }

  async structurePages(
    input: ContentStructuringInput,
  ): Promise<RawStructuredMaterialDraft> {
    this.calls.push(input);
    if (this.onBeforeReturn) {
      await this.onBeforeReturn();
    }

    if (this.behavior.kind === 'throw') {
      throw this.behavior.error;
    }

    if (this.behavior.kind === 'override') {
      return this.behavior.draft;
    }

    return buildDeterministicDraft(input);
  }
}

export function buildDeterministicDraft(
  input: ContentStructuringInput,
): RawStructuredMaterialDraft {
  const firstPage = input.pages[0]?.pageNumber ?? 1;
  const lastPage = input.pages[input.pages.length - 1]?.pageNumber ?? firstPage;
  const midPage = input.pages.length > 1 ? input.pages[1].pageNumber : firstPage;

  return {
    topics: [
      {
        slug: 'foundations-of-memory',
        title: 'Foundations of Memory',
        summary: 'Core mechanisms behind encoding, consolidation, and active retrieval.',
        order: 0,
        sourcePages: [
          {
            pageNumber: firstPage,
            excerpt: 'Active recall strengthens retrieval pathways.',
            confidence: 'high',
          },
        ],
      },
      {
        slug: 'elaborative-learning',
        title: 'Elaborative Learning Techniques',
        summary: 'Explaining complex ideas simply to expose conceptual blind spots.',
        order: 1,
        sourcePages: [
          {
            pageNumber: lastPage,
            excerpt: 'Teach a concept in plain language to find gaps.',
            confidence: 'medium',
          },
        ],
      },
    ],
    subtopics: [
      {
        topicSlug: 'foundations-of-memory',
        slug: 'retrieval-practice',
        title: 'Retrieval Practice',
        summary: 'Testing yourself before rereading source material.',
        order: 0,
        sourcePages: [
          {
            pageNumber: firstPage,
            excerpt: 'Self-testing produces stronger retention than passive review.',
            confidence: 'high',
          },
        ],
      },
      {
        topicSlug: 'elaborative-learning',
        slug: 'feynman-method',
        title: 'Feynman Method',
        summary: 'Iterative simplification and gap remediation.',
        order: 0,
        sourcePages: [
          {
            pageNumber: lastPage,
            confidence: 'medium',
          },
        ],
      },
    ],
    concepts: [
      {
        topicSlug: 'foundations-of-memory',
        subtopicSlug: 'retrieval-practice',
        slug: 'active-recall',
        title: 'Active Recall',
        explanation:
          'Actively reconstructing knowledge from memory instead of passively re-reading notes.',
        keyPoints: [
          'Forces effortful retrieval of target ideas',
          'Reveals forgotten links immediately',
        ],
        keyTerms: [
          {
            term: 'Testing Effect',
            definition: 'Improved long-term retention from retrieving information.',
          },
        ],
        order: 0,
        sourcePages: [
          {
            pageNumber: firstPage,
            excerpt: 'Effortful retrieval improves durable retention.',
            confidence: 'high',
          },
        ],
        attributionStatus: 'grounded',
      },
      {
        topicSlug: 'foundations-of-memory',
        subtopicSlug: null,
        slug: 'spacing-effect',
        title: 'Spacing Effect',
        explanation:
          'Distributing study sessions across intervals yields stronger consolidation than cramming.',
        keyPoints: ['Combines well with retrieval practice'],
        order: 1,
        sourcePages: [
          {
            pageNumber: midPage,
            confidence: 'high',
          },
        ],
        attributionStatus: 'grounded',
      },
      {
        topicSlug: 'elaborative-learning',
        subtopicSlug: 'feynman-method',
        slug: 'knowledge-gap-detection',
        title: 'Knowledge Gap Detection',
        explanation:
          'Identifying where an explanation stalls or relies on unexamined jargon.',
        keyPoints: ['Pinpoints weak causal links'],
        order: 0,
        sourcePages: [
          {
            pageNumber: lastPage,
            confidence: 'medium',
          },
        ],
        attributionStatus: 'grounded',
      },
    ],
    relationships: [
      {
        sourceConceptSlug: 'active-recall',
        targetConceptSlug: 'knowledge-gap-detection',
        type: 'prerequisite',
        rationale: 'Attempting recall exposes the specific gaps that elaboration targets.',
        strength: 0.9,
        sourcePages: [{ pageNumber: firstPage, confidence: 'high' }],
      },
      {
        sourceConceptSlug: 'active-recall',
        targetConceptSlug: 'spacing-effect',
        type: 'related',
        rationale: 'Spaced retrieval combines spacing intervals with active testing.',
        strength: 0.85,
        sourcePages: [{ pageNumber: midPage, confidence: 'medium' }],
      },
    ],
  };
}
