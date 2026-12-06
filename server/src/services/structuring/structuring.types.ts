import type { Types } from 'mongoose';
import type { StructuringProfileConfig } from '../../config/structuringProfiles.js';
import type {
  ConceptAttributionStatus,
  IConceptKeyTerm,
} from '../../models/concept.model.js';
import type { ConceptRelationshipType } from '../../models/conceptRelationship.model.js';
import type { MaterialStructuringErrorCode } from '../../models/material.model.js';
import type {
  IPageRange,
  ISourcePageRef,
  SourceConfidence,
} from '../../models/sourcePageRef.schema.js';
import { AppError } from '../../utils/appError.js';

export interface RawSourcePageRef {
  pageNumber: number;
  excerpt?: string;
  confidence?: SourceConfidence;
}

export interface RawTopicDraft {
  slug: string;
  title: string;
  summary?: string;
  order?: number;
  sourcePages?: RawSourcePageRef[];
}

export interface RawSubtopicDraft {
  topicSlug: string;
  slug: string;
  title: string;
  summary?: string;
  order?: number;
  sourcePages?: RawSourcePageRef[];
}

export interface RawConceptDraft {
  topicSlug: string;
  subtopicSlug?: string | null;
  slug: string;
  title: string;
  explanation: string;
  keyPoints?: string[];
  keyTerms?: IConceptKeyTerm[];
  order?: number;
  sourcePages?: RawSourcePageRef[];
  attributionStatus?: ConceptAttributionStatus;
}

export interface RawRelationshipDraft {
  sourceConceptSlug: string;
  targetConceptSlug: string;
  type: ConceptRelationshipType;
  rationale?: string;
  strength?: number;
  sourcePages?: RawSourcePageRef[];
}

export interface RawStructuredMaterialDraft {
  topics: RawTopicDraft[];
  subtopics?: RawSubtopicDraft[];
  concepts: RawConceptDraft[];
  relationships?: RawRelationshipDraft[];
}

export interface ValidatedTopicDraft {
  slug: string;
  title: string;
  summary: string;
  order: number;
  sourcePages: ISourcePageRef[];
  pageRange: IPageRange | null;
}

export interface ValidatedSubtopicDraft {
  topicSlug: string;
  slug: string;
  title: string;
  summary: string;
  order: number;
  sourcePages: ISourcePageRef[];
  pageRange: IPageRange | null;
}

export interface ValidatedConceptDraft {
  topicSlug: string;
  subtopicSlug: string | null;
  slug: string;
  title: string;
  explanation: string;
  keyPoints: string[];
  keyTerms: IConceptKeyTerm[];
  order: number;
  sourcePages: ISourcePageRef[];
  pageRange: IPageRange | null;
  attributionStatus: ConceptAttributionStatus;
}

export interface ValidatedRelationshipDraft {
  sourceConceptSlug: string;
  targetConceptSlug: string;
  type: ConceptRelationshipType;
  rationale: string;
  strength: number;
  sourcePages: ISourcePageRef[];
}

export interface ValidatedStructuredDraft {
  topics: ValidatedTopicDraft[];
  subtopics: ValidatedSubtopicDraft[];
  concepts: ValidatedConceptDraft[];
  relationships: ValidatedRelationshipDraft[];
}

export interface ContentStructuringInput {
  materialId: string;
  originalFileName: string;
  pageCount: number;
  pages: Array<{
    pageNumber: number;
    text: string;
  }>;
  userId?: string;
  generationVersion?: number;
  profile?: StructuringProfileConfig;
}

export interface ContentStructuringProvider {
  readonly isConfigured: boolean;
  structurePages(
    input: ContentStructuringInput,
  ): Promise<RawStructuredMaterialDraft>;
}

export type PageIdByNumberMap = Map<number, Types.ObjectId>;

/**
 * Controlled content-structuring error carrying a safe client-facing error code.
 */
export class ContentStructuringError extends AppError {
  readonly code: MaterialStructuringErrorCode;

  constructor(
    code: MaterialStructuringErrorCode,
    statusCode: number,
    message: string,
  ) {
    super(statusCode, message);
    this.name = 'ContentStructuringError';
    this.code = code;
  }
}
