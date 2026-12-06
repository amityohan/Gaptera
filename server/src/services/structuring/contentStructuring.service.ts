import crypto from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { resolveStructuringProfile } from '../../config/structuringProfiles.js';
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
  type MaterialStructuringErrorCode,
  type MaterialStructuringStatus,
  type PublicMaterial,
} from '../../models/material.model.js';
import { MaterialPage } from '../../models/materialPage.model.js';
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
import { AppError } from '../../utils/appError.js';
import { logger } from '../../utils/logger.js';
import {
  ContentStructuringError,
  type ContentStructuringProvider,
  type PageIdByNumberMap,
} from './structuring.types.js';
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

async function deleteGenerationDocuments(
  materialId: Types.ObjectId,
  userId: string,
  versionFilter: number | { $lt: number },
): Promise<void> {
  const filter = { materialId, userId, generationVersion: versionFilter };
  await ConceptRelationship.deleteMany(filter);
  await Concept.deleteMany(filter);
  await Subtopic.deleteMany(filter);
  await Topic.deleteMany(filter);
}

export class ContentStructuringService {
  constructor(
    private readonly provider: ContentStructuringProvider = createDefaultStructuringProvider(),
    private readonly limitsProvider: () => StructuringLimits = getConfiguredStructuringLimits,
  ) {}

  private async renewLeaseOrThrow(
    materialId: Types.ObjectId,
    userId: string,
    jobId: string,
    leaseMs: number,
  ): Promise<void> {
    const updated = await Material.findOneAndUpdate(
      {
        _id: materialId,
        userId,
        structuringStatus: 'structuring',
        structuringJobId: jobId,
      },
      {
        $set: {
          structuringLeaseExpiresAt: new Date(Date.now() + leaseMs),
        },
      },
      { new: true },
    );

    if (!updated) {
      throw new AppError(409, 'Structuring job is no longer active');
    }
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

    const profileConfig = resolveStructuringProfile(options.profile);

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
      const rawDraft = await withTimeout(
        this.provider.structurePages({
          materialId: String(claimed._id),
          originalFileName: claimed.originalFileName,
          pageCount: claimed.pageCount ?? pages.length,
          pages: pages.map((page) => ({
            pageNumber: page.pageNumber,
            text: page.text,
          })),
          userId,
          generationVersion: reservedVersion,
          profile: profileConfig,
        }),
        limits.timeoutMs,
      );

      await this.renewLeaseOrThrow(claimed._id, userId, jobId, limits.leaseMs);

      const validated = validateStructuredDraft(rawDraft, pageIdByNumber);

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

      // Atomically activate only if our job token still owns the lock.
      const activated = await Material.findOneAndUpdate(
        {
          _id: claimed._id,
          userId,
          structuringStatus: 'structuring',
          structuringJobId: jobId,
        },
        {
          $set: {
            activeStructuringVersion: reservedVersion,
            structuringStatus: 'ready',
            structuringErrorCode: null,
            structuredAt: new Date(),
            structuringJobId: null,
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

      // Cleanup older generations asynchronously/independently; never fail activation on cleanup errors.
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

      return {
        material: toPublicMaterial(activated),
        skipped: false,
        summary: {
          version: reservedVersion,
          topicCount: insertedTopics.length,
          subtopicCount: insertedSubtopicsCount,
          conceptCount: insertedConcepts.length,
          relationshipCount: insertedRelationshipsCount,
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
    const editedCount = await countUserEditedEntities(
      material._id,
      userId,
      activeVersion,
    );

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
      };
    }

    const filter = {
      materialId: material._id,
      userId,
      generationVersion: activeVersion,
    };

    const [topicDocs, subtopicDocs, conceptDocs, relationshipDocs] =
      await Promise.all([
        Topic.find(filter).sort({ order: 1 }),
        Subtopic.find(filter).sort({ order: 1 }),
        Concept.find(filter).sort({ order: 1 }),
        includeRelationships ? ConceptRelationship.find(filter) : Promise.resolve([]),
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

    const [outgoingDocs, incomingDocs] = await Promise.all([
      ConceptRelationship.find({
        ...relFilter,
        sourceConceptId: concept._id,
      }),
      ConceptRelationship.find({
        ...relFilter,
        targetConceptId: concept._id,
      }),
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
