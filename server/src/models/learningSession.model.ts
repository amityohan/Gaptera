import mongoose, {
  Schema,
  type HydratedDocument,
  type Model,
  type Types,
} from 'mongoose';

export type LearningSessionScopeType = 'topic' | 'concept';
export type LearningSessionPurpose = 'learning' | 'revision';

export type LearningSessionStatus =
  | 'in_progress'
  | 'evaluating'
  | 'completed'
  | 'failed';

export type ConceptGapStatus = 'covered' | 'partial' | 'incorrect' | 'missing';

export type EvaluationConfidence = 'high' | 'medium' | 'low';

export interface ILearningConceptTarget {
  conceptId: Types.ObjectId;
  slug: string;
  title: string;
}

export interface PublicLearningConceptTarget {
  conceptId: string;
  slug: string;
  title: string;
}

export interface IConceptAssessment {
  conceptId: Types.ObjectId;
  conceptTitle: string;
  status: ConceptGapStatus;
  confidence: EvaluationConfidence;
  reasoning: string;
  whatStudentGotRight: string;
  whatIsMissingOrIncorrect: string;
  sourcePages: number[];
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

export interface ILearningEvaluationScores {
  correctness: number;
  completeness: number;
  clarity: number;
  conceptualConnections: number;
}

export interface ILearningEvaluationResult {
  overallScore: number;
  scores: ILearningEvaluationScores;
  conceptAssessments: IConceptAssessment[];
  strengths: string[];
  knowledgeGaps: string[];
  improvementSuggestions: string[];
  uncertainClaims: string[];
  evaluatedAt: Date;
}

export interface PublicLearningEvaluationResult {
  overallScore: number;
  scores: ILearningEvaluationScores;
  conceptAssessments: PublicConceptAssessment[];
  strengths: string[];
  knowledgeGaps: string[];
  improvementSuggestions: string[];
  uncertainClaims: string[];
  evaluatedAt: string;
}

export interface ILearningSessionVisualContextSnapshot {
  title: string;
  visualType: string;
  takeaway: string;
  pageNumbers: number[];
}

export interface ILearningSessionConceptSnapshot {
  conceptId: Types.ObjectId;
  slug: string;
  title: string;
  explanation: string;
  keyPoints: string[];
  keyTerms: Array<{ term: string; definition: string }>;
  sourcePages: number[];
  visualContext: ILearningSessionVisualContextSnapshot[];
}

export interface ILearningSessionRelationshipSnapshot {
  sourceConceptTitle: string;
  targetConceptTitle: string;
  type: string;
  rationale: string;
}

export interface ILearningSessionVisualSnapshot {
  title: string;
  visualType: string;
  visibleDescription: string;
  educationalTakeaway: string;
  labelsAndComponents: string[];
  sourcePages: number[];
}

export interface ILearningEvaluationContextSnapshot {
  topicTitle: string;
  topicSummary: string;
  targetConcepts: ILearningSessionConceptSnapshot[];
  relationships: ILearningSessionRelationshipSnapshot[];
  visuals: ILearningSessionVisualSnapshot[];
}

export interface ILearningSession {
  userId: Types.ObjectId;
  materialId: Types.ObjectId;
  generationVersion: number;
  scopeType: LearningSessionScopeType;
  sessionPurpose?: LearningSessionPurpose;
  topicId: Types.ObjectId;
  topicTitle: string;
  selectedConceptIds: Types.ObjectId[];
  conceptTargets: ILearningConceptTarget[];
  evaluationContextSnapshot?: ILearningEvaluationContextSnapshot | null;
  promptInstruction: string;
  status: LearningSessionStatus;
  explanationText: string | null;
  submittedAt: Date | null;
  evaluatedAt: Date | null;
  evaluation: ILearningEvaluationResult | null;
  errorCode: string | null;
  errorMessage: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicLearningSession {
  id: string;
  materialId: string;
  generationVersion: number;
  scopeType: LearningSessionScopeType;
  sessionPurpose?: LearningSessionPurpose;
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

const learningConceptTargetSchema = new Schema<ILearningConceptTarget>(
  {
    conceptId: {
      type: Schema.Types.ObjectId,
      ref: 'Concept',
      required: true,
    },
    slug: { type: String, required: true, trim: true, maxlength: 120 },
    title: { type: String, required: true, trim: true, maxlength: 200 },
  },
  { _id: false },
);

const conceptAssessmentSchema = new Schema<IConceptAssessment>(
  {
    conceptId: {
      type: Schema.Types.ObjectId,
      ref: 'Concept',
      required: true,
    },
    conceptTitle: { type: String, required: true, trim: true, maxlength: 200 },
    status: {
      type: String,
      enum: ['covered', 'partial', 'incorrect', 'missing'],
      required: true,
    },
    confidence: {
      type: String,
      enum: ['high', 'medium', 'low'],
      required: true,
    },
    reasoning: { type: String, required: true, trim: true, maxlength: 1200 },
    whatStudentGotRight: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
    whatIsMissingOrIncorrect: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
    sourcePages: { type: [Number], default: [] },
  },
  { _id: false },
);

const learningEvaluationScoresSchema = new Schema<ILearningEvaluationScores>(
  {
    correctness: { type: Number, required: true, min: 0, max: 100 },
    completeness: { type: Number, required: true, min: 0, max: 100 },
    clarity: { type: Number, required: true, min: 0, max: 100 },
    conceptualConnections: { type: Number, required: true, min: 0, max: 100 },
  },
  { _id: false },
);

const learningEvaluationResultSchema = new Schema<ILearningEvaluationResult>(
  {
    overallScore: { type: Number, required: true, min: 0, max: 100 },
    scores: { type: learningEvaluationScoresSchema, required: true },
    conceptAssessments: {
      type: [conceptAssessmentSchema],
      default: [],
      required: true,
    },
    strengths: { type: [String], default: [] },
    knowledgeGaps: { type: [String], default: [] },
    improvementSuggestions: { type: [String], default: [] },
    uncertainClaims: { type: [String], default: [] },
    evaluatedAt: { type: Date, required: true },
  },
  { _id: false },
);

const learningSessionVisualContextSnapshotSchema =
  new Schema<ILearningSessionVisualContextSnapshot>(
    {
      title: { type: String, required: true, trim: true, maxlength: 250 },
      visualType: { type: String, required: true, trim: true, maxlength: 60 },
      takeaway: { type: String, default: '', trim: true, maxlength: 1000 },
      pageNumbers: { type: [Number], default: [] },
    },
    { _id: false },
  );

const learningSessionConceptSnapshotSchema =
  new Schema<ILearningSessionConceptSnapshot>(
    {
      conceptId: {
        type: Schema.Types.ObjectId,
        ref: 'Concept',
        required: true,
      },
      slug: { type: String, required: true, trim: true, maxlength: 120 },
      title: { type: String, required: true, trim: true, maxlength: 200 },
      explanation: { type: String, required: true, trim: true, maxlength: 4000 },
      keyPoints: { type: [String], default: [] },
      keyTerms: {
        type: [
          new Schema(
            {
              term: { type: String, required: true, trim: true, maxlength: 120 },
              definition: {
                type: String,
                required: true,
                trim: true,
                maxlength: 600,
              },
            },
            { _id: false },
          ),
        ],
        default: [],
      },
      sourcePages: { type: [Number], default: [] },
      visualContext: {
        type: [learningSessionVisualContextSnapshotSchema],
        default: [],
      },
    },
    { _id: false },
  );

const learningSessionRelationshipSnapshotSchema =
  new Schema<ILearningSessionRelationshipSnapshot>(
    {
      sourceConceptTitle: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200,
      },
      targetConceptTitle: {
        type: String,
        required: true,
        trim: true,
        maxlength: 200,
      },
      type: { type: String, required: true, trim: true, maxlength: 60 },
      rationale: { type: String, default: '', trim: true, maxlength: 600 },
    },
    { _id: false },
  );

const learningSessionVisualSnapshotSchema =
  new Schema<ILearningSessionVisualSnapshot>(
    {
      title: { type: String, required: true, trim: true, maxlength: 250 },
      visualType: { type: String, required: true, trim: true, maxlength: 60 },
      visibleDescription: {
        type: String,
        default: '',
        trim: true,
        maxlength: 3000,
      },
      educationalTakeaway: {
        type: String,
        default: '',
        trim: true,
        maxlength: 2000,
      },
      labelsAndComponents: { type: [String], default: [] },
      sourcePages: { type: [Number], default: [] },
    },
    { _id: false },
  );

const learningEvaluationContextSnapshotSchema =
  new Schema<ILearningEvaluationContextSnapshot>(
    {
      topicTitle: { type: String, required: true, trim: true, maxlength: 200 },
      topicSummary: { type: String, default: '', trim: true, maxlength: 1500 },
      targetConcepts: {
        type: [learningSessionConceptSnapshotSchema],
        default: [],
        required: true,
      },
      relationships: {
        type: [learningSessionRelationshipSnapshotSchema],
        default: [],
      },
      visuals: {
        type: [learningSessionVisualSnapshotSchema],
        default: [],
      },
    },
    { _id: false },
  );

const learningSessionSchema = new Schema<ILearningSession>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    materialId: {
      type: Schema.Types.ObjectId,
      ref: 'Material',
      required: true,
    },
    generationVersion: {
      type: Number,
      required: true,
      min: 1,
    },
    scopeType: {
      type: String,
      enum: ['topic', 'concept'],
      required: true,
    },
    sessionPurpose: {
      type: String,
      enum: ['learning', 'revision'],
      default: 'learning',
    },
    topicId: {
      type: Schema.Types.ObjectId,
      ref: 'Topic',
      required: true,
    },
    topicTitle: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    selectedConceptIds: {
      type: [Schema.Types.ObjectId],
      ref: 'Concept',
      default: [],
      required: true,
    },
    conceptTargets: {
      type: [learningConceptTargetSchema],
      default: [],
      required: true,
    },
    evaluationContextSnapshot: {
      type: learningEvaluationContextSnapshotSchema,
      default: null,
    },
    promptInstruction: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },
    status: {
      type: String,
      enum: ['in_progress', 'evaluating', 'completed', 'failed'],
      default: 'in_progress',
      required: true,
    },
    explanationText: {
      type: String,
      default: null,
      maxlength: 15_000,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    evaluatedAt: {
      type: Date,
      default: null,
    },
    evaluation: {
      type: learningEvaluationResultSchema,
      default: null,
    },
    errorCode: {
      type: String,
      default: null,
      maxlength: 100,
    },
    errorMessage: {
      type: String,
      default: null,
      maxlength: 500,
    },
  },
  {
    collection: 'learning_sessions',
    timestamps: true,
  },
);

