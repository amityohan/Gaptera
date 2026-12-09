import crypto from 'node:crypto';
import { Types, type HydratedDocument } from 'mongoose';
import { env } from '../../config/env.js';
import {
  resolveStructuringProfile,
  resolveUserStructuringProfile,
} from '../../config/structuringProfiles.js';
import { AiUsageRecord } from '../../models/aiUsageRecord.model.js';
import {
  Concept,
  toPublicConcept,
  type ConceptAttributionStatus,
  type IConceptKeyTerm,
  type PublicConcept,
} from '../../models/concept.model.js';
import {
  ConceptRelationship,
  toPublicConceptRelationship,
  type PublicConceptRelationship,
} from '../../models/conceptRelationship.model.js';
import {
  Material,
  toPublicMaterial,
  type IMaterial,
  type MaterialStructuringErrorCode,
  type MaterialStructuringStatus,
  type PublicMaterial,
} from '../../models/material.model.js';
import { MaterialPage } from '../../models/materialPage.model.js';
import {
  MaterialStructuringJob,
  toPublicStructuringJob,
  type IMaterialStructuringJob,
  type PublicMaterialStructuringJob,
} from '../../models/materialStructuringJob.model.js';
import { MaterialVisualAsset } from '../../models/materialVisualAsset.model.js';
import { MaterialVisualOccurrence } from '../../models/materialVisualOccurrence.model.js';
import {
  Subtopic,
  toPublicSubtopic,
  type PublicSubtopic,
} from '../../models/subtopic.model.js';
import {
  Topic,
  toPublicTopic,
  type PublicTopic,
} from '../../models/topic.model.js';
import {
  VisualInterpretation,
  toPublicVisualInterpretation,
  type PublicVisualInterpretation,
} from '../../models/visualInterpretation.model.js';
import { AppError } from '../../utils/appError.js';
import { logger } from '../../utils/logger.js';
import {
  ContentStructuringError,
  type ContentStructuringProvider,
  type PageIdByNumberMap,
  type RawStructuredMaterialDraft,
  type RawVisualInterpretationDraft,
  type StructuringProgressEvent,
  type StructuringVisualAssetInput,
  type StructuringVisualOccurrenceInput,
} from './structuring.types.js';
import {
  TEXT_CHUNK_PROMPT_VERSION,
  TEXT_CHUNK_SCHEMA_VERSION,
} from './geminiStructuringProvider.js';
import {
  VISUAL_ANALYSIS_PROMPT_VERSION,
  VISUAL_ANALYSIS_SCHEMA_VERSION,
} from './visualAnalysis.service.js';
import {
  validateKeyPoints,
  validateKeyTerms,
  validateOptionalText,
  validateOrder,
  validateRequiredText,
  validateSourcePageRefs,
  validateStructuredDraft,
} from './structuring.validator.js';
import { createDefaultStructuringProvider } from './providerFactory.js';
import { reconcileVisualInterpretations } from './visualReconciler.js';

export interface StructuringLimits {
  maxPages: number;
  maxChars: number;
  timeoutMs: number;
  leaseMs: number;
}

export interface StructureMaterialOptions {
  regenerate?: boolean;
  confirmOverwriteUserEdits?: boolean;
  profile?: unknown;
}

export interface StructureMaterialResult {
  material: PublicMaterial;
  skipped: boolean;
  summary: {
    version: number;
    topicCount: number;
    subtopicCount: number;
    conceptCount: number;
    relationshipCount: number;
  };
}

export type EnqueueStructuringResult =
  | {
      accepted: false;
      skipped: true;
      material: PublicMaterial;
      summary: StructureMaterialResult['summary'];
    }
  | {
      accepted: true;
      skipped: false;
      jobId: string;
      generationVersion: number;
      material: PublicMaterial;
      job: PublicMaterialStructuringJob;
    };

export interface MaterialStructuringStatusResponse {
  materialId: string;
  structuringStatus: MaterialStructuringStatus;
  activeStructuringVersion: number;
  structuringErrorCode: MaterialStructuringErrorCode | null;
  structuredAt: string | null;
  topicCount: number | null;
  subtopicCount: number | null;
  conceptCount: number | null;
  relationshipCount: number | null;
  hasUserEdits: boolean;
  activeJob: PublicMaterialStructuringJob | null;
  latestJob: PublicMaterialStructuringJob | null;
}

export interface PublicSubtopicWithConcepts extends PublicSubtopic {
  concepts: PublicConcept[];
}

export interface PublicTopicHierarchy extends PublicTopic {
  subtopics: PublicSubtopicWithConcepts[];
  directConcepts: PublicConcept[];
}

export interface MaterialStructureResponse {
  materialId: string;
  structuringStatus: MaterialStructuringStatus;
  version: number;
  topics: PublicTopicHierarchy[];
  relationships: PublicConceptRelationship[];
  visuals: PublicVisualInterpretation[];
}

export class StructuringConfirmationRequiredError extends AppError {
  readonly code = 'CONFIRMATION_REQUIRED' as const;
  readonly requiresConfirmation = true;
  readonly editedCount: number;
  readonly material: PublicMaterial;

  constructor(editedCount: number, material: PublicMaterial) {
    super(
      409,
      'Regenerating content will discard user-edited items. Confirm overwrite to proceed.',
    );
    this.name = 'StructuringConfirmationRequiredError';
    this.editedCount = editedCount;
    this.material = material;
  }
}

export class StructuringFailureOutcomeError extends ContentStructuringError {
  readonly material: PublicMaterial;

  constructor(
    code: MaterialStructuringErrorCode,
    statusCode: number,
    message: string,
    material: PublicMaterial,
  ) {
    super(code, statusCode, message);
    this.name = 'StructuringFailureOutcomeError';
    this.material = material;
  }
}

function getConfiguredStructuringLimits(): StructuringLimits {
  return {
    maxPages: env.maxStructuringPages,
    maxChars: env.maxStructuringChars,
    timeoutMs: env.structuringTimeoutMs,
    leaseMs: env.structuringLeaseMs,
  };
}

function assertValidObjectId(id: string, label: string): Types.ObjectId {
  if (!Types.ObjectId.isValid(id)) {
    throw new AppError(400, `Invalid ${label}`);
  }
  return new Types.ObjectId(id);
}

/**
 * Computes a deterministic compatibility fingerprint for canonical PDF structuring
 * reuse across identical PDFs owned by the same user. Any change to fingerprint
 * version, processing profile, prompt/schema versions, or configured model ID
 * invalidates reuse automatically so incompatible results are never silently reused.
 */
export function computeStructuringCompatibilityKey(params: {
  fingerprintVersion: number;
  profileName: 'economy' | 'balanced';
  modelId?: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        fingerprintVersion: params.fingerprintVersion,
        profileName: params.profileName,
        textPromptVersion: TEXT_CHUNK_PROMPT_VERSION,
        textSchemaVersion: TEXT_CHUNK_SCHEMA_VERSION,
        visualPromptVersion: VISUAL_ANALYSIS_PROMPT_VERSION,
        visualSchemaVersion: VISUAL_ANALYSIS_SCHEMA_VERSION,
        modelId: (params.modelId ?? env.geminiModelFast).trim(),
      }),
    )
    .digest('hex');
}

/**
 * Cache-first material-level reuse: when the same user uploads an identical PDF
 * (verified strictly by SHA-256 bytes, fingerprint version, and structuring
 * compatibility key) and has not explicitly requested fresh regeneration, clones
 * canonical Topics, Subtopics, Concepts, ConceptRelationships, and compatible
 * VisualInterpretations into a RawStructuredMaterialDraft so the new material
 * gets independent IDs, page mappings, visual references, progress, and palace
 * state with zero Gemini API calls.
 */
