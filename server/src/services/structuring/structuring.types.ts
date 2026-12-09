import type { Types } from 'mongoose';
import type { StructuringProfileConfig } from '../../config/structuringProfiles.js';
import type {
  ConceptAttributionStatus,
  IConceptKeyTerm,
} from '../../models/concept.model.js';
import type { ConceptRelationshipType } from '../../models/conceptRelationship.model.js';
import type { MaterialStructuringErrorCode } from '../../models/material.model.js';
import type {
  IVisualReferenceCandidate,
  StructuringJobStage,
  VisualReferenceKind,
} from '../../models/materialStructuringJob.model.js';
import type {
  INormalizedVisualBbox,
  VisualAssetType,
  VisualExtractionMethod,
} from '../../models/materialVisualAsset.model.js';
import type {
  IPageRange,
  ISourcePageRef,
  SourceConfidence,
} from '../../models/sourcePageRef.schema.js';
import type {
  IVisualComponentRelationship,
  VisualAnalysisStatus,
  VisualClassification,
  VisualInterpretationConfidence,
  VisualInterpretationType,
  VisualResolutionTier,
} from '../../models/visualInterpretation.model.js';
import type { VisualAssetMimeType } from '../storage/visualAssetStorage.interface.js';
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

export interface RawVisualReferenceDraft {
  pageNumber: number;
  label: string;
  kind: VisualReferenceKind;
  description?: string;
  conceptSlugs?: string[];
}

export interface StructuringVisualOccurrenceInput {
  id: string;
  materialVisualAssetId: string;
  pageNumber: number;
  materialPageId?: string | null;
  assetType: VisualAssetType;
  bbox: INormalizedVisualBbox | null;
  extractionMethod: VisualExtractionMethod;
  nearbyCaption: string | null;
}

export interface StructuringVisualAssetInput {
  id: string;
  contentHash: string;
  storageKey: string;
  mimeType: VisualAssetMimeType;
  width: number;
  height: number;
  sizeBytes: number;
  occurrences: StructuringVisualOccurrenceInput[];
}

export interface RawVisualInterpretationDraft {
  materialVisualAssetId: string;
  occurrenceIds: string[];
  primaryOccurrenceId: string;
  analysisStatus: VisualAnalysisStatus;
  classification: VisualClassification;
  resolutionTier: VisualResolutionTier | null;
  title: string;
  visualType: VisualInterpretationType;
  visibleDescription: string;
  inferredMeaning: string;
  undeterminedAspects: string[];
  labelsAndComponents: string[];
  componentRelationships: IVisualComponentRelationship[];
  educationalTakeaway: string;
  confidence: VisualInterpretationConfidence;
  relatedTopicSlugs: string[];
  relatedConceptSlugs: string[];
  sourcePages: RawSourcePageRef[];
}

export interface ValidatedConceptVisualContextDraft {
  materialVisualAssetId: Types.ObjectId;
  occurrenceId: Types.ObjectId;
  title: string;
  visualType: VisualInterpretationType;
  takeaway: string;
  pageNumbers: number[];
}

export interface ValidatedVisualInterpretationDraft {
  materialVisualAssetId: Types.ObjectId;
  occurrenceIds: Types.ObjectId[];
  primaryOccurrenceId: Types.ObjectId;
  analysisStatus: VisualAnalysisStatus;
  classification: VisualClassification;
  resolutionTier: VisualResolutionTier | null;
  title: string;
  visualType: VisualInterpretationType;
  visibleDescription: string;
  inferredMeaning: string;
  undeterminedAspects: string[];
  labelsAndComponents: string[];
  componentRelationships: IVisualComponentRelationship[];
  educationalTakeaway: string;
  confidence: VisualInterpretationConfidence;
  relatedTopicSlugs: string[];
  relatedConceptSlugs: string[];
  sourcePages: ISourcePageRef[];
}

export interface StructuringPipelineMeta {
  totalPages: number;
  totalChunks: number;
  completedChunks: number;
  cacheHits: number;
  cacheMisses: number;
  incompleteCoverage: boolean;
  coveredPageNumbers: number[];
  uncoveredPageNumbers: number[];
  coverageReason: string | null;
  visualReferences: IVisualReferenceCandidate[];
  visualCandidatesTotal?: number;
  visualsAnalyzed?: number;
  visualsSkippedBudget?: number;
  visualCoverageIncomplete?: boolean;
}

export interface StructuringProgressEvent {
  stage: StructuringJobStage;
  totalPages?: number;
  totalChunks?: number;
  completedChunks?: number;
  cacheHits?: number;
  cacheMisses?: number;
  coveredPageNumbers?: number[];
  uncoveredPageNumbers?: number[];
  incompleteCoverage?: boolean;
  coverageReason?: string | null;
  visualCandidatesTotal?: number;
  visualsAnalyzed?: number;
  visualsSkippedBudget?: number;
  visualCoverageIncomplete?: boolean;
}

export interface RawStructuredMaterialDraft {
  topics: RawTopicDraft[];
  subtopics?: RawSubtopicDraft[];
  concepts: RawConceptDraft[];
  relationships?: RawRelationshipDraft[];
  visualReferences?: RawVisualReferenceDraft[];
  visualInterpretations?: RawVisualInterpretationDraft[];
  pipelineMeta?: StructuringPipelineMeta;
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
  visualContext?: ValidatedConceptVisualContextDraft[];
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
  visualInterpretations?: ValidatedVisualInterpretationDraft[];
}

export interface ContentStructuringInput {
  materialId: string;
  originalFileName: string;
  pageCount: number;
  pages: Array<{
    pageNumber: number;
    materialPageId?: string;
    text: string;
  }>;
  visualAssets?: StructuringVisualAssetInput[];
  userId?: string;
  generationVersion?: number;
  profile?: StructuringProfileConfig;
  /**
   * When true (explicit fresh regeneration), bypasses persistent stage cache reads
   * so Gemini produces fresh output while still updating the cache with the validated result.
   */
  bypassCache?: boolean;
  signal?: AbortSignal;
  onProgress?: (event: StructuringProgressEvent) => Promise<void> | void;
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
