import { pathToFileURL } from 'node:url';
import mongoose, { type Types } from 'mongoose';
import {
  connectDatabase,
  disconnectDatabase,
  type ConnectDatabaseOptions,
} from '../config/database.js';
import type {
  INormalizedVisualBbox,
  VisualAssetType,
  VisualExtractionMethod,
} from '../models/materialVisualAsset.model.js';
import {
  MaterialVisualOccurrence,
  areOccurrenceBboxesEquivalent,
  buildOccurrenceBboxKey,
  pickPreferredExtractionMethod,
  sortExtractionMethods,
} from '../models/materialVisualOccurrence.model.js';
import { logger } from '../utils/logger.js';

export interface VisualOccurrenceMigrationReport {
  collectionExisted: boolean;
  droppedIndexes: string[];
  groupsConsolidated: number;
  duplicateDocsRemoved: number;
  docsNormalized: number;
  finalIndexNames: string[];
}

interface RawOccurrenceDoc {
  _id: Types.ObjectId;
  materialVisualAssetId: Types.ObjectId;
  materialId: Types.ObjectId;
  userId: Types.ObjectId;
  pageNumber: number;
  materialPageId?: Types.ObjectId | null;
  assetType: VisualAssetType;
  bbox?: INormalizedVisualBbox | null;
  bboxKey?: string;
  extractionMethod: VisualExtractionMethod;
  extractionMethods?: VisualExtractionMethod[];
  nearbyCaption?: string | null;
  createdAt?: Date;
}

const COLLECTION_NAME = 'material_visual_occurrences';

const LEGACY_INDEX_KEYS: ReadonlyArray<readonly [string, number]> = [
  ['materialId', 1],
  ['materialVisualAssetId', 1],
  ['pageNumber', 1],
  ['bboxKey', 1],
  ['extractionMethod', 1],
];

function isLegacyOccurrenceUniqueIndex(
  keySpec: Record<string, unknown> | undefined,
): boolean {
  if (!keySpec) {
    return false;
  }
  const entries = Object.entries(keySpec);
  if (entries.length !== LEGACY_INDEX_KEYS.length) {
    return false;
  }
  return LEGACY_INDEX_KEYS.every(
    ([field, direction], idx) =>
      entries[idx]?.[0] === field && entries[idx]?.[1] === direction,
  );
}

function normalizeCaption(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, 500) : null;
}

function methodsEqual(
  a: VisualExtractionMethod[] | undefined,
  b: VisualExtractionMethod[],
): boolean {
  if (!Array.isArray(a) || a.length !== b.length) {
    return false;
  }
  return a.every((item, idx) => item === b[idx]);
}

/**
 * Idempotent, crash-safe migration for Phase 5C.2 occurrence identity.
 *
 * Required execution order against any database containing legacy occurrence
 * records: run `npm run migrate:visual-occurrences --workspace=server` BEFORE
 * starting the updated application server. Normal startup relies on Mongoose
 * `autoIndex` (`createIndexes()`), which will attempt to build the new 4-key
 * unique index (failing with E11000 on legacy duplicates) and will not drop
 * the legacy 5-key index.
 *
 * Crash-safe consolidation sequence:
 * 1. Drops the legacy 5-key unique index (which included `extractionMethod`) if present.
 * 2. For each equivalent occurrence cluster within `(materialId, materialVisualAssetId, pageNumber)`:
 *    a. Persists merged provenance (`extractionMethod`, `extractionMethods[]`, `assetType`,
 *       `materialPageId`, `nearbyCaption`) to the survivor FIRST (updating `bboxKey` in the
 *       same write unless a duplicate currently holds `nextBboxKey`, in which case `bboxKey`
 *       is finalized right after duplicate removal).
 *    b. Deletes duplicate documents ONLY AFTER all information they contribute is durably
 *       persisted on the survivor.
 *    c. Finalizes `bboxKey` on the survivor if deferred in step (a).
 * 3. Syncs final `MaterialVisualOccurrence` indexes, creating the 4-key unique index
 *    `{ materialId: 1, materialVisualAssetId: 1, pageNumber: 1, bboxKey: 1 }`.
 *
 * Never modifies or deletes `MaterialVisualAsset` records or physical files on disk.
 * Safe to run repeatedly; subsequent runs are a strict no-op.
 */
