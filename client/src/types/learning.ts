import type { MaterialStructuringStatus } from './material';

export type LearningSessionScopeType = 'topic' | 'concept';

export type LearningSessionStatus =
  | 'in_progress'
  | 'evaluating'
  | 'completed'
  | 'failed';

export type ConceptGapStatus = 'covered' | 'partial' | 'incorrect' | 'missing';

export type EvaluationConfidence = 'high' | 'medium' | 'low';

export interface PublicSourcePageRef {
  pageNumber: number;
  materialPageId: string;
  excerpt: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface PublicStructuredConcept {
  id: string;
  materialId: string;
  topicId: string;
  subtopicId: string | null;
  generationVersion: number;
  slug: string;
  title: string;
  order: number;
  sourcePages: PublicSourcePageRef[];
}

export interface PublicSubtopicWithConcepts {
  id: string;
  materialId: string;
  topicId: string;
  generationVersion: number;
  slug: string;
  title: string;
  order: number;
  concepts: PublicStructuredConcept[];
}

export interface PublicTopicHierarchy {
  id: string;
  materialId: string;
  generationVersion: number;
  slug: string;
  title: string;
  summary: string;
  order: number;
  subtopics: PublicSubtopicWithConcepts[];
  directConcepts: PublicStructuredConcept[];
}

export interface MaterialStructureResponse {
  materialId: string;
  structuringStatus: MaterialStructuringStatus;
  version: number;
  topics: PublicTopicHierarchy[];
}

export interface PublicLearningConceptTarget {
  conceptId: string;
  slug: string;
  title: string;
}

export interface PublicConceptAssessment {
  conceptId: string;
  conceptTitle: string;
  status: ConceptGapStatus;
  confidence: EvaluationConfidence;
  reasoning: string;
  whatStudentGotRight: string;
  whatIsMissingOrIncorrect: string;
  sourcePages: number[];
}

export interface LearningEvaluationScores {
  correctness: number;
  completeness: number;
  clarity: number;
  conceptualConnections: number;
}

export interface PublicLearningEvaluationResult {
  overallScore: number;
  scores: LearningEvaluationScores;
  conceptAssessments: PublicConceptAssessment[];
  strengths: string[];
  knowledgeGaps: string[];
  improvementSuggestions: string[];
  uncertainClaims: string[];
  evaluatedAt: string;
}

export interface PublicLearningSession {
  id: string;
  materialId: string;
  generationVersion: number;
  scopeType: LearningSessionScopeType;
  topicId: string;
  topicTitle: string;
  selectedConceptIds: string[];
  conceptTargets: PublicLearningConceptTarget[];
  promptInstruction: string;
  status: LearningSessionStatus;
  explanationText: string | null;
  submittedAt: string | null;
  evaluatedAt: string | null;
  evaluation: PublicLearningEvaluationResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateLearningSessionPayload {
  topicId?: string;
  conceptId?: string;
}

export interface LearningSessionResponse {
  session: PublicLearningSession;
}

export interface LearningSessionsListResponse {
  sessions: PublicLearningSession[];
}

export interface SubmitExplanationResponse {
  session: PublicLearningSession;
  evaluationStatus: 'completed' | 'pending';
}
