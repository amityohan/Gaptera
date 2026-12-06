import type {
  ConceptGapStatus,
  EvaluationConfidence,
  ILearningEvaluationScores,
} from '../../models/learningSession.model.js';
import { AppError } from '../../utils/appError.js';

export type LearningEvaluationErrorCode =
  | 'EVALUATION_PROVIDER_NOT_CONFIGURED'
  | 'INVALID_EVALUATION_OUTPUT'
  | 'EVALUATION_BUDGET_EXCEEDED'
  | 'EVALUATION_TIMEOUT'
  | 'EVALUATION_FAILED';

export class LearningEvaluationError extends AppError {
  readonly code: LearningEvaluationErrorCode;

  constructor(
    code: LearningEvaluationErrorCode,
    statusCode: number,
    message: string,
  ) {
    super(statusCode, message);
    this.name = 'LearningEvaluationError';
    this.code = code;
  }
}

export interface EvaluationConceptContext {
  conceptId: string;
  slug: string;
  title: string;
  explanation: string;
  keyPoints: string[];
  keyTerms: Array<{ term: string; definition: string }>;
  sourcePages: number[];
  visualContext: Array<{
    title: string;
    visualType: string;
    takeaway: string;
    pageNumbers: number[];
  }>;
}

export interface EvaluationRelationshipContext {
  sourceConceptTitle: string;
  targetConceptTitle: string;
  type: string;
  rationale: string;
}

export interface EvaluationVisualContext {
  title: string;
  visualType: string;
  visibleDescription: string;
  educationalTakeaway: string;
  labelsAndComponents: string[];
  sourcePages: number[];
}

export interface LearningEvaluationInput {
  sessionId: string;
  userId: string;
  materialId: string;
  generationVersion: number;
  scopeType: 'topic' | 'concept';
  topicTitle: string;
  topicSummary: string;
  targetConcepts: EvaluationConceptContext[];
  relationships: EvaluationRelationshipContext[];
  visuals: EvaluationVisualContext[];
  explanationText: string;
}

export interface ValidatedConceptAssessmentDraft {
  conceptId: string;
  conceptTitle: string;
  status: ConceptGapStatus;
  confidence: EvaluationConfidence;
  reasoning: string;
  whatStudentGotRight: string;
  whatIsMissingOrIncorrect: string;
  sourcePages: number[];
}

export interface ValidatedLearningEvaluation {
  overallScore: number;
  scores: ILearningEvaluationScores;
  conceptAssessments: ValidatedConceptAssessmentDraft[];
  strengths: string[];
  knowledgeGaps: string[];
  improvementSuggestions: string[];
  uncertainClaims: string[];
}

export interface LearningEvaluationProvider {
  readonly isConfigured: boolean;
  evaluateExplanation(
    input: LearningEvaluationInput,
  ): Promise<ValidatedLearningEvaluation>;
}