export async function migrateVisualOccurrenceIdentity(): Promise<VisualOccurrenceMigrationReport> {
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error('MongoDB connection is not initialized');
  }

  const existingCollections = await db
    .listCollections({ name: COLLECTION_NAME })
    .toArray();

  if (existingCollections.length === 0) {
    await MaterialVisualOccurrence.syncIndexes();
    const finalIndexes = await db.collection(COLLECTION_NAME).indexes();
    return {
      collectionExisted: false,
      droppedIndexes: [],
      groupsConsolidated: 0,
      duplicateDocsRemoved: 0,
      docsNormalized: 0,
      finalIndexNames: finalIndexes
        .map((idx) => idx.name)
        .filter((name): name is string => typeof name === 'string'),
    };
  }

  const collection = db.collection<RawOccurrenceDoc>(COLLECTION_NAME);
  const droppedIndexes: string[] = [];

  // 1) Explicitly remove the legacy 5-key unique index if present
  const existingIndexes = await collection.indexes();
  for (const idx of existingIndexes) {
    if (
      idx.name &&
      isLegacyOccurrenceUniqueIndex(idx.key as Record<string, unknown>)
    ) {
      await collection.dropIndex(idx.name);
      droppedIndexes.push(idx.name);
    }
  }

  // 2) Load occurrences in deterministic order and group by (materialId, assetId, pageNumber)
  const allDocs = await collection
    .find({})
    .sort({
      materialId: 1,
      materialVisualAssetId: 1,
      pageNumber: 1,
      createdAt: 1,
      _id: 1,
    })
    .toArray();

  const buckets = new Map<string, RawOccurrenceDoc[]>();
  for (const doc of allDocs) {
    const bucketKey = `${String(doc.materialId)}::${String(doc.materialVisualAssetId)}::${doc.pageNumber}`;
    const list = buckets.get(bucketKey);
    if (list) {
      list.push(doc);
    } else {
      buckets.set(bucketKey, [doc]);
    }
  }

  let groupsConsolidated = 0;
  let duplicateDocsRemoved = 0;
  let docsNormalized = 0;

  for (const bucketDocs of buckets.values()) {
    const clusters: RawOccurrenceDoc[][] = [];

    for (const doc of bucketDocs) {
      const docBbox = doc.bbox ?? null;
      const docKey = buildOccurrenceBboxKey(docBbox);

      const matchingCluster = clusters.find((cluster) => {
        const anchorBbox = cluster[0].bbox ?? null;
        return (
          buildOccurrenceBboxKey(anchorBbox) === docKey ||
          areOccurrenceBboxesEquivalent(anchorBbox, docBbox)
        );
      });

      if (matchingCluster) {
        matchingCluster.push(doc);
      } else {
        clusters.push([doc]);
      }
    }

    for (const cluster of clusters) {
      const keeper = cluster[0];
      const duplicates = cluster.slice(1);

      const observedMethods: VisualExtractionMethod[] = [];
      for (const doc of cluster) {
        if (Array.isArray(doc.extractionMethods)) {
          observedMethods.push(...doc.extractionMethods);
        }
        if (doc.extractionMethod) {
          observedMethods.push(doc.extractionMethod);
        }
      }

      const mergedMethods = sortExtractionMethods(observedMethods);
      const preferredMethod = pickPreferredExtractionMethod(mergedMethods);
      const preferredDoc =
        cluster.find((doc) => doc.extractionMethod === preferredMethod) ?? keeper;
      const nextAssetType = preferredDoc.assetType;

      // Preserve captions: prefer non-empty caption from preferred-method doc, else first non-empty in cluster
      const preferredCaption = normalizeCaption(preferredDoc.nearbyCaption);
      let nextCaption = preferredCaption;
      if (!nextCaption) {
        for (const doc of cluster) {
          const candidate = normalizeCaption(doc.nearbyCaption);
          if (candidate) {
            nextCaption = candidate;
            break;
          }
        }
      }

      const nextMaterialPageId =
        cluster.find((doc) => doc.materialPageId != null)?.materialPageId ?? null;
      const nextBboxKey = buildOccurrenceBboxKey(keeper.bbox ?? null);

      const currentCaption = normalizeCaption(keeper.nearbyCaption);
      const currentPageId = keeper.materialPageId ?? null;
      const pageIdChanged =
        String(currentPageId ?? '') !== String(nextMaterialPageId ?? '');

      const duplicateHoldsNextBboxKey =
        keeper.bboxKey !== nextBboxKey &&
        duplicates.some((doc) => doc.bboxKey === nextBboxKey);

      const provenanceNeedsUpdate =
        keeper.extractionMethod !== preferredMethod ||
        !methodsEqual(keeper.extractionMethods, mergedMethods) ||
        keeper.assetType !== nextAssetType ||
        currentCaption !== nextCaption ||
        pageIdChanged;
      const bboxKeyNeedsUpdate = keeper.bboxKey !== nextBboxKey;

      let keeperUpdated = false;

      // Step 2a: Persist all contributed provenance/caption/pageId to survivor BEFORE deleting duplicates.
      // Only defer `bboxKey` if a duplicate currently holds `nextBboxKey` (guards against E11000 if the
      // 4-key unique index already exists).
      if (provenanceNeedsUpdate || (bboxKeyNeedsUpdate && !duplicateHoldsNextBboxKey)) {
        const firstUpdateFields: Record<string, unknown> = {
          extractionMethod: preferredMethod,
          extractionMethods: mergedMethods,
          assetType: nextAssetType,
          materialPageId: nextMaterialPageId,
          nearbyCaption: nextCaption,
        };
        if (bboxKeyNeedsUpdate && !duplicateHoldsNextBboxKey) {
          firstUpdateFields.bboxKey = nextBboxKey;
        }
        await collection.updateOne(
          { _id: keeper._id },
          { $set: firstUpdateFields },
        );
        keeperUpdated = true;
      }

      // Step 2b: Only delete duplicates once all information they contribute is durably on the survivor.
      if (duplicates.length > 0) {
        await collection.deleteMany({
          _id: { $in: duplicates.map((doc) => doc._id) },
        });
        groupsConsolidated += 1;
        duplicateDocsRemoved += duplicates.length;
      }

      // Step 2c: Finalize normalized `bboxKey` on survivor if it was deferred in step 2a.
      if (bboxKeyNeedsUpdate && duplicateHoldsNextBboxKey) {
        await collection.updateOne(
          { _id: keeper._id },
          { $set: { bboxKey: nextBboxKey } },
        );
        keeperUpdated = true;
      }

      if (keeperUpdated) {
        docsNormalized += 1;
      }
    }
  }

  // 3) Sync schema indexes so the 4-key unique index is enforced cleanly
  await MaterialVisualOccurrence.syncIndexes();
  const finalIndexes = await collection.indexes();

  return {
    collectionExisted: true,
    droppedIndexes,
    groupsConsolidated,
    duplicateDocsRemoved,
    docsNormalized,
    finalIndexNames: finalIndexes
      .map((idx) => idx.name)
      .filter((name): name is string => typeof name === 'string'),
  };
}

/**
 * Connects with `autoIndex: false` so Mongoose cannot attempt to build the new
 * 4-key unique index before legacy duplicates are consolidated, runs the
 * migration (which explicitly calls `syncIndexes()` after consolidation), and
 * disconnects cleanly.
 */
export async function runVisualOccurrenceMigrationCli(
  options: Omit<ConnectDatabaseOptions, 'autoIndex'> = {},
): Promise<VisualOccurrenceMigrationReport> {
  await connectDatabase({
    ...options,
    autoIndex: false,
  });
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Failed to connect to MongoDB for visual occurrence migration');
  }

  try {
    const report = await migrateVisualOccurrenceIdentity();
    logger.info(
      `Visual occurrence identity migration completed: ${JSON.stringify(report)}`,
    );
    return report;
  } finally {
    await disconnectDatabase();
  }
}

const isDirectExecution =
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectExecution) {
  runVisualOccurrenceMigrationCli().catch((error) => {
    logger.error('Visual occurrence identity migration failed', error);
    process.exitCode = 1;
  });
}
