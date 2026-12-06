import { Readable } from 'node:stream';
import { Types, type HydratedDocument } from 'mongoose';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Material, type IMaterial } from '../src/models/material.model.js';
import { MaterialPage } from '../src/models/materialPage.model.js';
import { MaterialVisualAsset } from '../src/models/materialVisualAsset.model.js';
import {
  MaterialVisualOccurrence,
  areOccurrenceBboxesEquivalent,
  buildOccurrenceBboxKey,
} from '../src/models/materialVisualOccurrence.model.js';
import {
  PdfVisualDetector,
  extractNearbyCaption,
  normalizePdfBounds,
} from '../src/services/extraction/pdfVisualDetector.js';
import { PdfVisualExtractionService } from '../src/services/extraction/pdfVisualExtraction.service.js';
import {
  VisualExtractionError,
  type PdfVisualDetectorInterface,
  type VisualExtractionLimits,
} from '../src/services/extraction/visualExtraction.types.js';
import type { MaterialStorage } from '../src/services/storage/storage.interface.js';
import type { VisualAssetStorage } from '../src/services/storage/visualAssetStorage.interface.js';
import { buildSyntheticVisualPdf } from './helpers/visualPdfFixture.js';

const USER_ID = '507f1f77bcf86cd799439011';
const MATERIAL_ID = '507f1f77bcf86cd799439099';
const PAGE_1_ID = new Types.ObjectId('507f1f77bcf86cd799439301');
const PAGE_2_ID = new Types.ObjectId('507f1f77bcf86cd799439302');
const PAGE_3_ID = new Types.ObjectId('507f1f77bcf86cd799439303');

function makeLimits(
  overrides: Partial<VisualExtractionLimits> = {},
): VisualExtractionLimits {
  return {
    maxFileSizeBytes: 10 * 1024 * 1024,
    maxPages: 20,
    maxDimensionPx: 1200,
    maxAssetBytes: 5 * 1024 * 1024,
    maxTotalBytesPerMaterial: 25 * 1024 * 1024,
    renderDpi: 150,
    outputFormat: 'png',
    ...overrides,
  };
}

function makeMaterialDoc(overrides: Partial<IMaterial> = {}) {
  const now = new Date('2026-12-05T00:00:00.000Z');
  return {
    _id: new Types.ObjectId(MATERIAL_ID),
    userId: new Types.ObjectId(USER_ID),
    originalFileName: 'diagrams.pdf',
    storageKey: 'stored.pdf',
    mimeType: 'application/pdf',
    sizeBytes: 4096,
    status: overrides.status ?? 'ready',
    pageCount: overrides.pageCount ?? 3,
    visualExtractionStatus: overrides.visualExtractionStatus ?? 'idle',
    visualAssetCount: overrides.visualAssetCount ?? null,
    visualExtractedAt: overrides.visualExtractedAt ?? null,
    visualExtractionErrorCode: overrides.visualExtractionErrorCode ?? null,
    createdAt: now,
    updatedAt: now,
  } as unknown as HydratedDocument<IMaterial>;
}

function makeInMemoryPdfStorage(pdfBuffer: Buffer): MaterialStorage {
  return {
    saveFromTempFile: vi.fn(),
    openReadStream: vi.fn().mockResolvedValue(Readable.from(pdfBuffer)),
    delete: vi.fn().mockResolvedValue(undefined),
    exists: vi.fn().mockResolvedValue(true),
  };
}

function makeInMemoryVisualStorage(): {
  storage: VisualAssetStorage;
  files: Map<string, Buffer>;
} {
  const files = new Map<string, Buffer>();
  return {
    files,
    storage: {
      saveBuffer: vi.fn(async (buf, key) => {
        files.set(key, Buffer.from(buf));
      }),
      openReadStream: vi.fn(async (key) => {
        const data = files.get(key);
        if (!data) throw new Error('missing');
        return Readable.from(data);
      }),
      delete: vi.fn(async (key) => {
        files.delete(key);
      }),
      deleteMany: vi.fn(async (keys) => {
        for (const k of keys) files.delete(k);
      }),
      exists: vi.fn(async (key) => files.has(key)),
    },
  };
}