export async function tryBuildDraftFromIdenticalUserMaterial(params: {
  userId: string;
  material: HydratedDocument<IMaterial>;
  generationVersion: number;
  profileName: 'economy' | 'balanced';
  pageNumbers: Set<number>;
  totalChars: number;
  targetVisualAssets?: StructuringVisualAssetInput[];
  compatibilityKey?: string;
}): Promise<RawStructuredMaterialDraft | null> {
  const {
    userId,
    material,
    generationVersion,
    profileName,
    pageNumbers,
    totalChars,
    targetVisualAssets = [],
  } = params;
  if (!material.contentSha256) {
    return null;
  }

  const fingerprintVersion = material.contentFingerprintVersion ?? 1;
  const expectedCompatibilityKey =
    params.compatibilityKey ??
    computeStructuringCompatibilityKey({
      fingerprintVersion,
      profileName,
    });

  const donor = await Material.findOne({
    userId,
    _id: { $ne: material._id },
    contentSha256: material.contentSha256,
    contentFingerprintVersion: fingerprintVersion,
    structuringCompatibilityKey: expectedCompatibilityKey,
    structuringStatus: 'ready',
    activeStructuringVersion: { $gt: 0 },
  }).sort({ structuredAt: -1 });

  if (!donor || !donor.activeStructuringVersion) {
    return null;
  }

  const donorFilter = {
    materialId: donor._id,
    userId,
    generationVersion: donor.activeStructuringVersion,
  };

  const [
    donorTopics,
    donorSubtopics,
    donorConcepts,
    donorRelationships,
    donorVisualInterps,
  ] = await Promise.all([
    Topic.find(donorFilter).sort({ order: 1 }),
    Subtopic.find(donorFilter).sort({ order: 1 }),
    Concept.find(donorFilter).sort({ order: 1 }),
    ConceptRelationship.find(donorFilter),
    VisualInterpretation.find({
      ...donorFilter,
      analysisStatus: 'analyzed',
    }),
  ]);

  if (donorTopics.length === 0 || donorConcepts.length === 0) {
    return null;
  }

  const topicSlugById = new Map(donorTopics.map((t) => [String(t._id), t.slug]));
  const subtopicSlugById = new Map(
    donorSubtopics.map((s) => [String(s._id), s.slug]),
  );
  const conceptSlugById = new Map(
    donorConcepts.map((c) => [String(c._id), c.slug]),
  );

  // Remap analyzed visual interpretations to the target material's OWN visual assets
  // (by asset SHA-256). If donor had analyzed visuals that cannot be safely mapped
  // to the clone's local assets, fall back to the stage-cached pipeline rather than
  // silently dropping diagrams/tables or referencing donor storage.
  const visualInterpretations: RawVisualInterpretationDraft[] = [];
  if (donorVisualInterps.length > 0) {
    const donorAssetIds = [
      ...new Set(
        donorVisualInterps
          .map((vi) => (vi.materialVisualAssetId ? String(vi.materialVisualAssetId) : ''))
          .filter(Boolean),
      ),
    ];
    const donorAssets =
      donorAssetIds.length > 0
        ? await MaterialVisualAsset.find({
            _id: { $in: donorAssetIds },
            materialId: donor._id,
            userId,
          }).select('_id contentHash')
        : [];
    const donorHashByAssetId = new Map(
      donorAssets.map((a) => [String(a._id), a.contentHash]),
    );
    const targetAssetByHash = new Map(
      targetVisualAssets.map((a) => [a.contentHash, a]),
    );

    for (const vi of donorVisualInterps) {
      const donorHash = vi.materialVisualAssetId
        ? donorHashByAssetId.get(String(vi.materialVisualAssetId))
        : undefined;
      const matchedTargetAsset = donorHash
        ? targetAssetByHash.get(donorHash)
        : undefined;
      if (!matchedTargetAsset || matchedTargetAsset.occurrences.length === 0) {
        return null;
      }

      const validPages = (vi.sourcePages ?? [])
        .map((sp) => sp.pageNumber)
        .filter((p) => pageNumbers.has(p));
      const occurrenceIds = matchedTargetAsset.occurrences.map((o) => o.id);

      visualInterpretations.push({
        materialVisualAssetId: matchedTargetAsset.id,
        occurrenceIds,
        primaryOccurrenceId: occurrenceIds[0],
        title: vi.title,
        visualType: vi.visualType,
        classification: vi.classification,
        analysisStatus: 'analyzed',
        resolutionTier: vi.resolutionTier ?? 'medium',
        visibleDescription: vi.visibleDescription ?? '',
        inferredMeaning: vi.inferredMeaning ?? '',
        undeterminedAspects: [...(vi.undeterminedAspects ?? [])],
        labelsAndComponents: [...(vi.labelsAndComponents ?? [])],
        componentRelationships: (vi.componentRelationships ?? []).map((r) => ({
          from: r.from,
          to: r.to,
          relation: r.relation,
        })),
        educationalTakeaway: vi.educationalTakeaway ?? '',
        relatedTopicSlugs: (vi.relatedTopicIds ?? [])
          .map((tid) => topicSlugById.get(String(tid)))
          .filter((s): s is string => Boolean(s)),
        relatedConceptSlugs: (vi.relatedConceptIds ?? [])
          .map((cid) => conceptSlugById.get(String(cid)))
          .filter((s): s is string => Boolean(s)),
        confidence: vi.confidence ?? 'medium',
        sourcePages: validPages.map((pageNumber) => ({ pageNumber })),
      });
    }
  }

  const filterRefs = (
    refs?: Array<{ pageNumber: number; excerpt?: string; confidence?: 'high' | 'medium' | 'low' }>,
  ) =>
    (refs ?? [])
      .filter((r) => pageNumbers.has(r.pageNumber))
      .map((r) => ({
        pageNumber: r.pageNumber,
        excerpt: r.excerpt,
        confidence: r.confidence,
      }));

  const topics = donorTopics.map((t) => ({
    slug: t.slug,
    title: t.title,
    summary: t.summary,
    order: t.order,
    sourcePages: filterRefs(t.sourcePages),
  }));

  const subtopics = donorSubtopics
    .map((s) => {
      const topicSlug = topicSlugById.get(String(s.topicId));
      if (!topicSlug) return null;
      return {
        topicSlug,
        slug: s.slug,
        title: s.title,
        summary: s.summary,
        order: s.order,
        sourcePages: filterRefs(s.sourcePages),
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null);

  const concepts = donorConcepts
    .map((c) => {
      const topicSlug = topicSlugById.get(String(c.topicId));
      if (!topicSlug) return null;
      const subtopicSlug = c.subtopicId
        ? (subtopicSlugById.get(String(c.subtopicId)) ?? null)
        : null;
      return {
        topicSlug,
        subtopicSlug,
        slug: c.slug,
        title: c.title,
        explanation: c.explanation,
        keyPoints: [...(c.keyPoints ?? [])],
        keyTerms: (c.keyTerms ?? []).map((kt) => ({
          term: kt.term,
          definition: kt.definition,
        })),
        order: c.order,
        sourcePages: filterRefs(c.sourcePages),
        attributionStatus: c.attributionStatus,
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  if (concepts.length === 0) {
    return null;
  }

  const relationships = donorRelationships
    .map((r) => {
      const sourceConceptSlug = conceptSlugById.get(String(r.sourceConceptId));
      const targetConceptSlug = conceptSlugById.get(String(r.targetConceptId));
      if (!sourceConceptSlug || !targetConceptSlug) return null;
      return {
        sourceConceptSlug,
        targetConceptSlug,
        type: r.type,
        rationale: r.rationale,
        strength: r.strength,
        sourcePages: filterRefs(r.sourcePages),
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);

  if (Types.ObjectId.isValid(userId)) {
    const estimatedTokensAvoided = Math.max(250, Math.ceil(totalChars / 3.6));
    await AiUsageRecord.create({
      userId: new Types.ObjectId(userId),
      materialId: material._id,
      generationVersion,
      stage: 'material_fingerprint_reuse',
      chunkId: null,
      provider: 'gemini',
      modelId: 'fingerprint-reuse',
      profile: profileName,
      pricingVersion: 'cache-hit',
      cacheStatus: 'hit',
      incompleteCoverage: false,
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      cachedTokens: 0,
      estimatedTokensAvoided,
      retryCount: 0,
      modalityTokenBreakdown: [],
      estimatedCostUsd: 0,
      actualBilledCostUsd: 0,
      reservedCostUsd: 0,
      uncertainCostUsd: 0,
      outcome: 'cache_hit',
      errorCode: null,
      durationMs: 0,
    }).catch(() => {});
  }

  return {
    topics,
    subtopics,
    concepts,
    relationships,
    ...(visualInterpretations.length > 0 ? { visualInterpretations } : {}),
    pipelineMeta: {
      totalPages: pageNumbers.size,
      totalChunks: 0,
      completedChunks: 0,
      cacheHits: 1 + visualInterpretations.length,
      cacheMisses: 0,
      coveredPageNumbers: [...pageNumbers].sort((a, b) => a - b),
      uncoveredPageNumbers: [],
      incompleteCoverage: false,
      coverageReason: null,
      visualReferences: [],
      visualCandidatesTotal: visualInterpretations.length,
      visualsAnalyzed: visualInterpretations.length,
    },
  };
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
): Promise<T> {
  if (timeoutMs <= 0) {
    throw new ContentStructuringError(
      'STRUCTURING_TIMEOUT',
      504,
      'Content structuring timed out',
    );
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(
            new ContentStructuringError(
              'STRUCTURING_TIMEOUT',
              504,
              'Content structuring timed out',
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

async function countUserEditedEntities(
  materialId: Types.ObjectId,
  userId: string,
  version: number,
): Promise<number> {
  if (version <= 0) {
    return 0;
  }
  const filter = { materialId, userId, generationVersion: version, isUserEdited: true };
  const [topics, subtopics, concepts, relationships] = await Promise.all([
    Topic.countDocuments(filter),
    Subtopic.countDocuments(filter),
    Concept.countDocuments(filter),
    ConceptRelationship.countDocuments(filter),
  ]);
  return topics + subtopics + concepts + relationships;
}

export async function deleteGenerationDocuments(
  materialId: Types.ObjectId,
  userId: string,
  versionFilter: number | { $lt: number },
): Promise<void> {
  const filter = { materialId, userId, generationVersion: versionFilter };
  await VisualInterpretation.deleteMany(filter);
  await ConceptRelationship.deleteMany(filter);
  await Concept.deleteMany(filter);
  await Subtopic.deleteMany(filter);
  await Topic.deleteMany(filter);
}

async function loadMaterialVisualInputs(
  materialId: Types.ObjectId,
  userId: string,
): Promise<StructuringVisualAssetInput[]> {
  const assets = await MaterialVisualAsset.find({
    materialId,
    userId,
    extractionStatus: 'ready',
  });
  if (!assets || assets.length === 0) {
    return [];
  }

  const occurrences = await MaterialVisualOccurrence.find({
    materialId,
    userId,
  }).sort({ pageNumber: 1 });

  const occurrencesByAssetId = new Map<
    string,
    StructuringVisualOccurrenceInput[]
  >();
  for (const occ of occurrences) {
    const assetKey = String(occ.materialVisualAssetId);
    const list = occurrencesByAssetId.get(assetKey) ?? [];
    list.push({
      id: String(occ._id),
      materialVisualAssetId: assetKey,
      pageNumber: occ.pageNumber,
      materialPageId: occ.materialPageId ? String(occ.materialPageId) : null,
      assetType: occ.assetType,
      bbox: occ.bbox
        ? {
            x: occ.bbox.x,
            y: occ.bbox.y,
            width: occ.bbox.width,
            height: occ.bbox.height,
          }
        : null,
      extractionMethod: occ.extractionMethod,
      nearbyCaption: occ.nearbyCaption ?? null,
    });
    occurrencesByAssetId.set(assetKey, list);
  }

  return assets
    .map((asset) => {
      const id = String(asset._id);
      return {
        id,
        contentHash: asset.contentHash,
        storageKey: asset.storageKey,
        mimeType: asset.mimeType,
        width: asset.width,
        height: asset.height,
        sizeBytes: asset.sizeBytes,
        occurrences: occurrencesByAssetId.get(id) ?? [],
      };
    })
    .filter((asset) => asset.occurrences.length > 0);
}

/**
 * Safely deletes partial documents belonging exclusively to an abandoned
 * non-active generation version. Never deletes the active generation.
 * Idempotent and safe to retry after partial failure.
 */
export async function cleanupAbandonedGeneration(
  materialId: Types.ObjectId,
  userId: string,
  abandonedVersion: number,
): Promise<boolean> {
  if (abandonedVersion <= 0) {
    return false;
  }
  const material = await Material.findOne({ _id: materialId, userId }).select(
    'activeStructuringVersion',
  );
  if (material && material.activeStructuringVersion === abandonedVersion) {
    return false;
  }
  await deleteGenerationDocuments(materialId, userId, abandonedVersion);
  return true;
}

export class ContentStructuringService {
  private onJobEnqueuedListener: ((jobId: string) => void) | null = null;

  constructor(
    private readonly provider: ContentStructuringProvider = createDefaultStructuringProvider(),
    private readonly limitsProvider: () => StructuringLimits = getConfiguredStructuringLimits,
  ) {}

  setOnJobEnqueued(listener: ((jobId: string) => void) | null): void {
    this.onJobEnqueuedListener = listener;
  }

  private async renewLeaseOrThrow(
    materialId: Types.ObjectId,
    userId: string,
    jobId: string,
    leaseMs: number,
    claimToken?: string,
  ): Promise<void> {
    const nextLease = new Date(Date.now() + leaseMs);

    if (claimToken) {
      const activeJob = await MaterialStructuringJob.findOneAndUpdate(
        { jobId, status: 'running', claimToken },
        { $set: { leaseExpiresAt: nextLease } },
        { new: true },
      );
      if (!activeJob) {
        throw new AppError(409, 'Structuring job claim is no longer active');
      }
    }

    const updated = await Material.findOneAndUpdate(
      {
        _id: materialId,
        userId,
        structuringStatus: 'structuring',
        structuringJobId: jobId,
        ...(claimToken ? { structuringClaimToken: claimToken } : {}),
      },
      {
        $set: {
          structuringLeaseExpiresAt: nextLease,
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new AppError(409, 'Structuring job is no longer active');
    }
  }

  /**
   * Validates preconditions, atomically claims the Material structuring lock,
   * persists a durable `MaterialStructuringJob` (`status: 'queued'`), notifies
   * the background worker, and returns immediately for HTTP `202 Accepted`.
   */
  async enqueueStructuring(
    userId: string,
    materialId: string,
    options: StructureMaterialOptions = {},
  ): Promise<EnqueueStructuringResult> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const regenerate = options.regenerate === true;
    const confirmOverwrite = options.confirmOverwriteUserEdits === true;

    const existing = await Material.findOne({ _id: materialObjectId, userId });
    if (!existing) {
      throw new AppError(404, 'Material not found');
    }

    const profileConfig = resolveUserStructuringProfile(options.profile);

    if (existing.status !== 'ready') {
      throw new ContentStructuringError(
        'EXTRACTION_REQUIRED',
        422,
        'PDF text extraction must complete before structuring content',
      );
    }

    if (
      existing.hasExtractableText === false ||
      (existing.pagesWithText ?? 0) === 0
    ) {
      throw new ContentStructuringError(
        'NO_EXTRACTABLE_TEXT',
        422,
        'This PDF contains no extractable text to structure',
      );
    }

    const currentStatus = existing.structuringStatus ?? 'idle';
    if (currentStatus === 'ready' && !regenerate) {
      return {
        accepted: false,
        skipped: true,
        material: toPublicMaterial(existing),
        summary: {
          version: existing.activeStructuringVersion ?? 0,
          topicCount: existing.topicCount ?? 0,
          subtopicCount: existing.subtopicCount ?? 0,
          conceptCount: existing.conceptCount ?? 0,
          relationshipCount: existing.relationshipCount ?? 0,
        },
      };
    }

    if (!this.provider.isConfigured) {
      throw new ContentStructuringError(
        'PROVIDER_NOT_CONFIGURED',
        503,
        'Content structuring provider is not configured',
      );
    }

    if ((existing.activeStructuringVersion ?? 0) > 0) {
      const editedCount = await countUserEditedEntities(
        existing._id,
        userId,
        existing.activeStructuringVersion,
      );
      if (editedCount > 0 && !confirmOverwrite) {
        throw new StructuringConfirmationRequiredError(
          editedCount,
          toPublicMaterial(existing),
        );
      }
    }

    const limits = this.limitsProvider();
    const pages = await MaterialPage.find({
      materialId: existing._id,
      userId,
    }).sort({ pageNumber: 1 });

    if (pages.length === 0) {
      throw new ContentStructuringError(
        'NO_EXTRACTABLE_TEXT',
        422,
        'No extracted pages are available for structuring',
      );
    }

    if (pages.length > limits.maxPages) {
      throw new ContentStructuringError(
        'CONTENT_TOO_LARGE',
        422,
        `Material exceeds maximum supported pages for structuring (${limits.maxPages})`,
      );
    }

    const totalChars = pages.reduce((sum, p) => sum + p.characterCount, 0);
    if (totalChars > limits.maxChars) {
      throw new ContentStructuringError(
        'CONTENT_TOO_LARGE',
        422,
        'Material extracted text exceeds maximum size for structuring',
      );
    }

    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + limits.leaseMs);
    const jobId = crypto.randomUUID();
    const allowedStatuses: MaterialStructuringStatus[] = regenerate
      ? ['idle', 'ready', 'failed']
      : ['idle', 'failed'];

    const claimed = await Material.findOneAndUpdate(
      {
        _id: existing._id,
        userId,
        status: 'ready',
        $or: [
          { structuringStatus: { $exists: false } },
          { structuringStatus: { $in: allowedStatuses } },
          {
            structuringStatus: 'structuring',
            $or: [
              { structuringLeaseExpiresAt: null },
              { structuringLeaseExpiresAt: { $lte: now } },
            ],
          },
        ],
      },
      {
        $set: {
          structuringStatus: 'structuring',
          structuringErrorCode: null,
          structuringStartedAt: now,
          structuringLeaseExpiresAt: leaseExpiresAt,
          structuringJobId: jobId,
          structuringClaimToken: null,
        },
        $inc: { nextStructuringVersion: 1 },
      },
      { new: true },
    );

    if (!claimed) {
      const latest = await Material.findOne({ _id: existing._id, userId });
      if (!latest) {
        throw new AppError(404, 'Material not found');
      }
      if ((latest.structuringStatus ?? 'idle') === 'ready' && !regenerate) {
        return {
          accepted: false,
          skipped: true,
          material: toPublicMaterial(latest),
          summary: {
            version: latest.activeStructuringVersion ?? 0,
            topicCount: latest.topicCount ?? 0,
            subtopicCount: latest.subtopicCount ?? 0,
            conceptCount: latest.conceptCount ?? 0,
            relationshipCount: latest.relationshipCount ?? 0,
          },
        };
      }
      throw new AppError(
        409,
        'Material content structuring is already in progress',
      );
    }

    const reservedVersion = claimed.nextStructuringVersion;

    try {
      const jobDoc = await MaterialStructuringJob.create({
        jobId,
        claimToken: null,
        materialId: claimed._id,
        userId: claimed.userId,
        generationVersion: reservedVersion,
        profile: profileConfig.name,
        regenerate,
        status: 'queued',
        stage: 'queued',
        attemptCount: 0,
        maxAttempts: env.structuringMaxJobAttempts,
        leaseExpiresAt,
        totalPages: pages.length,
      });

      this.onJobEnqueuedListener?.(jobId);

      return {
        accepted: true,
        skipped: false,
        jobId,
        generationVersion: reservedVersion,
        material: toPublicMaterial(claimed),
        job: toPublicStructuringJob(jobDoc),
      };
    } catch (error) {
      // Release the Material lock if durable job creation fails
      await Material.updateOne(
        { _id: claimed._id, userId, structuringJobId: jobId },
        {
          $set: {
            structuringStatus:
              (claimed.activeStructuringVersion ?? 0) > 0 ? 'ready' : 'failed',
            structuringErrorCode: 'STRUCTURING_FAILED',
            structuringJobId: null,
            structuringStartedAt: null,
            structuringLeaseExpiresAt: null,
          },
        },
      ).catch(() => {});
      throw error;
    }
  }

  /**
   * Executes a claimed `MaterialStructuringJob` asynchronously outside the HTTP
   * lifecycle. Every progress update, lease renewal, activation, completion,
   * failure, and cleanup operation is fenced by both `jobId` and the unique
   * per-claim `claimToken` so a stale worker attempt can never overwrite or
   * corrupt a reclaimed attempt.
   */
  async executeStructuringJob(
    job: IMaterialStructuringJob,
    claimToken?: string,
    signal?: AbortSignal,
  ): Promise<void> {
    const limits = this.limitsProvider();
    const userId = String(job.userId);
    const materialObjectId = job.materialId;
    const jobId = job.jobId;
    const activeClaimToken = claimToken ?? job.claimToken ?? '';
    const reservedVersion = job.generationVersion;

    if (!activeClaimToken || signal?.aborted) {
      return;
    }

    // Verify this claim token still owns the job before binding Material lock ownership
    const currentJob = await MaterialStructuringJob.findOne({
      jobId,
      status: 'running',
      claimToken: activeClaimToken,
    });
    if (!currentJob) {
      return;
    }

    // Atomically bind Material lock to this specific claimToken (and refresh lease)
    const nextLease = new Date(Date.now() + limits.leaseMs);
    const claimed = await Material.findOneAndUpdate(
      {
        _id: materialObjectId,
        userId,
        structuringStatus: 'structuring',
        structuringJobId: jobId,
      },
      {
        $set: {
          structuringClaimToken: activeClaimToken,
          structuringLeaseExpiresAt: nextLease,
        },
      },
      { new: true },
    );

    if (!claimed) {
      // Check whether this exact generation was already persisted and activated
      // before a prior worker crashed prior to marking the job completed.
      const existingMaterial = await Material.findOne({
        _id: materialObjectId,
        userId,
      });

      if (
        existingMaterial &&
        existingMaterial.structuringStatus === 'ready' &&
        existingMaterial.activeStructuringVersion === reservedVersion
      ) {
        await MaterialStructuringJob.updateOne(
          { jobId, status: 'running', claimToken: activeClaimToken },
          {
            $set: {
              status: 'completed',
              stage: 'completed',
              completedAt: new Date(),
              leaseExpiresAt: null,
              claimToken: null,
              errorCode: null,
              errorMessage: null,
            },
          },
        ).catch(() => {});
        return;
      }

      // Material was superseded by a different jobId; mark this specific claim failed
      await MaterialStructuringJob.updateOne(
        { jobId, status: 'running', claimToken: activeClaimToken },
        {
          $set: {
            status: 'failed',
            stage: 'failed',
            completedAt: new Date(),
            leaseExpiresAt: null,
            claimToken: null,
            errorCode: 'STRUCTURING_FAILED',
            errorMessage: 'Structuring job was superseded before execution',
          },
        },
      ).catch(() => {});
      return;
    }

    // Re-check claimToken after Material bind in case a reclaim raced between the two writes
    const stillActiveJob = await MaterialStructuringJob.findOne({
      jobId,
      status: 'running',
      claimToken: activeClaimToken,
    });
    if (!stillActiveJob) {
      return;
    }

    // On a reclaimed attempt (> 1), clean up any partial non-active docs left by the prior attempt
    if (job.attemptCount > 1 && claimed.activeStructuringVersion !== reservedVersion) {
      await cleanupAbandonedGeneration(
        claimed._id,
        userId,
        reservedVersion,
      ).catch(() => {});
    }

    const pages = await MaterialPage.find({
      materialId: claimed._id,
      userId,
    }).sort({ pageNumber: 1 });

    if (pages.length === 0) {
      await this.failClaimedJob(
        claimed._id,
        userId,
        jobId,
        activeClaimToken,
        reservedVersion,
        new ContentStructuringError(
          'NO_EXTRACTABLE_TEXT',
          422,
          'No extracted pages are available for structuring',
        ),
        signal,
      );
      return;
    }

    const pageIdByNumber: PageIdByNumberMap = new Map();
    for (const page of pages) {
      pageIdByNumber.set(page.pageNumber, page._id);
    }

    const profileConfig = resolveStructuringProfile(job.profile);

    const handleProgress = async (
      event: StructuringProgressEvent,
    ): Promise<void> => {
      if (signal?.aborted) {
        throw new ContentStructuringError(
          'STRUCTURING_FAILED',
          503,
          'Structuring cancelled during shutdown',
        );
      }

      const updateSet: Record<string, unknown> = {
        stage: event.stage,
        leaseExpiresAt: new Date(Date.now() + limits.leaseMs),
      };
      if (event.totalPages !== undefined) updateSet.totalPages = event.totalPages;
      if (event.totalChunks !== undefined) updateSet.totalChunks = event.totalChunks;
      if (event.completedChunks !== undefined)
        updateSet.completedChunks = event.completedChunks;
      if (event.cacheHits !== undefined) updateSet.cacheHits = event.cacheHits;
      if (event.cacheMisses !== undefined) updateSet.cacheMisses = event.cacheMisses;
      if (event.coveredPageNumbers !== undefined)
        updateSet.coveredPageNumbers = event.coveredPageNumbers;
      if (event.uncoveredPageNumbers !== undefined)
        updateSet.uncoveredPageNumbers = event.uncoveredPageNumbers;
      if (event.incompleteCoverage !== undefined)
        updateSet.incompleteCoverage = event.incompleteCoverage;
      if (event.coverageReason !== undefined)
        updateSet.coverageReason = event.coverageReason;
      if (event.visualCandidatesTotal !== undefined)
        updateSet.visualCandidatesTotal = event.visualCandidatesTotal;
      if (event.visualsAnalyzed !== undefined)
        updateSet.visualsAnalyzed = event.visualsAnalyzed;
      if (event.visualsSkippedBudget !== undefined)
        updateSet.visualsSkippedBudget = event.visualsSkippedBudget;
      if (event.visualCoverageIncomplete !== undefined)
        updateSet.visualCoverageIncomplete = event.visualCoverageIncomplete;

      const updatedJob = await MaterialStructuringJob.findOneAndUpdate(
        { jobId, status: 'running', claimToken: activeClaimToken },
        { $set: updateSet },
        { new: true },
      );
      if (!updatedJob) {
        throw new AppError(409, 'Structuring job claim is no longer active');
      }

      await this.renewLeaseOrThrow(
        claimed._id,
        userId,
        jobId,
        limits.leaseMs,
        activeClaimToken,
      );
    };

    try {
      const visualAssets = await loadMaterialVisualInputs(claimed._id, userId);
      const isFreshRegeneration = Boolean(job.regenerate);
      const validPageNumbers = new Set(pages.map((p) => p.pageNumber));
      const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0);

      const reusedDraft = !isFreshRegeneration
        ? await tryBuildDraftFromIdenticalUserMaterial({
            userId,
            material: claimed,
            generationVersion: reservedVersion,
            profileName: profileConfig.name,
            pageNumbers: validPageNumbers,
            totalChars,
            targetVisualAssets: visualAssets,
          })
        : null;

      const rawDraft =
        reusedDraft ??
        (await withTimeout(
          this.provider.structurePages({
            materialId: String(claimed._id),
            originalFileName: claimed.originalFileName,
            pageCount: claimed.pageCount ?? pages.length,
            pages: pages.map((page) => ({
              pageNumber: page.pageNumber,
              materialPageId: String(page._id),
              text: page.text,
            })),
            visualAssets,
            userId,
            generationVersion: reservedVersion,
            profile: profileConfig,
            bypassCache: isFreshRegeneration,
            signal,
            onProgress: handleProgress,
          }),
          limits.timeoutMs,
        ));

      if (signal?.aborted) {
        throw new ContentStructuringError(
          'STRUCTURING_FAILED',
          503,
          'Structuring cancelled during shutdown',
        );
      }

      await handleProgress({ stage: 'validating' });
      const validated = validateStructuredDraft(rawDraft, pageIdByNumber);

      if (
        rawDraft.visualInterpretations &&
        rawDraft.visualInterpretations.length > 0
      ) {
        await handleProgress({ stage: 'reconciling' });
        const reconciled = reconcileVisualInterpretations({
          topics: validated.topics,
          concepts: validated.concepts,
          rawVisualInterpretations: rawDraft.visualInterpretations,
          visualReferences:
            rawDraft.pipelineMeta?.visualReferences ?? [],
          storedVisualAssets: visualAssets,
          pageIdByNumber,
        });
        validated.concepts = reconciled.concepts;
        validated.visualInterpretations = reconciled.visualInterpretations;
      }

      await handleProgress({ stage: 'persisting' });
      if (signal?.aborted) {
        throw new ContentStructuringError(
          'STRUCTURING_FAILED',
          503,
          'Structuring cancelled during shutdown',
        );
      }

      // Persist & atomically activate generation FIRST (fenced by jobId + claimToken)
      const counts = await this.persistAndActivateGeneration({
        claimed,
        userId,
        jobId,
        claimToken: activeClaimToken,
        reservedVersion,
        validated,
        profileName: profileConfig.name,
        deferSupersededCleanup: true,
      });

      // Mark MaterialStructuringJob completed ONLY AFTER activation succeeds, fenced by claimToken
      const meta = rawDraft.pipelineMeta;
      await MaterialStructuringJob.updateOne(
        { jobId, status: 'running', claimToken: activeClaimToken },
        {
          $set: {
            status: 'completed',
            stage: 'completed',
            completedAt: new Date(),
            leaseExpiresAt: null,
            claimToken: null,
            errorCode: null,
            errorMessage: null,
            ...(meta
              ? {
                  totalPages: meta.totalPages,
                  totalChunks: meta.totalChunks,
                  completedChunks: meta.completedChunks,
                  cacheHits: meta.cacheHits,
                  cacheMisses: meta.cacheMisses,
                  incompleteCoverage: meta.incompleteCoverage,
                  coveredPageNumbers: meta.coveredPageNumbers,
                  uncoveredPageNumbers: meta.uncoveredPageNumbers,
                  coverageReason: meta.coverageReason,
                  visualReferences: meta.visualReferences,
                  visualCandidatesTotal: meta.visualCandidatesTotal ?? 0,
                  visualsAnalyzed: meta.visualsAnalyzed ?? 0,
                  visualsSkippedBudget: meta.visualsSkippedBudget ?? 0,
                  visualCoverageIncomplete: Boolean(meta.visualCoverageIncomplete),
                }
              : {}),
          },
        },
      );

      // Clean up superseded older generations after job completion is durable
      try {
        await deleteGenerationDocuments(claimed._id, userId, {
          $lt: reservedVersion,
        });
      } catch (cleanupError) {
        logger.error(
          `Failed to clean up superseded structuring generations (< ${reservedVersion}) for material ${claimed._id}`,
          cleanupError,
        );
      }

      logger.info(
        `Async structuring job ${jobId} completed for material ${claimed._id} v${reservedVersion} (${counts.topicCount} topics, ${counts.conceptCount} concepts)`,
      );
    } catch (error) {
      await this.failClaimedJob(
        claimed._id,
        userId,
        jobId,
        activeClaimToken,
        reservedVersion,
        error,
        signal,
      );
    }
  }

  private async failClaimedJob(
    materialId: Types.ObjectId,
    userId: string,
    jobId: string,
    claimToken: string,
    reservedVersion: number,
    error: unknown,
    signal?: AbortSignal,
  ): Promise<void> {
    // Graceful shutdown cancellation: do not mark permanently failed or delete/release;
    // leave the durable job reclaimable after lease expiry.
    if (signal?.aborted) {
      logger.info(
        `Async structuring job ${jobId} interrupted by shutdown; leaving durable job reclaimable after lease expiry`,
      );
      return;
    }

    const failureCode: MaterialStructuringErrorCode =
      error instanceof ContentStructuringError
        ? error.code
        : 'STRUCTURING_FAILED';
    const failureMessage =
      error instanceof ContentStructuringError || error instanceof AppError
        ? error.message
        : 'Failed to structure PDF learning content';

    // Fence failure atomically by (jobId, claimToken) BEFORE deleting any generation documents.
    // If this claimToken is stale (reclaimed by another worker or already completed), bail out immediately!
    const failedJob = await MaterialStructuringJob.findOneAndUpdate(
      { jobId, status: 'running', claimToken },
      {
        $set: {
          status: 'failed',
          stage: 'failed',
          completedAt: new Date(),
          leaseExpiresAt: null,
          claimToken: null,
          errorCode: failureCode,
          errorMessage: failureMessage.slice(0, 1000),
        },
      },
      { new: true },
    ).catch(() => null);

    if (!failedJob) {
      logger.info(
        `Ignoring stale worker failure for job ${jobId} (claimToken no longer active)`,
      );
      return;
    }

    logger.error(
      `Async content structuring failed (${materialId}, job ${jobId}, v${reservedVersion}, ${failureCode})`,
      error,
    );

    await cleanupAbandonedGeneration(materialId, userId, reservedVersion).catch(
      (cleanupError) => {
        logger.error(
          `Failed to roll back structuring generation v${reservedVersion} for material ${materialId}`,
          cleanupError,
        );
      },
    );

    const isSuperseded = error instanceof AppError && error.statusCode === 409;
    if (isSuperseded) {
      return;
    }

    // Preserve any prior activeStructuringVersion; release lock ONLY if jobId + claimToken still match!
    await Material.findOneAndUpdate(
      {
        _id: materialId,
        userId,
        structuringJobId: jobId,
        structuringClaimToken: claimToken,
      },
      {
        $set: {
          structuringStatus: 'failed',
          structuringErrorCode: failureCode,
          structuringJobId: null,
          structuringClaimToken: null,
          structuringStartedAt: null,
          structuringLeaseExpiresAt: null,
        },
      },
      { new: true },
    ).catch(() => {});
  }

  private async persistAndActivateGeneration(params: {
    claimed: HydratedDocument<IMaterial>;
    userId: string;
    jobId: string;
    claimToken?: string;
    reservedVersion: number;
    validated: ReturnType<typeof validateStructuredDraft>;
    profileName?: 'economy' | 'balanced';
    deferSupersededCleanup?: boolean;
  }): Promise<{
    activated: HydratedDocument<IMaterial>;
    topicCount: number;
    subtopicCount: number;
    conceptCount: number;
    relationshipCount: number;
  }> {
    const {
      claimed,
      userId,
      jobId,
      claimToken,
      reservedVersion,
      validated,
      profileName = 'economy',
      deferSupersededCleanup = false,
    } = params;

    // Persist Topic -> Subtopic -> Concept -> ConceptRelationship scoped to reservedVersion
    const insertedTopics = await Topic.insertMany(
      validated.topics.map((topic) => ({
        materialId: claimed._id,
        userId: claimed.userId,
        generationVersion: reservedVersion,
        slug: topic.slug,
        title: topic.title,
        summary: topic.summary,
        order: topic.order,
        sourcePages: topic.sourcePages,
        pageRange: topic.pageRange,
        isUserEdited: false,
      })),
      { ordered: true },
    );

    const topicIdBySlug = new Map<string, Types.ObjectId>();
    for (const doc of insertedTopics) {
      topicIdBySlug.set(doc.slug, doc._id);
    }

    const subtopicIdByScopedKey = new Map<string, Types.ObjectId>();
    let insertedSubtopicsCount = 0;

    if (validated.subtopics.length > 0) {
      const subtopicPayloads = validated.subtopics.map((subtopic) => {
        const parentTopicId = topicIdBySlug.get(subtopic.topicSlug);
        if (!parentTopicId) {
          throw new ContentStructuringError(
            'INVALID_STRUCTURED_OUTPUT',
            422,
            `Subtopic "${subtopic.slug}" parent topic could not be resolved`,
          );
        }
        return {
          materialId: claimed._id,
          topicId: parentTopicId,
          userId: claimed.userId,
          generationVersion: reservedVersion,
          slug: subtopic.slug,
          title: subtopic.title,
          summary: subtopic.summary,
          order: subtopic.order,
          sourcePages: subtopic.sourcePages,
          pageRange: subtopic.pageRange,
          isUserEdited: false,
        };
      });

      const insertedSubtopics = await Subtopic.insertMany(subtopicPayloads, {
        ordered: true,
      });
      insertedSubtopicsCount = insertedSubtopics.length;

      for (let i = 0; i < validated.subtopics.length; i++) {
        const key = `${validated.subtopics[i].topicSlug}::${validated.subtopics[i].slug}`;
        subtopicIdByScopedKey.set(key, insertedSubtopics[i]._id);
      }
    }

    const insertedConcepts = await Concept.insertMany(
      validated.concepts.map((concept) => {
        const parentTopicId = topicIdBySlug.get(concept.topicSlug);
        if (!parentTopicId) {
          throw new ContentStructuringError(
            'INVALID_STRUCTURED_OUTPUT',
            422,
            `Concept "${concept.slug}" parent topic could not be resolved`,
          );
        }
        let subtopicId: Types.ObjectId | null = null;
        if (concept.subtopicSlug) {
          subtopicId =
            subtopicIdByScopedKey.get(
              `${concept.topicSlug}::${concept.subtopicSlug}`,
            ) ?? null;
          if (!subtopicId) {
            throw new ContentStructuringError(
              'INVALID_STRUCTURED_OUTPUT',
              422,
              `Concept "${concept.slug}" parent subtopic could not be resolved`,
            );
          }
        }

        return {
          materialId: claimed._id,
          topicId: parentTopicId,
          subtopicId,
          userId: claimed.userId,
          generationVersion: reservedVersion,
          slug: concept.slug,
          title: concept.title,
          explanation: concept.explanation,
          keyPoints: concept.keyPoints,
          keyTerms: concept.keyTerms,
          order: concept.order,
          sourcePages: concept.sourcePages,
          pageRange: concept.pageRange,
          attributionStatus: concept.attributionStatus,
          visualContext: concept.visualContext ?? [],
          isUserEdited: false,
        };
      }),
      { ordered: true },
    );

    const conceptIdBySlug = new Map<string, Types.ObjectId>();
    for (const doc of insertedConcepts) {
      conceptIdBySlug.set(doc.slug, doc._id);
    }

    let insertedRelationshipsCount = 0;
    if (validated.relationships.length > 0) {
      const relationshipPayloads = validated.relationships.map((rel) => {
        const rawSource = conceptIdBySlug.get(rel.sourceConceptSlug);
        const rawTarget = conceptIdBySlug.get(rel.targetConceptSlug);
        if (!rawSource || !rawTarget) {
          throw new ContentStructuringError(
            'INVALID_STRUCTURED_OUTPUT',
            422,
            'Relationship concept reference could not be resolved',
          );
        }

        // Canonicalize symmetric `related` edge direction at persistence boundary.
        const [sourceConceptId, targetConceptId] =
          rel.type === 'related' && String(rawSource) > String(rawTarget)
            ? [rawTarget, rawSource]
            : [rawSource, rawTarget];

        return {
          materialId: claimed._id,
          userId: claimed.userId,
          generationVersion: reservedVersion,
          sourceConceptId,
          targetConceptId,
          type: rel.type,
          rationale: rel.rationale,
          strength: rel.strength,
          sourcePages: rel.sourcePages,
          isUserEdited: false,
        };
      });

      const insertedRelationships = await ConceptRelationship.insertMany(
        relationshipPayloads,
        { ordered: true },
      );
      insertedRelationshipsCount = insertedRelationships.length;
    }

    const visualDrafts = validated.visualInterpretations ?? [];
    if (visualDrafts.length > 0) {
      const visualPayloads = visualDrafts.map((vis) => ({
        materialId: claimed._id,
        userId: claimed.userId,
        generationVersion: reservedVersion,
        materialVisualAssetId: vis.materialVisualAssetId,
        occurrenceIds: vis.occurrenceIds,
        primaryOccurrenceId: vis.primaryOccurrenceId,
        analysisStatus: vis.analysisStatus,
        classification: vis.classification,
        resolutionTier: vis.resolutionTier,
        title: vis.title,
        visualType: vis.visualType,
        visibleDescription: vis.visibleDescription,
        inferredMeaning: vis.inferredMeaning,
        undeterminedAspects: vis.undeterminedAspects,
        labelsAndComponents: vis.labelsAndComponents,
        componentRelationships: vis.componentRelationships,
        educationalTakeaway: vis.educationalTakeaway,
        confidence: vis.confidence,
        relatedTopicIds: vis.relatedTopicSlugs
          .map((slug) => topicIdBySlug.get(slug))
          .filter((id): id is Types.ObjectId => Boolean(id)),
        relatedConceptIds: vis.relatedConceptSlugs
          .map((slug) => conceptIdBySlug.get(slug))
          .filter((id): id is Types.ObjectId => Boolean(id)),
        sourcePages: vis.sourcePages,
      }));
      await VisualInterpretation.insertMany(visualPayloads, { ordered: true });
    }

    if (
      insertedTopics.length !== validated.topics.length ||
      insertedSubtopicsCount !== validated.subtopics.length ||
      insertedConcepts.length !== validated.concepts.length ||
      insertedRelationshipsCount !== validated.relationships.length
    ) {
      throw new ContentStructuringError(
        'STRUCTURING_FAILED',
        500,
        'Persisted structured-content count verification failed',
      );
    }

    // Atomically activate only if our jobId (and claimToken, when async) still owns the lock.
    const activated = await Material.findOneAndUpdate(
      {
        _id: claimed._id,
        userId,
        structuringStatus: 'structuring',
        structuringJobId: jobId,
        ...(claimToken ? { structuringClaimToken: claimToken } : {}),
      },
      {
        $set: {
          activeStructuringVersion: reservedVersion,
          structuringCompatibilityKey: computeStructuringCompatibilityKey({
            fingerprintVersion: claimed.contentFingerprintVersion ?? 1,
            profileName,
          }),
          structuringStatus: 'ready',
          structuringErrorCode: null,
          structuredAt: new Date(),
          structuringJobId: null,
          structuringClaimToken: null,
          structuringStartedAt: null,
          structuringLeaseExpiresAt: null,
          topicCount: insertedTopics.length,
          subtopicCount: insertedSubtopicsCount,
          conceptCount: insertedConcepts.length,
          relationshipCount: insertedRelationshipsCount,
        },
      },
      { new: true },
    );

    if (!activated) {
      throw new AppError(
        409,
        'Structuring job was superseded before activation',
      );
    }

    // Cleanup older generations independently unless caller defers it until after job completion write.
    if (!deferSupersededCleanup) {
      try {
        await deleteGenerationDocuments(claimed._id, userId, {
          $lt: reservedVersion,
        });
      } catch (cleanupError) {
        logger.error(
          `Failed to clean up superseded structuring generations (< ${reservedVersion}) for material ${claimed._id}`,
          cleanupError,
        );
      }
    }

    return {
      activated,
      topicCount: insertedTopics.length,
      subtopicCount: insertedSubtopicsCount,
      conceptCount: insertedConcepts.length,
      relationshipCount: insertedRelationshipsCount,
    };
  }

  async structureMaterial(
    userId: string,
    materialId: string,
    options: StructureMaterialOptions = {},
  ): Promise<StructureMaterialResult> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const regenerate = options.regenerate === true;
    const confirmOverwrite = options.confirmOverwriteUserEdits === true;

    const existing = await Material.findOne({ _id: materialObjectId, userId });
    if (!existing) {
      throw new AppError(404, 'Material not found');
    }

    const profileConfig = resolveUserStructuringProfile(options.profile);

    if (existing.status !== 'ready') {
      throw new ContentStructuringError(
        'EXTRACTION_REQUIRED',
        422,
        'PDF text extraction must complete before structuring content',
      );
    }

    if (
      existing.hasExtractableText === false ||
      (existing.pagesWithText ?? 0) === 0
    ) {
      throw new ContentStructuringError(
        'NO_EXTRACTABLE_TEXT',
        422,
        'This PDF contains no extractable text to structure',
      );
    }

    const currentStatus = existing.structuringStatus ?? 'idle';
    if (currentStatus === 'ready' && !regenerate) {
      return {
        material: toPublicMaterial(existing),
        skipped: true,
        summary: {
          version: existing.activeStructuringVersion ?? 0,
          topicCount: existing.topicCount ?? 0,
          subtopicCount: existing.subtopicCount ?? 0,
          conceptCount: existing.conceptCount ?? 0,
          relationshipCount: existing.relationshipCount ?? 0,
        },
      };
    }

    if (!this.provider.isConfigured) {
      throw new ContentStructuringError(
        'PROVIDER_NOT_CONFIGURED',
        503,
        'Content structuring provider is not configured',
      );
    }

    if ((existing.activeStructuringVersion ?? 0) > 0) {
      const editedCount = await countUserEditedEntities(
        existing._id,
        userId,
        existing.activeStructuringVersion,
      );
      if (editedCount > 0 && !confirmOverwrite) {
        throw new StructuringConfirmationRequiredError(
          editedCount,
          toPublicMaterial(existing),
        );
      }
    }

    const limits = this.limitsProvider();
    const pages = await MaterialPage.find({
      materialId: existing._id,
      userId,
    }).sort({ pageNumber: 1 });

    if (pages.length === 0) {
      throw new ContentStructuringError(
        'NO_EXTRACTABLE_TEXT',
        422,
        'No extracted pages are available for structuring',
      );
    }

    if (pages.length > limits.maxPages) {
      throw new ContentStructuringError(
        'CONTENT_TOO_LARGE',
        422,
        `Material exceeds maximum supported pages for structuring (${limits.maxPages})`,
      );
    }

    const totalChars = pages.reduce((sum, p) => sum + p.characterCount, 0);
    if (totalChars > limits.maxChars) {
      throw new ContentStructuringError(
        'CONTENT_TOO_LARGE',
        422,
        'Material extracted text exceeds maximum size for structuring',
      );
    }

    const pageIdByNumber: PageIdByNumberMap = new Map();
    for (const page of pages) {
      pageIdByNumber.set(page.pageNumber, page._id);
    }

    const now = new Date();
    const leaseExpiresAt = new Date(now.getTime() + limits.leaseMs);
    const jobId = crypto.randomUUID();
    const allowedStatuses: MaterialStructuringStatus[] = regenerate
      ? ['idle', 'ready', 'failed']
      : ['idle', 'failed'];

    const claimed = await Material.findOneAndUpdate(
      {
        _id: existing._id,
        userId,
        status: 'ready',
        $or: [
          { structuringStatus: { $exists: false } },
          { structuringStatus: { $in: allowedStatuses } },
          {
            structuringStatus: 'structuring',
            $or: [
              { structuringLeaseExpiresAt: null },
              { structuringLeaseExpiresAt: { $lte: now } },
            ],
          },
        ],
      },
      {
        $set: {
          structuringStatus: 'structuring',
          structuringErrorCode: null,
          structuringStartedAt: now,
          structuringLeaseExpiresAt: leaseExpiresAt,
          structuringJobId: jobId,
          structuringClaimToken: null,
        },
        $inc: { nextStructuringVersion: 1 },
      },
      { new: true },
    );

    if (!claimed) {
      const latest = await Material.findOne({ _id: existing._id, userId });
      if (!latest) {
        throw new AppError(404, 'Material not found');
      }
      if ((latest.structuringStatus ?? 'idle') === 'ready' && !regenerate) {
        return {
          material: toPublicMaterial(latest),
          skipped: true,
          summary: {
            version: latest.activeStructuringVersion ?? 0,
            topicCount: latest.topicCount ?? 0,
            subtopicCount: latest.subtopicCount ?? 0,
            conceptCount: latest.conceptCount ?? 0,
            relationshipCount: latest.relationshipCount ?? 0,
          },
        };
      }
      throw new AppError(409, 'Material content structuring is already in progress');
    }

    const reservedVersion = claimed.nextStructuringVersion;

    try {
      const visualAssets = await loadMaterialVisualInputs(claimed._id, userId);
      const isFreshRegeneration = Boolean(options.regenerate);
      const validPageNumbers = new Set(pages.map((p) => p.pageNumber));
      const totalChars = pages.reduce((sum, p) => sum + p.text.length, 0);

      const reusedDraft = !isFreshRegeneration
        ? await tryBuildDraftFromIdenticalUserMaterial({
            userId,
            material: claimed,
            generationVersion: reservedVersion,
            profileName: profileConfig.name,
            pageNumbers: validPageNumbers,
            totalChars,
            targetVisualAssets: visualAssets,
          })
        : null;

      const rawDraft =
        reusedDraft ??
        (await withTimeout(
          this.provider.structurePages({
            materialId: String(claimed._id),
            originalFileName: claimed.originalFileName,
            pageCount: claimed.pageCount ?? pages.length,
            pages: pages.map((page) => ({
              pageNumber: page.pageNumber,
              materialPageId: String(page._id),
              text: page.text,
            })),
            visualAssets,
            userId,
            generationVersion: reservedVersion,
            profile: profileConfig,
            bypassCache: isFreshRegeneration,
          }),
          limits.timeoutMs,
        ));

      await this.renewLeaseOrThrow(claimed._id, userId, jobId, limits.leaseMs);

      const validated = validateStructuredDraft(rawDraft, pageIdByNumber);
      if (
        rawDraft.visualInterpretations &&
        rawDraft.visualInterpretations.length > 0
      ) {
        const reconciled = reconcileVisualInterpretations({
          topics: validated.topics,
          concepts: validated.concepts,
          rawVisualInterpretations: rawDraft.visualInterpretations,
          visualReferences:
            rawDraft.pipelineMeta?.visualReferences ?? [],
          storedVisualAssets: visualAssets,
          pageIdByNumber,
        });
        validated.concepts = reconciled.concepts;
        validated.visualInterpretations = reconciled.visualInterpretations;
      }
      const {
        activated,
        topicCount,
        subtopicCount,
        conceptCount,
        relationshipCount,
      } = await this.persistAndActivateGeneration({
        claimed,
        userId,
        jobId,
        reservedVersion,
        validated,
        profileName: profileConfig.name,
      });

      return {
        material: toPublicMaterial(activated),
        skipped: false,
        summary: {
          version: reservedVersion,
          topicCount,
          subtopicCount,
          conceptCount,
          relationshipCount,
        },
      };
    } catch (error) {
      // Clean up ONLY documents written by this specific reservedVersion attempt.
      await deleteGenerationDocuments(claimed._id, userId, reservedVersion).catch(
        (cleanupError) => {
          logger.error(
            `Failed to roll back structuring generation v${reservedVersion} for material ${claimed._id}`,
            cleanupError,
          );
        },
      );

      // Superseded worker must not overwrite the active job lock or state.
      if (error instanceof AppError && error.statusCode === 409) {
        throw error;
      }

      const failureCode: MaterialStructuringErrorCode =
        error instanceof ContentStructuringError
          ? error.code
          : 'STRUCTURING_FAILED';
      const failureStatus =
        error instanceof ContentStructuringError
          ? error.statusCode
          : error instanceof AppError
            ? error.statusCode
            : 500;
      const failureMessage =
        error instanceof ContentStructuringError || error instanceof AppError
          ? error.message
          : 'Failed to structure PDF learning content';

      logger.error(
        `Content structuring failed (${claimed._id}, v${reservedVersion}, ${failureCode})`,
        error,
      );

      // Update status to failed ONLY if jobId is still active, preserving any prior active version!
      const failedDoc = await Material.findOneAndUpdate(
        {
          _id: claimed._id,
          userId,
          structuringJobId: jobId,
        },
        {
          $set: {
            structuringStatus: 'failed',
            structuringErrorCode: failureCode,
            structuringJobId: null,
            structuringStartedAt: null,
            structuringLeaseExpiresAt: null,
          },
        },
        { new: true },
      );

      if (failedDoc) {
        throw new StructuringFailureOutcomeError(
          failureCode,
          failureStatus,
          failureMessage,
          toPublicMaterial(failedDoc),
        );
      }

      if (error instanceof ContentStructuringError || error instanceof AppError) {
        throw error;
      }
      throw new ContentStructuringError(
        failureCode,
        failureStatus,
        failureMessage,
      );
    }
  }

  async getMaterialStructuringStatus(
    userId: string,
    materialId: string,
  ): Promise<MaterialStructuringStatusResponse> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    const [editedCount, activeJobDoc, latestJobDoc] = await Promise.all([
      countUserEditedEntities(material._id, userId, activeVersion),
      material.structuringJobId
        ? MaterialStructuringJob.findOne({
            jobId: material.structuringJobId,
            materialId: material._id,
            userId,
          }).catch(() => null)
        : Promise.resolve(null),
      MaterialStructuringJob.findOne({
        materialId: material._id,
        userId,
      })
        .sort({ createdAt: -1 })
        .catch(() => null),
    ]);

    return {
      materialId: String(material._id),
      structuringStatus: material.structuringStatus ?? 'idle',
      activeStructuringVersion: activeVersion,
      structuringErrorCode: material.structuringErrorCode ?? null,
      structuredAt: material.structuredAt
        ? material.structuredAt.toISOString()
        : null,
      topicCount: material.topicCount ?? null,
      subtopicCount: material.subtopicCount ?? null,
      conceptCount: material.conceptCount ?? null,
      relationshipCount: material.relationshipCount ?? null,
      hasUserEdits: editedCount > 0,
      activeJob: activeJobDoc ? toPublicStructuringJob(activeJobDoc) : null,
      latestJob: latestJobDoc ? toPublicStructuringJob(latestJobDoc) : null,
    };
  }

  async getMaterialStructure(
    userId: string,
    materialId: string,
    includeRelationships = true,
  ): Promise<MaterialStructureResponse> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (activeVersion <= 0) {
      return {
        materialId: String(material._id),
        structuringStatus: material.structuringStatus ?? 'idle',
        version: 0,
        topics: [],
        relationships: [],
        visuals: [],
      };
    }

    const filter = {
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
    };

    const [topicDocs, subtopicDocs, conceptDocs, relationshipDocs, visualDocs] =
      await Promise.all([
        Topic.find(filter).sort({ order: 1 }),
        Subtopic.find(filter).sort({ order: 1 }),
        Concept.find(filter).sort({ order: 1 }),
        includeRelationships ? ConceptRelationship.find(filter) : Promise.resolve([]),
        VisualInterpretation.find(filter).sort({ createdAt: 1 }),
      ]);

    const conceptsBySubtopic = new Map<string, PublicConcept[]>();
    const directConceptsByTopic = new Map<string, PublicConcept[]>();

    for (const conceptDoc of conceptDocs) {
      const pub = toPublicConcept(conceptDoc);
      if (pub.subtopicId) {
        const list = conceptsBySubtopic.get(pub.subtopicId) ?? [];
        list.push(pub);
        conceptsBySubtopic.set(pub.subtopicId, list);
      } else {
        const list = directConceptsByTopic.get(pub.topicId) ?? [];
        list.push(pub);
        directConceptsByTopic.set(pub.topicId, list);
      }
    }

    const subtopicsByTopic = new Map<string, PublicSubtopicWithConcepts[]>();
    for (const subtopicDoc of subtopicDocs) {
      const pubSub = toPublicSubtopic(subtopicDoc);
      const list = subtopicsByTopic.get(pubSub.topicId) ?? [];
      list.push({
        ...pubSub,
        concepts: conceptsBySubtopic.get(pubSub.id) ?? [],
      });
      subtopicsByTopic.set(pubSub.topicId, list);
    }

    const topics: PublicTopicHierarchy[] = topicDocs.map((topicDoc) => {
      const pubTopic = toPublicTopic(topicDoc);
      return {
        ...pubTopic,
        subtopics: subtopicsByTopic.get(pubTopic.id) ?? [],
        directConcepts: directConceptsByTopic.get(pubTopic.id) ?? [],
      };
    });

    return {
      materialId: String(material._id),
      structuringStatus: material.structuringStatus ?? 'idle',
      version: activeVersion,
      topics,
      relationships: relationshipDocs.map(toPublicConceptRelationship),
      visuals: visualDocs.map(toPublicVisualInterpretation),
    };
  }

  async getMaterialTopic(
    userId: string,
    materialId: string,
    topicId: string,
  ): Promise<{
    topic: PublicTopic;
    subtopics: PublicSubtopic[];
    concepts: PublicConcept[];
  }> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const topicObjectId = assertValidObjectId(topicId, 'topic ID');

    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (activeVersion <= 0) {
      throw new AppError(404, 'Topic not found');
    }

    const topic = await Topic.findOne({
      _id: topicObjectId,
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
    });
    if (!topic) {
      throw new AppError(404, 'Topic not found');
    }

    const childFilter = {
      materialId: material._id,
      topicId: topic._id,
      userId,
      generationVersion: activeVersion,
    };

    const [subtopics, concepts] = await Promise.all([
      Subtopic.find(childFilter).sort({ order: 1 }),
      Concept.find(childFilter).sort({ order: 1 }),
    ]);

    return {
      topic: toPublicTopic(topic),
      subtopics: subtopics.map(toPublicSubtopic),
      concepts: concepts.map(toPublicConcept),
    };
  }

  async getMaterialConcept(
    userId: string,
    materialId: string,
    conceptId: string,
  ): Promise<{
    concept: PublicConcept;
    relationships: {
      incoming: PublicConceptRelationship[];
      outgoing: PublicConceptRelationship[];
    };
    visuals: PublicVisualInterpretation[];
  }> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const conceptObjectId = assertValidObjectId(conceptId, 'concept ID');

    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (activeVersion <= 0) {
      throw new AppError(404, 'Concept not found');
    }

    const concept = await Concept.findOne({
      _id: conceptObjectId,
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
    });
    if (!concept) {
      throw new AppError(404, 'Concept not found');
    }

    const relFilter = {
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
    };

    const [outgoingDocs, incomingDocs, visualDocs] = await Promise.all([
      ConceptRelationship.find({
        ...relFilter,
        sourceConceptId: concept._id,
      }),
      ConceptRelationship.find({
        ...relFilter,
        targetConceptId: concept._id,
      }),
      VisualInterpretation.find({
        ...relFilter,
        relatedConceptIds: concept._id,
      }).sort({ createdAt: 1 }),
    ]);

    // Symmetric `related` edges appear as outgoing/incoming consistently regardless of stored direction.
    const outgoing: PublicConceptRelationship[] = outgoingDocs.map(
      toPublicConceptRelationship,
    );
    const incoming: PublicConceptRelationship[] = [];

    for (const relDoc of incomingDocs) {
      const pub = toPublicConceptRelationship(relDoc);
      if (relDoc.type === 'related') {
        outgoing.push(pub);
      } else {
        incoming.push(pub);
      }
    }

    return {
      concept: toPublicConcept(concept),
      relationships: {
        incoming,
        outgoing,
      },
      visuals: visualDocs.map(toPublicVisualInterpretation),
    };
  }

  async updateMaterialTopic(
    userId: string,
    materialId: string,
    topicId: string,
    payload: Record<string, unknown>,
  ): Promise<PublicTopic> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const topicObjectId = assertValidObjectId(topicId, 'topic ID');

    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (activeVersion <= 0) {
      throw new AppError(404, 'Topic not found');
    }

    const updates: Partial<{
      title: string;
      summary: string;
      order: number;
      isUserEdited: boolean;
    }> = {};

    const allowedKeys = new Set(['title', 'summary', 'order']);
    for (const key of Object.keys(payload)) {
      if (!allowedKeys.has(key)) {
        throw new AppError(400, `Unsupported update field "${key}"`);
      }
    }

    try {
      if ('title' in payload) {
        updates.title = validateRequiredText(payload.title, 'title', 200);
      }
      if ('summary' in payload) {
        updates.summary = validateOptionalText(payload.summary, 'summary', 1500);
      }
      if ('order' in payload) {
        updates.order = validateOrder(payload.order, -1);
      }
    } catch (error) {
      if (error instanceof ContentStructuringError) {
        throw new AppError(400, error.message);
      }
      throw error;
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'Provide at least one editable topic field');
    }

    updates.isUserEdited = true;

    const updated = await Topic.findOneAndUpdate(
      {
        _id: topicObjectId,
        materialId: material._id,
        userId,
        generationVersion: activeVersion,
      },
      { $set: updates },
      { new: true },
    );

    if (!updated) {
      throw new AppError(404, 'Topic not found');
    }

    return toPublicTopic(updated);
  }

  async updateMaterialConcept(
    userId: string,
    materialId: string,
    conceptId: string,
    payload: Record<string, unknown>,
  ): Promise<PublicConcept> {
    const materialObjectId = assertValidObjectId(materialId, 'material ID');
    const conceptObjectId = assertValidObjectId(conceptId, 'concept ID');

    const material = await Material.findOne({ _id: materialObjectId, userId });
    if (!material) {
      throw new AppError(404, 'Material not found');
    }

    const activeVersion = material.activeStructuringVersion ?? 0;
    if (activeVersion <= 0) {
      throw new AppError(404, 'Concept not found');
    }

    const existingConcept = await Concept.findOne({
      _id: conceptObjectId,
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
    });
    if (!existingConcept) {
      throw new AppError(404, 'Concept not found');
    }

    const allowedKeys = new Set([
      'title',
      'explanation',
      'keyPoints',
      'keyTerms',
      'sourcePages',
      'attributionStatus',
    ]);
    for (const key of Object.keys(payload)) {
      if (!allowedKeys.has(key)) {
        throw new AppError(400, `Unsupported update field "${key}"`);
      }
    }

    const updates: {
      title?: string;
      explanation?: string;
      keyPoints?: string[];
      keyTerms?: IConceptKeyTerm[];
      sourcePages?: typeof existingConcept.sourcePages;
      pageRange?: typeof existingConcept.pageRange;
      attributionStatus?: ConceptAttributionStatus;
      isUserEdited?: boolean;
    } = {};

    try {
      if ('title' in payload) {
        updates.title = validateRequiredText(payload.title, 'title', 200);
      }
      if ('explanation' in payload) {
        updates.explanation = validateRequiredText(
          payload.explanation,
          'explanation',
          4000,
        );
      }
      if ('keyPoints' in payload) {
        updates.keyPoints = validateKeyPoints(payload.keyPoints);
      }
      if ('keyTerms' in payload) {
        updates.keyTerms = validateKeyTerms(payload.keyTerms);
      }
      if ('sourcePages' in payload) {
        const pages = await MaterialPage.find({
          materialId: material._id,
          userId,
        }).select('_id pageNumber');
        const pageIdByNumber: PageIdByNumberMap = new Map(
          pages.map((p) => [p.pageNumber, p._id]),
        );
        const validatedRefs = validateSourcePageRefs(
          payload.sourcePages,
          pageIdByNumber,
          `Concept "${existingConcept.slug}"`,
        );
        updates.sourcePages = validatedRefs.sourcePages;
        updates.pageRange = validatedRefs.pageRange;
      }
    } catch (error) {
      if (error instanceof ContentStructuringError) {
        throw new AppError(400, error.message);
      }
      throw error;
    }

    const effectiveSourcePages =
      updates.sourcePages ?? existingConcept.sourcePages;

    if ('attributionStatus' in payload) {
      const status = payload.attributionStatus;
      if (
        status !== 'grounded' &&
        status !== 'uncertain' &&
        status !== 'unattributed'
      ) {
        throw new AppError(400, 'Invalid attributionStatus');
      }
      if (status === 'grounded' && effectiveSourcePages.length === 0) {
        throw new AppError(
          400,
          'Concept marked grounded must reference at least one valid page',
        );
      }
      if (status === 'unattributed' && effectiveSourcePages.length > 0) {
        throw new AppError(
          400,
          'Concept marked unattributed cannot carry sourcePages',
        );
      }
      updates.attributionStatus = status;
    } else if ('sourcePages' in payload) {
      updates.attributionStatus =
        effectiveSourcePages.length > 0 ? 'grounded' : 'unattributed';
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'Provide at least one editable concept field');
    }

    updates.isUserEdited = true;

    const updated = await Concept.findOneAndUpdate(
      {
        _id: conceptObjectId,
        materialId: material._id,
        userId,
        generationVersion: activeVersion,
      },
      { $set: updates },
      { new: true },
    );

    if (!updated) {
      throw new AppError(404, 'Concept not found');
    }

    return toPublicConcept(updated);
  }
}

export const contentStructuringService = new ContentStructuringService();
