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

      await Promise.all([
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