describe('PdfVisualDetector & PdfVisualExtractionService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('normalizes bottom-left PDF bounds into clamped top-left [0..1] coordinates and extracts captions', () => {
    const bbox = normalizePdfBounds({ x: 153, y: 396, width: 306, height: 198 }, 612, 792);
    expect(bbox).toEqual({
      x: 0.25,
      y: 0.25,
      width: 0.5,
      height: 0.25,
    });

    const caption = extractNearbyCaption(
      [
        {
          str: 'Figure 1: Active recall consolidation loop',
          x: 153,
          y: 372,
          width: 250,
          height: 12,
          fontSize: 12,
          fontFamily: 'Helvetica',
          dir: 'ltr',
          hasEOL: true,
        },
        {
          str: 'Unrelated header at top of page',
          x: 72,
          y: 760,
          width: 200,
          height: 10,
          fontSize: 10,
          fontFamily: 'Helvetica',
          dir: 'ltr',
          hasEOL: true,
        },
      ],
      bbox,
      612,
      792,
    );
    expect(caption).toBe('Figure 1: Active recall consolidation loop');
  });

  it('detects embedded raster images, vector diagram regions, full-page fallbacks, and skips pure prose pages', async () => {
    const pdf = buildSyntheticVisualPdf([
      {
        kind: 'embedded_image',
        caption: 'Figure 1: Memory Storage Hierarchy',
        imgWidth: 96,
        imgHeight: 72,
      },
      {
        kind: 'vector_diagram',
        caption: 'Diagram 2: Signal Relay Paths',
        bodyText: 'Section 2 Diagram Overview',
      },
      {
        kind: 'text_only',
        lines: ['Page 3 has prose only with no embedded images or vector figures.'],
      },
      {
        kind: 'dense_vector_fallback',
        caption: 'Fig 4 Grid',
      },
    ]);

    const detector = new PdfVisualDetector();
    const res = await detector.detectFromPdfBytes(
      new Uint8Array(pdf),
      makeLimits({ maxDimensionPx: 640 }),
    );

    expect(res.totalPdfPages).toBe(4);
    expect(res.inspectedPages).toBe(4);
    expect(res.failedPages).toHaveLength(0);

    // Page 1: embedded image + caption
    const p1 = res.pageResults[0];
    expect(p1.candidates.some((c) => c.assetType === 'embedded_image')).toBe(true);
    const emb = p1.candidates.find((c) => c.assetType === 'embedded_image')!;
    expect(emb.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(emb.nearbyCaption).toContain('Figure 1');

    // Page 2: vector diagram crop
    const p2 = res.pageResults[1];
    expect(p2.candidates.some((c) => c.assetType === 'vector_region')).toBe(true);
    const vec = p2.candidates.find((c) => c.assetType === 'vector_region')!;
    expect(vec.extractionMethod).toBe('pdf_vector_cluster_crop');
    expect(vec.width).toBeGreaterThan(20);
    expect(vec.height).toBeGreaterThan(20);

    // Page 3: pure prose -> zero visual candidates
    expect(res.pageResults[2].candidates).toHaveLength(0);

    // Page 4: dense unsegmentable vectors on low-text page -> full_page_fallback
    const p4 = res.pageResults[3];
    expect(p4.candidates.some((c) => c.assetType === 'full_page_fallback')).toBe(true);
    const fallback = p4.candidates.find((c) => c.assetType === 'full_page_fallback')!;
    expect(fallback.width).toBeLessThanOrEqual(640);
    expect(fallback.height).toBeLessThanOrEqual(640);
  }, 15_000);

  it('rejects malformed PDFs and respects page limits cleanly', async () => {
    const detector = new PdfVisualDetector();
    await expect(
      detector.detectFromPdfBytes(
        Uint8Array.from(Buffer.from('definitely not a valid pdf')),
        makeLimits(),
      ),
    ).rejects.toMatchObject({
      code: 'INVALID_PDF',
      statusCode: 422,
    });

    const multiPagePdf = buildSyntheticVisualPdf([
      { kind: 'embedded_image', rgbFill: [10, 20, 30] },
      { kind: 'embedded_image', rgbFill: [50, 90, 140] },
    ]);
    const capped = await detector.detectFromPdfBytes(
      new Uint8Array(multiPagePdf),
      makeLimits({ maxPages: 1 }),
    );
    expect(capped.totalPdfPages).toBe(2);
    expect(capped.inspectedPages).toBe(1);
    expect(capped.limitReached).toBe(true);
  });

  it('stores deduplicated physical files once per contentHash, preserves all page occurrences, enforces total byte caps, and supports idempotent partial reruns', async () => {
    const samplePng = await sharp({
      create: {
        width: 48,
        height: 48,
        channels: 3,
        background: { r: 20, g: 120, b: 190 },
      },
    })
      .png()
      .toBuffer();

    const sameHash = 'a'.repeat(64);
    const secondHash = 'b'.repeat(64);
    const bigHash = 'c'.repeat(64);

    const mockDetector: PdfVisualDetectorInterface = {
      detectFromPdfBytes: vi.fn().mockResolvedValue({
        totalPdfPages: 3,
        inspectedPages: 3,
        failedPages: [],
        limitReached: false,
        warnings: [],
        pageResults: [
          {
            pageNumber: 1,
            skippedDueToLimit: 0,
            warnings: [],
            candidates: [
              {
                assetType: 'embedded_image',
                extractionMethod: 'unpdf_extract_images',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 48,
                height: 48,
                sizeBytes: 300,
                contentHash: sameHash,
                bbox: { x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
                nearbyCaption: 'Fig 1: Initial diagram',
              },
            ],
          },
          {
            pageNumber: 2,
            skippedDueToLimit: 0,
            warnings: [],
            candidates: [
              // Identical image bytes on page 2 -> reuses physical file, keeps distinct occurrence
              {
                assetType: 'embedded_image',
                extractionMethod: 'unpdf_extract_images',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 48,
                height: 48,
                sizeBytes: 300,
                contentHash: sameHash,
                bbox: { x: 0.45, y: 0.5, width: 0.3, height: 0.3 },
                nearbyCaption: 'Fig 1 (revisited on page 2)',
              },
              {
                assetType: 'vector_region',
                extractionMethod: 'pdf_vector_cluster_crop',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 48,
                height: 48,
                sizeBytes: 400,
                contentHash: secondHash,
                bbox: { x: 0.2, y: 0.2, width: 0.4, height: 0.4 },
                nearbyCaption: 'Diagram 2',
              },
            ],
          },
          {
            pageNumber: 3,
            skippedDueToLimit: 0,
            warnings: [],
            candidates: [
              // Exceeds remaining 800-byte total ceiling
              {
                assetType: 'full_page_fallback',
                extractionMethod: 'pdf_full_page_render',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 48,
                height: 48,
                sizeBytes: 500,
                contentHash: bigHash,
                bbox: { x: 0, y: 0, width: 1, height: 1 },
                nearbyCaption: null,
              },
            ],
          },
        ],
      }),
    };

    const { storage: visualStorage, files } = makeInMemoryVisualStorage();
    const service = new PdfVisualExtractionService(
      makeInMemoryPdfStorage(Buffer.from('%PDF-1.4')),
      visualStorage,
      mockDetector,
      () => makeLimits({ maxTotalBytesPerMaterial: 800 }),
    );

    const storedAssetDocs: Array<Record<string, unknown>> = [];
    const storedOccurrenceDocs: Array<Record<string, unknown>> = [];

    vi.spyOn(Material, 'findOne').mockResolvedValue(
      makeMaterialDoc({ visualExtractionStatus: 'idle' }),
    );
    vi.spyOn(MaterialVisualAsset, 'find').mockImplementation((() => ({
      sort: vi.fn().mockImplementation(async () => [...storedAssetDocs]),
    })) as never);
    vi.spyOn(MaterialVisualOccurrence, 'find').mockImplementation((() => ({
      sort: vi.fn().mockImplementation(async () =>
        [...storedOccurrenceDocs].sort(
          (a, b) => Number(a.pageNumber) - Number(b.pageNumber),
        ),
      ),
    })) as never);
    vi.spyOn(MaterialPage, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([
        { _id: PAGE_1_ID, pageNumber: 1 },
        { _id: PAGE_2_ID, pageNumber: 2 },
        { _id: PAGE_3_ID, pageNumber: 3 },
      ]),
    } as never);
    vi.spyOn(MaterialVisualAsset, 'create').mockImplementation((async (doc: unknown) => {
      const row = {
        ...(doc as object),
        _id: new Types.ObjectId(),
        createdAt: new Date('2026-12-05T00:00:00.000Z'),
      };
      storedAssetDocs.push(row);
      return row;
    }) as never);
    vi.spyOn(MaterialVisualOccurrence, 'create').mockImplementation((async (
      doc: unknown,
    ) => {
      const row = {
        ...(doc as object),
        _id: new Types.ObjectId(),
        createdAt: new Date('2026-12-05T00:00:00.000Z'),
      };
      storedOccurrenceDocs.push(row);
      return row;
    }) as never);
    const matUpdateSpy = vi
      .spyOn(Material, 'updateOne')
      .mockResolvedValue({ acknowledged: true, modifiedCount: 1 } as never);

    const report = await service.extractMaterialVisuals(USER_ID, MATERIAL_ID);

    expect(report.assetsCreated).toBe(2);
    expect(report.filesDeduplicated).toBe(1);
    expect(report.occurrencesCreated).toBe(3);
    expect(report.occurrencesReused).toBe(0);
    expect(report.occurrencesDeduplicated).toBe(0);
    expect(report.assetsSkippedLimit).toBe(1);
    expect(report.status).toBe('partial');
    expect(files.size).toBe(2);
    expect(storedAssetDocs).toHaveLength(2);
    expect(storedOccurrenceDocs).toHaveLength(3);

    const sharedAsset = report.assets.find((a) => a.contentHash === sameHash)!;
    expect(sharedAsset.occurrenceCount).toBe(2);
    expect(sharedAsset.occurrences).toMatchObject([
      {
        materialVisualAssetId: sharedAsset.id,
        pageNumber: 1,
        materialPageId: String(PAGE_1_ID),
        bbox: { x: 0.1, y: 0.1, width: 0.3, height: 0.3 },
        extractionMethod: 'unpdf_extract_images',
        extractionMethods: ['unpdf_extract_images'],
        nearbyCaption: 'Fig 1: Initial diagram',
      },
      {
        materialVisualAssetId: sharedAsset.id,
        pageNumber: 2,
        materialPageId: String(PAGE_2_ID),
        bbox: { x: 0.45, y: 0.5, width: 0.3, height: 0.3 },
        extractionMethod: 'unpdf_extract_images',
        extractionMethods: ['unpdf_extract_images'],
        nearbyCaption: 'Fig 1 (revisited on page 2)',
      },
    ]);

    expect(matUpdateSpy).toHaveBeenCalledWith(
      { _id: new Types.ObjectId(MATERIAL_ID), userId: USER_ID },
      {
        $set: expect.objectContaining({
          visualExtractionStatus: 'partial',
          visualExtractionErrorCode: 'VISUAL_LIMIT_EXCEEDED',
          visualAssetCount: 2,
        }),
      },
    );

    // Non-fast-path partial rerun: reuses both physical assets and all occurrences idempotently
    vi.spyOn(Material, 'findOne').mockResolvedValueOnce(
      makeMaterialDoc({ visualExtractionStatus: 'partial', visualAssetCount: 2 }),
    );
    const rerunReport = await service.extractMaterialVisuals(USER_ID, MATERIAL_ID);
    expect(rerunReport.reusedExisting).toBe(false);
    expect(rerunReport.assetsCreated).toBe(0);
    expect(rerunReport.assetsReused).toBe(2);
    expect(rerunReport.filesDeduplicated).toBe(1);
    expect(rerunReport.occurrencesCreated).toBe(0);
    expect(rerunReport.occurrencesReused).toBe(3);
    expect(rerunReport.occurrencesDeduplicated).toBe(0);
    expect(files.size).toBe(2);
    expect(storedAssetDocs).toHaveLength(2);
    expect(storedOccurrenceDocs).toHaveLength(3);
  });

  it('rolls back stored visual files, assets, and occurrences if persistence fails partway, and is idempotent when ready', async () => {
    const samplePng = await sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: 1, g: 2, b: 3 } },
    })
      .png()
      .toBuffer();

    const mockDetector: PdfVisualDetectorInterface = {
      detectFromPdfBytes: vi.fn().mockResolvedValue({
        totalPdfPages: 1,
        inspectedPages: 1,
        failedPages: [],
        limitReached: false,
        warnings: [],
        pageResults: [
          {
            pageNumber: 1,
            skippedDueToLimit: 0,
            warnings: [],
            candidates: [
              {
                assetType: 'embedded_image',
                extractionMethod: 'unpdf_extract_images',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 32,
                height: 32,
                sizeBytes: samplePng.length,
                contentHash: 'd'.repeat(64),
                bbox: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
                nearbyCaption: null,
              },
            ],
          },
        ],
      }),
    };

    const { storage: visualStorage, files } = makeInMemoryVisualStorage();
    const service = new PdfVisualExtractionService(
      makeInMemoryPdfStorage(Buffer.from('%PDF-1.4')),
      visualStorage,
      mockDetector,
      () => makeLimits(),
    );

    const createdAssetId = new Types.ObjectId();
    vi.spyOn(Material, 'findOne').mockResolvedValueOnce(makeMaterialDoc());
    vi.spyOn(MaterialVisualAsset, 'find').mockReturnValueOnce({
      sort: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(MaterialVisualOccurrence, 'find').mockReturnValueOnce({
      sort: vi.fn().mockResolvedValue([]),
    } as never);
    vi.spyOn(MaterialPage, 'find').mockReturnValueOnce({
      select: vi.fn().mockResolvedValue([{ _id: PAGE_1_ID, pageNumber: 1 }]),
    } as never);
    vi.spyOn(MaterialVisualAsset, 'create').mockResolvedValueOnce({
      _id: createdAssetId,
      materialId: new Types.ObjectId(MATERIAL_ID),
      userId: new Types.ObjectId(USER_ID),
      contentHash: 'd'.repeat(64),
      storageKey: 'rolled-back.png',
      mimeType: 'image/png',
      width: 32,
      height: 32,
      sizeBytes: samplePng.length,
      extractionStatus: 'ready',
      extractedAt: new Date('2026-12-05T00:00:00.000Z'),
      createdAt: new Date('2026-12-05T00:00:00.000Z'),
    } as never);
    vi.spyOn(MaterialVisualOccurrence, 'create').mockRejectedValueOnce(
      new Error('Simulated occurrence DB write error'),
    );
    const deleteAssetSpy = vi
      .spyOn(MaterialVisualAsset, 'deleteMany')
      .mockResolvedValue({ acknowledged: true, deletedCount: 1 } as never);
    const matUpdateSpy = vi
      .spyOn(Material, 'updateOne')
      .mockResolvedValue({ acknowledged: true, modifiedCount: 1 } as never);

    await expect(
      service.extractMaterialVisuals(USER_ID, MATERIAL_ID),
    ).rejects.toBeInstanceOf(VisualExtractionError);

    expect(files.size).toBe(0);
    expect(visualStorage.deleteMany).toHaveBeenCalledOnce();
    expect(deleteAssetSpy).toHaveBeenCalledWith({
      _id: { $in: [createdAssetId] },
      userId: USER_ID,
    });
    expect(matUpdateSpy).toHaveBeenCalledWith(
      expect.anything(),
      {
        $set: {
          visualExtractionStatus: 'failed',
          visualExtractionErrorCode: 'VISUAL_EXTRACTION_FAILED',
        },
      },
    );

    // Idempotent fast-path rerun when material already has visualExtractionStatus: 'ready'
    const existingAssetId = new Types.ObjectId();
    const bbox1 = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
    const bbox2 = { x: 0.2, y: 0.3, width: 0.5, height: 0.5 };
    vi.spyOn(Material, 'findOne').mockResolvedValueOnce(
      makeMaterialDoc({ visualExtractionStatus: 'ready', visualAssetCount: 1 }),
    );
    vi.spyOn(MaterialVisualAsset, 'find').mockReturnValueOnce({
      sort: vi.fn().mockResolvedValue([
        {
          _id: existingAssetId,
          materialId: new Types.ObjectId(MATERIAL_ID),
          userId: new Types.ObjectId(USER_ID),
          mimeType: 'image/png',
          storageKey: 'already.png',
          width: 32,
          height: 32,
          sizeBytes: samplePng.length,
          contentHash: 'd'.repeat(64),
          extractionStatus: 'ready',
          extractedAt: new Date('2026-12-05T00:00:00.000Z'),
          createdAt: new Date('2026-12-05T00:00:00.000Z'),
        },
      ]),
    } as never);
    vi.spyOn(MaterialVisualOccurrence, 'find').mockReturnValueOnce({
      sort: vi.fn().mockResolvedValue([
        {
          _id: new Types.ObjectId(),
          materialVisualAssetId: existingAssetId,
          materialId: new Types.ObjectId(MATERIAL_ID),
          userId: new Types.ObjectId(USER_ID),
          pageNumber: 1,
          materialPageId: PAGE_1_ID,
          assetType: 'embedded_image',
          bbox: bbox1,
          bboxKey: buildOccurrenceBboxKey(bbox1),
          extractionMethod: 'unpdf_extract_images',
          nearbyCaption: null,
          createdAt: new Date('2026-12-05T00:00:00.000Z'),
        },
        {
          _id: new Types.ObjectId(),
          materialVisualAssetId: existingAssetId,
          materialId: new Types.ObjectId(MATERIAL_ID),
          userId: new Types.ObjectId(USER_ID),
          pageNumber: 2,
          materialPageId: PAGE_2_ID,
          assetType: 'embedded_image',
          bbox: bbox2,
          bboxKey: buildOccurrenceBboxKey(bbox2),
          extractionMethod: 'unpdf_extract_images',
          nearbyCaption: 'Repeated figure',
          createdAt: new Date('2026-12-05T00:00:00.000Z'),
        },
      ]),
    } as never);

    const cachedReport = await service.extractMaterialVisuals(USER_ID, MATERIAL_ID);
    expect(cachedReport.reusedExisting).toBe(true);
    expect(cachedReport.assetsReused).toBe(1);
    expect(cachedReport.occurrencesReused).toBe(2);
    expect(cachedReport.occurrences).toHaveLength(2);
    expect(mockDetector.detectFromPdfBytes).toHaveBeenCalledTimes(1);
  });

  it('collapses cross-method detections at the same bbox (even with minor float jitter) while preserving distinct same-page bounding boxes', async () => {
    // Direct unit check on bbox stability & equivalence helpers
    expect(
      buildOccurrenceBboxKey({ x: 0.1004, y: 0.2003, width: 0.3002, height: 0.2498 }),
    ).toBe('0.100,0.200,0.300,0.250');
    expect(
      areOccurrenceBboxesEquivalent(
        { x: 0.10049, y: 0.2, width: 0.3, height: 0.25 },
        { x: 0.10051, y: 0.2, width: 0.3, height: 0.25 },
      ),
    ).toBe(true);
    expect(
      areOccurrenceBboxesEquivalent(
        { x: 0.1, y: 0.2, width: 0.3, height: 0.25 },
        { x: 0.55, y: 0.2, width: 0.3, height: 0.25 },
      ),
    ).toBe(false);

    const samplePng = await sharp({
      create: { width: 48, height: 48, channels: 3, background: { r: 80, g: 40, b: 160 } },
    })
      .png()
      .toBuffer();
    const sameHash = 'e'.repeat(64);

    const mockDetector: PdfVisualDetectorInterface = {
      detectFromPdfBytes: vi.fn().mockResolvedValue({
        totalPdfPages: 1,
        inspectedPages: 1,
        failedPages: [],
        limitReached: false,
        warnings: [],
        pageResults: [
          {
            pageNumber: 1,
            skippedDueToLimit: 0,
            warnings: [],
            candidates: [
              // 1) Lower-priority vector detection arrives first with slight float jitter & no caption
              {
                assetType: 'vector_region',
                extractionMethod: 'pdf_vector_cluster_crop',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 48,
                height: 48,
                sizeBytes: samplePng.length,
                contentHash: sameHash,
                bbox: { x: 0.1004, y: 0.2003, width: 0.3002, height: 0.2498 },
                nearbyCaption: null,
              },
              // 2) Higher-priority embedded raster detection at the same region on Page 1
              {
                assetType: 'embedded_image',
                extractionMethod: 'unpdf_extract_images',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 48,
                height: 48,
                sizeBytes: samplePng.length,
                contentHash: sameHash,
                bbox: { x: 0.1, y: 0.2, width: 0.3, height: 0.25 },
                nearbyCaption: 'Figure 1: Shared Diagram',
              },
              // 3) Legitimate second appearance of the same asset on Page 1 at a different bbox
              {
                assetType: 'embedded_image',
                extractionMethod: 'unpdf_extract_images',
                mimeType: 'image/png',
                buffer: samplePng,
                width: 48,
                height: 48,
                sizeBytes: samplePng.length,
                contentHash: sameHash,
                bbox: { x: 0.55, y: 0.2, width: 0.3, height: 0.25 },
                nearbyCaption: 'Figure 1b: Right Column Instance',
              },
            ],
          },
        ],
      }),
    };

    const { storage: visualStorage, files } = makeInMemoryVisualStorage();
    const service = new PdfVisualExtractionService(
      makeInMemoryPdfStorage(Buffer.from('%PDF-1.4')),
      visualStorage,
      mockDetector,
      () => makeLimits(),
    );

    const storedAssetDocs: Array<Record<string, unknown>> = [];
    const storedOccurrenceDocs: Array<Record<string, unknown>> = [];

    vi.spyOn(Material, 'findOne').mockResolvedValue(
      makeMaterialDoc({ pageCount: 1, visualExtractionStatus: 'idle' }),
    );
    vi.spyOn(MaterialPage, 'find').mockReturnValue({
      select: vi.fn().mockResolvedValue([{ _id: PAGE_1_ID, pageNumber: 1 }]),
    } as never);
    vi.spyOn(MaterialVisualAsset, 'find').mockImplementation((() => ({
      sort: vi.fn().mockImplementation(async () => [...storedAssetDocs]),
    })) as never);
    vi.spyOn(MaterialVisualOccurrence, 'find').mockImplementation((() => ({
      sort: vi.fn().mockImplementation(async () =>
        [...storedOccurrenceDocs].sort(
          (a, b) => Number(a.pageNumber) - Number(b.pageNumber),
        ),
      ),
    })) as never);
    vi.spyOn(MaterialVisualAsset, 'create').mockImplementation((async (doc: unknown) => {
      const row = {
        ...(doc as object),
        _id: new Types.ObjectId(),
        createdAt: new Date('2026-12-05T00:00:00.000Z'),
      };
      storedAssetDocs.push(row);
      return row;
    }) as never);
    vi.spyOn(MaterialVisualOccurrence, 'create').mockImplementation((async (
      doc: unknown,
    ) => {
      const row = {
        ...(doc as object),
        _id: new Types.ObjectId(),
        createdAt: new Date('2026-12-05T00:00:00.000Z'),
      };
      storedOccurrenceDocs.push(row);
      return row;
    }) as never);
    const occUpdateSpy = vi
      .spyOn(MaterialVisualOccurrence, 'updateOne')
      .mockResolvedValue({ acknowledged: true, modifiedCount: 1 } as never);
    vi.spyOn(Material, 'updateOne').mockResolvedValue({
      acknowledged: true,
      modifiedCount: 1,
    } as never);

    const report = await service.extractMaterialVisuals(USER_ID, MATERIAL_ID);

    expect(files.size).toBe(1);
    expect(storedAssetDocs).toHaveLength(1);
    expect(storedOccurrenceDocs).toHaveLength(2);
    expect(report.assetsCreated).toBe(1);
    expect(report.filesDeduplicated).toBe(2);
    expect(report.occurrencesCreated).toBe(2);
    expect(report.occurrencesDeduplicated).toBe(1);
    expect(report.occurrencesReused).toBe(0);
    expect(occUpdateSpy).toHaveBeenCalledOnce();

    expect(report.occurrences).toHaveLength(2);
    expect(report.occurrences[0]).toMatchObject({
      pageNumber: 1,
      assetType: 'embedded_image',
      extractionMethod: 'unpdf_extract_images',
      extractionMethods: ['unpdf_extract_images', 'pdf_vector_cluster_crop'],
      nearbyCaption: 'Figure 1: Shared Diagram',
    });
    expect(report.occurrences[1]).toMatchObject({
      pageNumber: 1,
      bbox: { x: 0.55, y: 0.2, width: 0.3, height: 0.25 },
      extractionMethod: 'unpdf_extract_images',
      extractionMethods: ['unpdf_extract_images'],
      nearbyCaption: 'Figure 1b: Right Column Instance',
    });

    // Idempotent partial-state rerun on same candidates creates 0 duplicates
    vi.spyOn(Material, 'findOne').mockResolvedValueOnce(
      makeMaterialDoc({ pageCount: 1, visualExtractionStatus: 'partial' }),
    );
    const rerun = await service.extractMaterialVisuals(USER_ID, MATERIAL_ID);
    expect(rerun.assetsCreated).toBe(0);
    expect(rerun.assetsReused).toBe(1);
    expect(rerun.occurrencesCreated).toBe(0);
    expect(rerun.occurrencesReused).toBe(2);
    expect(rerun.occurrencesDeduplicated).toBe(1);
    expect(storedOccurrenceDocs).toHaveLength(2);
  });
});
