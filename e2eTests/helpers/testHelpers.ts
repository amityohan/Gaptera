import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path, { resolve } from 'node:path';
import type { APIRequestContext, APIResponse } from '@playwright/test';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

export const API_BASE_URL = 'http://localhost:4000/api';
export const APP_ORIGIN = 'http://localhost:5173';
export const REQUIRED_TEST_DB = 'gaptera_test';

export const SAMPLE_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n',
);

export { buildSimplePdf } from '../../server/tests/helpers/pdfFixture';

export function makeUniqueEmail(prefix: string): string {
  const unique = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  return `e2e-${prefix}-${unique}@gaptera-test.example`;
}

export async function registerUserViaApi(
  requestContext: APIRequestContext,
  user: { name: string; email: string; password: string },
): Promise<APIResponse> {
  return requestContext.post(`${API_BASE_URL}/auth/register`, {
    headers: {
      Origin: APP_ORIGIN,
    },
    data: {
      name: user.name,
      email: user.email,
      password: user.password,
      confirmPassword: user.password,
    },
  });
}

function assertSafeTestUriPath(uri: string): void {
  const pathMatch = uri.match(/^mongodb(?:\+srv)?:\/\/[^/]+\/([^?]+)/);
  const pathDbName = pathMatch?.[1]?.trim();
  if (pathDbName && pathDbName !== REQUIRED_TEST_DB) {
    throw new Error(
      `Refusing cleanup: configured test URI targets "${pathDbName}" instead of "${REQUIRED_TEST_DB}".`,
    );
  }
}

