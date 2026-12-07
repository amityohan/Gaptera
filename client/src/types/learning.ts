import type { MaterialStructuringStatus, PublicMaterial } from './material';

export type StructuringProfileName = 'economy' | 'balanced';

export type StructuringJobStatus = 'queued' | 'running' | 'completed' | 'failed';

export type StructuringJobStage =
  | 'queued'
  | 'chunking'
  | 'text_analysis'
  | 'visual_selection'
  | 'visual_analysis'
  | 'reconciling'
  | 'validating'
  | 'persisting'
  | 'completed'
  | 'failed';

export type LearningSessionScopeType = 'topic' | 'concept';

export type LearningSessionStatus =
  | 'in_progress'
  | 'evaluating'
  | 'completed'
  | 'failed';

export type ConceptGapStatus = 'covered' | 'partial' | 'incorrect' | 'missing';

export type EvaluationConfidence = 'high' | 'medium' | 'low';

export type ProgressTrend = 'improved' | 'regressed' | 'steady' | 'new';

export interface PublicSourcePageRef {
  pageNumber: number;
  materialPageId: string;
  excerpt: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface PublicConceptKeyTerm {
  term: string;
  definition: string;
}

export interface PublicConceptVisualContext {
  materialVisualAssetId: string;
  occurrenceId: string;
  title: string;
  visualType: string;
  takeaway: string;
  pageNumbers: number[];
}

export interface PublicStructuredConcept {
  id: string;
  materialId: string;
  topicId: string;
  subtopicId: string | null;
  generationVersion: number;
  slug: string;
  title: string;
  explanation?: string;
  keyPoints?: string[];
  keyTerms?: PublicConceptKeyTerm[];
  order: number;
  sourcePages: PublicSourcePageRef[];
  attributionStatus?: 'grounded' | 'uncertain' | 'unattributed';
  visualContext?: PublicConceptVisualContext[];
}

export interface PublicSubtopicWithConcepts {
  id: string;
  materialId: string;
  topicId: string;
  generationVersion: number;
  slug: string;
  title: string;
  summary?: string;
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
  sourcePages?: PublicSourcePageRef[];
  subtopics: PublicSubtopicWithConcepts[];
  directConcepts: PublicStructuredConcept[];
}

export interface PublicConceptRelationship {
  id: string;
  materialId: string;
  generationVersion: number;
  sourceConceptId: string;
  targetConceptId: string;
  type: 'prerequisite' | 'related' | 'part_of';
  rationale: string;
  strength: number;
  sourcePages: PublicSourcePageRef[];
}

export interface PublicVisualInterpretation {
  id: string;
  materialId: string;
  generationVersion: number;
  materialVisualAssetId: string;
  occurrenceIds: string[];
  primaryOccurrenceId: string;
  analysisStatus: 'analyzed' | 'budget_skipped';
  classification: 'essential' | 'supporting' | 'decorative' | 'uncertain';
  resolutionTier: 'low' | 'medium' | 'high' | null;
  title: string;
  visualType: string;
  visibleDescription: string;
  inferredMeaning: string;
  undeterminedAspects: string[];
  labelsAndComponents: string[];
  componentRelationships: Array<{ from: string; to: string; relation: string }>;
  educationalTakeaway: string;
  confidence: 'high' | 'medium' | 'low';
  relatedTopicIds: string[];
  relatedConceptIds: string[];
  sourcePages: PublicSourcePageRef[];
}

export interface MaterialStructureResponse {
  materialId: string;
  structuringStatus: MaterialStructuringStatus;
  version: number;
  topics: PublicTopicHierarchy[];
  relationships?: PublicConceptRelationship[];
  visuals?: PublicVisualInterpretation[];
}

export interface PublicMaterialStructuringJob {
  jobId: string;
  materialId: string;
  generationVersion: number;
  profile: StructuringProfileName;
  regenerate: boolean;
  status: StructuringJobStatus;
  stage: StructuringJobStage;
  attemptCount: number;
  maxAttempts: number;
  startedAt: string | null;
  completedAt: string | null;
  errorCode: string | null;
  errorMessage: string | null;
  totalPages: number;
  totalChunks: number;
  completedChunks: number;
  cacheHits: number;
  cacheMisses: number;
  incompleteCoverage: boolean;
  coveredPageNumbers: number[];
  uncoveredPageNumbers: number[];
  coverageReason: string | null;
  visualReferenceCount: number;
  visualCandidatesTotal: number;
  visualsAnalyzed: number;
  visualsSkippedBudget: number;
  visualCoverageIncomplete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialStructuringStatusResponse {
  materialId: string;
  structuringStatus: MaterialStructuringStatus;
  activeStructuringVersion: number;
  structuringErrorCode: string | null;
  structuredAt: string | null;
  topicCount: number | null;
  subtopicCount: number | null;
  conceptCount: number | null;
  relationshipCount: number | null;
  hasUserEdits: boolean;
  activeJob: PublicMaterialStructuringJob | null;
  latestJob: PublicMaterialStructuringJob | null;
}

export interface StartStructuringPayload {
  profile?: 'economy';
  regenerate?: boolean;
  confirmOverwriteUserEdits?: boolean;
}

export interface StartStructuringResponse {
  accepted?: boolean;
  skipped: boolean;
  jobId?: string;
  generationVersion?: number;
  material: PublicMaterial;
  job?: PublicMaterialStructuringJob;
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
  sessionPurpose?: 'learning' | 'revision';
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

export interface PublicConceptProgress {
  id: string;
  materialId: string;
  generationVersion: number;
  conceptId: string;
  conceptSlug: string;
  conceptTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: ConceptGapStatus;
  previousStatus: ConceptGapStatus | null;
  trend: ProgressTrend;
  latestConfidence: EvaluationConfidence;
  attemptCount: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  lastAssessedAt: string;
  latestSessionId: string;
  sourcePages: number[];
  nextRevisionAt?: string | null;
  revisionIntervalMinutes?: number;
  consecutiveCoveredCount?: number;
  lastReviewedAt?: string | null;
  isDueForRevision?: boolean;
}

export interface PublicUnassessedConcept {
  conceptId: string;
  conceptSlug: string;
  conceptTitle: string;
  topicId: string;
  topicTitle: string;
  sourcePages: number[];
}

export interface PublicWeakConceptRecommendation {
  conceptId: string;
  conceptTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: Exclude<ConceptGapStatus, 'covered'>;
  attemptCount: number;
  lastAssessedAt: string;
  latestSessionId: string;
  sourcePages: number[];
  priorityReason: string;
}

export interface PublicRecentSessionScore {
  sessionId: string;
  title: string;
  scopeType: 'topic' | 'concept';
  generationVersion: number;
  overallScore: number;
  evaluatedAt: string;
}

export interface MaterialLearningProgressResponse {
  materialId: string;
  activeGenerationVersion: number;
  summary: {
    totalConcepts: number;
    assessedCount: number;
    notAssessedCount: number;
    coveredCount: number;
    partialCount: number;
    incorrectCount: number;
    missingCount: number;
    assessmentCoveragePercent: number;
    coveredPercent: number;
    improvedCount: number;
    needsAttentionCount: number;
    totalCompletedSessions: number;
    currentGenerationCompletedSessions: number;
    hasHistoricalSessions: boolean;
  };
  conceptProgress: PublicConceptProgress[];
  unassessedConcepts: PublicUnassessedConcept[];
  weakConcepts: PublicWeakConceptRecommendation[];
  recentSessions: PublicRecentSessionScore[];
}

export type PalaceEnvironmentId = 'living_room' | 'bedroom' | 'library';

export type LivingRoomObjectId =
  | 'sofa'
  | 'coffee_table'
  | 'bookshelf'
  | 'console_table'
  | 'study_desk'
  | 'study_chair'
  | 'floor_lamp'
  | 'window'
  | 'computer'
  | 'desk_lamp'
  | 'globe'
  | 'radio'
  | 'picture_frame'
  | 'clock'
  | 'vase'
  | 'books'
  | 'notebook'
  | 'storage_box'
  | 'sculpture'
  | 'plant';

export type BedroomObjectId =
  | 'bed'
  | 'bedside_table'
  | 'alarm_clock'
  | 'bedside_lamp'
  | 'wardrobe'
  | 'mirror'
  | 'bedroom_desk'
  | 'bedroom_chair'
  | 'bedroom_laptop'
  | 'laundry_basket'
  | 'bedroom_window'
  | 'wall_posters'
  | 'bedroom_plant'
  | 'bedroom_books';

export type LibraryObjectId =
  | 'library_bookshelf_left'
  | 'library_bookshelf_back'
  | 'reading_armchair'
  | 'writing_desk'
  | 'library_chair'
  | 'library_globe'
  | 'stacked_books'
  | 'library_desk_lamp'
  | 'filing_cabinet'
  | 'bookshelf_ladder'
  | 'blackboard'
  | 'vintage_clock'
  | 'library_window'
  | 'library_plant';

export type PalaceObjectId =
  | LivingRoomObjectId
  | BedroomObjectId
  | LibraryObjectId;

export interface PublicPalaceAssignment {
  id: string;
  materialId: string;
  generationVersion: number;
  topicId: string;
  roomSectionId: string;
  objectId: PalaceObjectId;
  conceptId: string;
  personalMemoryAssociation: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicPalaceRoomPreference {
  id: string;
  materialId: string;
  generationVersion: number;
  topicId: string;
  environmentId: PalaceEnvironmentId;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialPalaceAssignmentsResponse {
  materialId: string;
  activeGenerationVersion: number;
  assignments: PublicPalaceAssignment[];
  roomPreferences: PublicPalaceRoomPreference[];
}

export interface SetPalaceRoomEnvironmentPayload {
  environmentId: PalaceEnvironmentId;
  confirmClearAssignments?: boolean;
}

export interface SetPalaceRoomEnvironmentResponse {
  preference: PublicPalaceRoomPreference;
  clearedAssignmentsCount: number;
}

export type RevisionCategory = 'overdue' | 'due_today' | 'upcoming';

export interface RevisionPalaceLocation {
  materialId: string;
  topicId: string;
  roomSectionId: string;
  objectId: PalaceObjectId;
  environmentId: PalaceEnvironmentId;
}

export interface PublicRevisionItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: ConceptGapStatus;
  attemptCount: number;
  lastAssessedAt: string;
  nextRevisionAt: string;
  revisionIntervalMinutes: number;
  consecutiveCoveredCount: number;
  category: RevisionCategory;
  sourcePages: number[];
  palaceLocation: RevisionPalaceLocation | null;
}

export interface PublicUnassessedRevisionItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  sourcePages: number[];
  palaceLocation: RevisionPalaceLocation | null;
}

export interface GlobalRevisionQueueResponse {
  generatedAt: string;
  summary: {
    overdueCount: number;
    dueTodayCount: number;
    upcomingCount: number;
    notAssessedCount: number;
    totalDueNow: number;
  };
  materials: Array<{ id: string; title: string }>;
  overdue: PublicRevisionItem[];
  dueToday: PublicRevisionItem[];
  upcoming: PublicRevisionItem[];
  notAssessed: PublicUnassessedRevisionItem[];
}

export interface DashboardActivityDay {
  dateKey: string;
  label: string;
  completedSessions: number;
}

export interface DashboardRecentMaterial {
  id: string;
  title: string;
  status: PublicMaterial['status'];
  structuringStatus: MaterialStructuringStatus;
  activeStructuringVersion: number;
  conceptCount: number;
  assessmentCoveragePercent: number | null;
  coveredPercent: number | null;
  updatedAt: string;
}

export interface LearningDashboardResponse {
  generatedAt: string;
  summary: {
    dueForRevisionCount: number;
    overdueCount: number;
    dueTodayCount: number;
    coveredCount: number;
    needsAttentionCount: number;
    completedSessionsCount: number;
    structuredMaterialsCount: number;
    totalMaterialsCount: number;
    totalActiveConcepts: number;
  };
  todaysRevisions: PublicRevisionItem[];
  inProgressSession: {
    sessionId: string;
    materialId: string;
    materialTitle: string;
    title: string;
    scopeType: 'topic' | 'concept';
    updatedAt: string;
  } | null;
  recentActivity: DashboardActivityDay[];
  recentMaterials: DashboardRecentMaterial[];
  featuredPalace: {
    materialId: string;
    materialTitle: string;
    topicCount: number;
    conceptCount: number;
    assignedLandmarksCount: number;
  } | null;
}

export interface GlobalMaterialProgressItem {
  materialId: string;
  materialTitle: string;
  activeGenerationVersion: number;
  totalConcepts: number;
  assessedCount: number;
  notAssessedCount: number;
  coveredCount: number;
  partialCount: number;
  incorrectCount: number;
  missingCount: number;
  assessmentCoveragePercent: number;
  coveredPercent: number;
  dueForRevisionCount: number;
}

export interface GlobalWeakConceptItem {
  conceptId: string;
  conceptTitle: string;
  materialId: string;
  materialTitle: string;
  topicId: string;
  topicTitle: string;
  latestStatus: Exclude<ConceptGapStatus, 'covered'>;
  attemptCount: number;
  lastAssessedAt: string;
  nextRevisionAt: string;
  isDueForRevision: boolean;
  sourcePages: number[];
  palaceLocation: RevisionPalaceLocation | null;
}

export interface GlobalSessionHistoryItem {
  sessionId: string;
  materialId: string;
  materialTitle: string;
  title: string;
  scopeType: 'topic' | 'concept';
  generationVersion: number;
  isHistoricalGeneration: boolean;
  overallScore: number;
  evaluatedAt: string;
}

export interface GlobalLearningProgressResponse {
  generatedAt: string;
  summary: {
    totalConcepts: number;
    assessedCount: number;
    notAssessedCount: number;
    coveredCount: number;
    partialCount: number;
    incorrectCount: number;
    missingCount: number;
    assessmentCoveragePercent: number;
    coveredPercent: number;
    totalCompletedSessions: number;
    dueForRevisionCount: number;
  };
  materials: GlobalMaterialProgressItem[];
  weakConcepts: GlobalWeakConceptItem[];
  recentSessions: GlobalSessionHistoryItem[];
}

export interface UpsertPalaceAssignmentPayload {
  topicId: string;
  roomSectionId: string;
  objectId: PalaceObjectId;
  conceptId: string;
  personalMemoryAssociation?: string;
  confirmReassign?: boolean;
}

export interface PalaceAssignmentResponse {
  assignment: PublicPalaceAssignment;
}