learningSessionSchema.index({ userId: 1, materialId: 1, createdAt: -1 });
learningSessionSchema.index({ materialId: 1, generationVersion: 1 });

export const LearningSession: Model<ILearningSession> =
  (mongoose.models.LearningSession as Model<ILearningSession> | undefined) ??
  mongoose.model<ILearningSession>('LearningSession', learningSessionSchema);

export function toPublicLearningSession(
  session: HydratedDocument<ILearningSession>,
): PublicLearningSession {
  return {
    id: String(session._id),
    materialId: String(session.materialId),
    generationVersion: session.generationVersion,
    scopeType: session.scopeType,
    topicId: String(session.topicId),
    topicTitle: session.topicTitle,
    selectedConceptIds: (session.selectedConceptIds ?? []).map(String),
    conceptTargets: (session.conceptTargets ?? []).map((t) => ({
      conceptId: String(t.conceptId),
      slug: t.slug,
      title: t.title,
    })),
    promptInstruction: session.promptInstruction,
    status: session.status,
    explanationText: session.explanationText ?? null,
    submittedAt: session.submittedAt ? session.submittedAt.toISOString() : null,
    evaluatedAt: session.evaluatedAt ? session.evaluatedAt.toISOString() : null,
    evaluation: session.evaluation
      ? {
          overallScore: session.evaluation.overallScore,
          scores: {
            correctness: session.evaluation.scores.correctness,
            completeness: session.evaluation.scores.completeness,
            clarity: session.evaluation.scores.clarity,
            conceptualConnections:
              session.evaluation.scores.conceptualConnections,
          },
          conceptAssessments: (
            session.evaluation.conceptAssessments ?? []
          ).map((a) => ({
            conceptId: String(a.conceptId),
            conceptTitle: a.conceptTitle,
            status: a.status,
            confidence: a.confidence,
            reasoning: a.reasoning,
            whatStudentGotRight: a.whatStudentGotRight ?? '',
            whatIsMissingOrIncorrect: a.whatIsMissingOrIncorrect ?? '',
            sourcePages: [...(a.sourcePages ?? [])],
          })),
          strengths: [...(session.evaluation.strengths ?? [])],
          knowledgeGaps: [...(session.evaluation.knowledgeGaps ?? [])],
          improvementSuggestions: [
            ...(session.evaluation.improvementSuggestions ?? []),
          ],
          uncertainClaims: [...(session.evaluation.uncertainClaims ?? [])],
          evaluatedAt: session.evaluation.evaluatedAt.toISOString(),
        }
      : null,
    errorCode: session.errorCode ?? null,
    errorMessage: session.errorMessage ?? null,
    createdAt: session.createdAt.toISOString(),
    updatedAt: session.updatedAt.toISOString(),
  };
}