export async function cleanupTestUsers(emails: string[]): Promise<void> {
  if (emails.length === 0) {
    return;
  }

  dotenv.config({ path: resolve(process.cwd(), 'server/.env') });
  const testUri = process.env.MONGODB_TEST_URI;
  const uri = testUri || process.env.MONGODB_URI;
  if (!uri) {
    return;
  }

  if (testUri) {
    assertSafeTestUriPath(testUri);
  }

  const storageDir = path.resolve(
    process.cwd(),
    'server',
    process.env.MATERIALS_STORAGE_DIR ?? 'storage/materials',
  );

  try {
    await mongoose.connect(uri, {
      dbName: REQUIRED_TEST_DB,
      serverSelectionTimeoutMS: 10_000,
    });

    if (mongoose.connection.name !== REQUIRED_TEST_DB) {
      throw new Error(
        `Refusing cleanup against database "${mongoose.connection.name}"; expected "${REQUIRED_TEST_DB}".`,
      );
    }

    const usersCollection = mongoose.connection.collection('users');
    const materialsCollection = mongoose.connection.collection('materials');
    const materialPagesCollection =
      mongoose.connection.collection('material_pages');
    const topicsCollection = mongoose.connection.collection('topics');
    const subtopicsCollection = mongoose.connection.collection('subtopics');
    const conceptsCollection = mongoose.connection.collection('concepts');
    const conceptRelationshipsCollection = mongoose.connection.collection(
      'concept_relationships',
    );
    const aiUsageRecordsCollection =
      mongoose.connection.collection('ai_usage_records');
    const structuringJobsCollection = mongoose.connection.collection(
      'material_structuring_jobs',
    );
    const stageCacheCollection = mongoose.connection.collection(
      'structuring_stage_cache',
    );
    const visualOccurrencesCollection = mongoose.connection.collection(
      'material_visual_occurrences',
    );
    const visualAssetsCollection = mongoose.connection.collection(
      'material_visual_assets',
    );

    const normalizedEmails = emails.map((e) => e.trim().toLowerCase());
    const userDocs = await usersCollection
      .find({ email: { $in: normalizedEmails } })
      .project({ _id: 1 })
      .toArray();
    const userIds = userDocs.map((doc) => doc._id);

    if (userIds.length > 0) {
      const materialDocs = await materialsCollection
        .find({ userId: { $in: userIds } })
        .project({ storageKey: 1 })
        .toArray();

      for (const mat of materialDocs) {
        if (typeof mat.storageKey === 'string' && mat.storageKey) {
          const targetPath = path.resolve(storageDir, mat.storageKey);
          if (targetPath.startsWith(`${storageDir}${path.sep}`)) {
            await fs.unlink(targetPath).catch(() => {});
          }
        }
      }

      const visualsDir = path.resolve(
        process.cwd(),
        'server',
        process.env.VISUAL_ASSETS_STORAGE_DIR ?? 'storage/visuals',
      );
      const visualDocs = await visualAssetsCollection
        .find({ userId: { $in: userIds } })
        .project({ storageKey: 1 })
        .toArray();
      for (const visual of visualDocs) {
        if (typeof visual.storageKey === 'string' && visual.storageKey) {
          const targetPath = path.resolve(visualsDir, visual.storageKey);
          if (targetPath.startsWith(`${visualsDir}${path.sep}`)) {
            await fs.unlink(targetPath).catch(() => {});
          }
        }
      }

      const learningSessionsCollection =
        mongoose.connection.collection('learning_sessions');
      const conceptProgressCollection =
        mongoose.connection.collection('concept_progress');
      const visualInterpretationsCollection =
        mongoose.connection.collection('visual_interpretations');
      const budgetLedgersCollection =
        mongoose.connection.collection('generation_budget_ledgers');
      const palaceAssignmentsCollection =
        mongoose.connection.collection('palace_assignments');
      const palaceRoomPrefsCollection =
        mongoose.connection.collection('palace_room_preferences');

      await Promise.all([
        learningSessionsCollection.deleteMany({ userId: { $in: userIds } }),
        conceptProgressCollection.deleteMany({ userId: { $in: userIds } }),
        palaceAssignmentsCollection.deleteMany({ userId: { $in: userIds } }),
        palaceRoomPrefsCollection.deleteMany({ userId: { $in: userIds } }),
        budgetLedgersCollection.deleteMany({ userId: { $in: userIds } }),
        visualInterpretationsCollection.deleteMany({
          userId: { $in: userIds },
        }),
        aiUsageRecordsCollection.deleteMany({ userId: { $in: userIds } }),
        structuringJobsCollection.deleteMany({ userId: { $in: userIds } }),
        stageCacheCollection.deleteMany({ userId: { $in: userIds } }),
        visualOccurrencesCollection.deleteMany({ userId: { $in: userIds } }),
        visualAssetsCollection.deleteMany({ userId: { $in: userIds } }),
        conceptRelationshipsCollection.deleteMany({ userId: { $in: userIds } }),
        conceptsCollection.deleteMany({ userId: { $in: userIds } }),
        subtopicsCollection.deleteMany({ userId: { $in: userIds } }),
        topicsCollection.deleteMany({ userId: { $in: userIds } }),
        materialPagesCollection.deleteMany({ userId: { $in: userIds } }),
      ]);
      await materialsCollection.deleteMany({ userId: { $in: userIds } });
      await usersCollection.deleteMany({ _id: { $in: userIds } });
    }
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

/**
 * Seeds a deterministic structured generation (v1) in `gaptera_test` for an
 * extracted material so Playwright E2E tests can exercise the full learning
 * workflow without calling the live Gemini API.
 */
export async function seedStructuredMaterialInTestDb(params: {
  materialId: string;
  userId: string;
}): Promise<{
  topicId: string;
  conceptIds: string[];
}> {
  dotenv.config({ path: resolve(process.cwd(), 'server/.env') });
  const testUri = process.env.MONGODB_TEST_URI;
  const uri = testUri || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_TEST_URI or MONGODB_URI must be set for E2E seeding.');
  }
  if (testUri) {
    assertSafeTestUriPath(testUri);
  }

  try {
    await mongoose.connect(uri, {
      dbName: REQUIRED_TEST_DB,
      serverSelectionTimeoutMS: 10_000,
    });
    if (mongoose.connection.name !== REQUIRED_TEST_DB) {
      throw new Error(
        `Refusing E2E seed against "${mongoose.connection.name}"; expected "${REQUIRED_TEST_DB}".`,
      );
    }

    const materialObjectId = new mongoose.Types.ObjectId(params.materialId);
    const userObjectId = new mongoose.Types.ObjectId(params.userId);
    const pagesCol = mongoose.connection.collection('material_pages');
    const pages = await pagesCol
      .find({ materialId: materialObjectId })
      .sort({ pageNumber: 1 })
      .toArray();
    const page1Id = pages[0]?._id ?? new mongoose.Types.ObjectId();
    const page2Id = pages[1]?._id ?? page1Id;
    const now = new Date();

    const topicId = new mongoose.Types.ObjectId();
    await mongoose.connection.collection('topics').insertOne({
      _id: topicId,
      materialId: materialObjectId,
      userId: userObjectId,
      generationVersion: 1,
      slug: 'memory-retrieval',
      title: 'Memory Retrieval',
      summary: 'Active strategies that strengthen long-term recall.',
      order: 0,
      sourcePages: [
        { pageNumber: 1, materialPageId: page1Id, excerpt: '', confidence: 'high' },
      ],
      pageRange: { startPage: 1, endPage: Math.max(1, pages.length) },
      isUserEdited: false,
      createdAt: now,
      updatedAt: now,
    });

    const conceptSpecs = [
      {
        slug: 'active-recall',
        title: 'Active Recall',
        explanation: 'Retrieving knowledge from memory strengthens neural pathways.',
        pageNum: 1,
        pageId: page1Id,
      },
      {
        slug: 'spacing-effect',
        title: 'Spacing Effect',
        explanation: 'Distributing study intervals over time improves retention.',
        pageNum: Math.min(2, Math.max(1, pages.length)),
        pageId: page2Id,
      },
      {
        slug: 'interleaving',
        title: 'Interleaving',
        explanation: 'Mixing related problem types strengthens discrimination.',
        pageNum: Math.min(2, Math.max(1, pages.length)),
        pageId: page2Id,
      },
      {
        slug: 'feynman-technique',
        title: 'Feynman Technique',
        explanation: 'Explaining concepts in simple words exposes knowledge gaps.',
        pageNum: Math.min(2, Math.max(1, pages.length)),
        pageId: page2Id,
      },
    ];

    const conceptIds: string[] = [];
    for (let i = 0; i < conceptSpecs.length; i++) {
      const spec = conceptSpecs[i];
      const cid = new mongoose.Types.ObjectId();
      conceptIds.push(String(cid));
      await mongoose.connection.collection('concepts').insertOne({
        _id: cid,
        materialId: materialObjectId,
        topicId,
        subtopicId: null,
        userId: userObjectId,
        generationVersion: 1,
        slug: spec.slug,
        title: spec.title,
        explanation: spec.explanation,
        keyPoints: [spec.explanation],
        keyTerms: [],
        order: i,
        sourcePages: [
          {
            pageNumber: spec.pageNum,
            materialPageId: spec.pageId,
            excerpt: '',
            confidence: 'high',
          },
        ],
        pageRange: { startPage: spec.pageNum, endPage: spec.pageNum },
        attributionStatus: 'grounded',
        visualContext: [],
        isUserEdited: false,
        createdAt: now,
        updatedAt: now,
      });
    }

    await mongoose.connection.collection('materials').updateOne(
      { _id: materialObjectId, userId: userObjectId },
      {
        $set: {
          structuringStatus: 'ready',
          activeStructuringVersion: 1,
          nextStructuringVersion: 1,
          structuredAt: now,
          topicCount: 1,
          subtopicCount: 0,
          conceptCount: conceptSpecs.length,
          relationshipCount: 0,
        },
      },
    );

    return { topicId: String(topicId), conceptIds };
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}

/**
 * Persists a deterministic completed evaluation onto an existing LearningSession
 * in `gaptera_test` so E2E tests verify real MongoDB persistence + reload without
 * invoking the live Gemini API.
 */
export async function persistDeterministicEvaluationInTestDb(params: {
  sessionId: string;
  explanationText: string;
}): Promise<Record<string, unknown>> {
  dotenv.config({ path: resolve(process.cwd(), 'server/.env') });
  const testUri = process.env.MONGODB_TEST_URI;
  const uri = testUri || process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_TEST_URI or MONGODB_URI must be set.');
  }
  if (testUri) {
    assertSafeTestUriPath(testUri);
  }

  try {
    await mongoose.connect(uri, {
      dbName: REQUIRED_TEST_DB,
      serverSelectionTimeoutMS: 10_000,
    });
    if (mongoose.connection.name !== REQUIRED_TEST_DB) {
      throw new Error(
        `Refusing E2E evaluation persist against "${mongoose.connection.name}".`,
      );
    }

    const col = mongoose.connection.collection('learning_sessions');
    const sessionObjectId = new mongoose.Types.ObjectId(params.sessionId);
    const existing = await col.findOne({ _id: sessionObjectId });
    if (!existing) {
      throw new Error(`LearningSession ${params.sessionId} not found.`);
    }

    const targets = (existing.conceptTargets ?? []) as Array<{
      conceptId: mongoose.Types.ObjectId;
      slug: string;
      title: string;
    }>;
    const statuses = ['covered', 'partial', 'incorrect', 'missing'] as const;
    const now = new Date();

    const conceptAssessments = targets.map((t, idx) => {
      const status = statuses[idx % statuses.length];
      return {
        conceptId: t.conceptId,
        conceptTitle: t.title,
        status,
        confidence: 'high',
        reasoning: `Deterministic E2E assessment for ${t.title} (${status}).`,
        whatStudentGotRight:
          status === 'covered' || status === 'partial'
            ? `Captured key idea of ${t.title}.`
            : '',
        whatIsMissingOrIncorrect:
          status === 'covered'
            ? ''
            : status === 'incorrect'
              ? `Misstated mechanism of ${t.title}.`
              : `Did not fully cover ${t.title}.`,
        sourcePages: [idx === 0 ? 1 : 2],
      };
    });

    const evaluation = {
      overallScore: 68,
      scores: {
        correctness: 75,
        completeness: 44,
        clarity: 84,
        conceptualConnections: 70,
      },
      conceptAssessments,
      strengths: ['Explained Active Recall clearly in your own words.'],
      knowledgeGaps: ['Confused Interleaving with blocked repetition.'],
      improvementSuggestions: ['Review page 2 on Spacing Effect and Interleaving.'],
      uncertainClaims: [],
      evaluatedAt: now,
    };

    await col.updateOne(
      { _id: sessionObjectId },
      {
        $set: {
          status: 'completed',
          explanationText: params.explanationText,
          submittedAt: now,
          evaluatedAt: now,
          evaluation,
          updatedAt: now,
        },
      },
    );

    return {
      id: String(existing._id),
      materialId: String(existing.materialId),
      generationVersion: existing.generationVersion,
      scopeType: existing.scopeType,
      topicId: String(existing.topicId),
      topicTitle: existing.topicTitle,
      selectedConceptIds: (existing.selectedConceptIds ?? []).map(String),
      conceptTargets: targets.map((t) => ({
        conceptId: String(t.conceptId),
        slug: t.slug,
        title: t.title,
      })),
      promptInstruction: existing.promptInstruction,
      status: 'completed',
      explanationText: params.explanationText,
      submittedAt: now.toISOString(),
      evaluatedAt: now.toISOString(),
      evaluation: {
        ...evaluation,
        conceptAssessments: conceptAssessments.map((a) => ({
          ...a,
          conceptId: String(a.conceptId),
        })),
        evaluatedAt: now.toISOString(),
      },
      errorCode: null,
      errorMessage: null,
      createdAt: (existing.createdAt as Date).toISOString(),
      updatedAt: now.toISOString(),
    };
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
  }
}
