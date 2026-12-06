import crypto from 'node:crypto';
import sharp from 'sharp';
import {
  extractImages,
  extractTextItems,
  getDocumentProxy,
  getResolvedPDFJS,
  inspectPages,
  renderPageAsImage,
  type Bounds,
  type StructuredTextItem,
} from 'unpdf';
import type {
  INormalizedVisualBbox,
  VisualAssetType,
  VisualExtractionMethod,
} from '../../models/materialVisualAsset.model.js';
import type { VisualAssetMimeType } from '../storage/visualAssetStorage.interface.js';
import {
  VisualExtractionError,
  type DetectedVisualCandidate,
  type PageVisualDetectionResult,
  type PdfVisualDetectorInterface,
  type VisualDetectionBatchResult,
  type VisualExtractionLimits,
} from './visualExtraction.types.js';

type Matrix2D = [number, number, number, number, number, number];

interface VectorPrimitiveBox {
  x: number;
  y: number;
  width: number;
  height: number;
  opWeight: number;
}

const IDENTITY_MATRIX: Matrix2D = [1, 0, 0, 1, 0, 0];
const MIN_EMBEDDED_DIMENSION_PX = 24;
const MIN_EMBEDDED_AREA_RATIO = 0.004;
const LOW_TEXT_CHAR_THRESHOLD = 80;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, Math.round(value * 10000) / 10000));
}

/**
 * Converts a PDF user-space bounding box (origin at bottom-left) into a
 * normalized top-left [0..1] bounding box.
 */
export function normalizePdfBounds(
  bounds: Bounds,
  pageWidth: number,
  pageHeight: number,
): INormalizedVisualBbox | null {
  if (
    !Number.isFinite(pageWidth) ||
    !Number.isFinite(pageHeight) ||
    pageWidth <= 0 ||
    pageHeight <= 0
  ) {
    return null;
  }

  const left = clamp01(bounds.x / pageWidth);
  const right = clamp01((bounds.x + bounds.width) / pageWidth);
  const top = clamp01((pageHeight - (bounds.y + bounds.height)) / pageHeight);
  const bottom = clamp01((pageHeight - bounds.y) / pageHeight);

  const width = clamp01(right - left);
  const height = clamp01(bottom - top);
  if (width <= 0 || height <= 0) {
    return null;
  }

  return { x: left, y: top, width, height };
}

export function computeNormalizedBboxIoU(
  a: INormalizedVisualBbox | null,
  b: INormalizedVisualBbox | null,
): number {
  if (!a || !b) {
    return 0;
  }
  const ix1 = Math.max(a.x, b.x);
  const iy1 = Math.max(a.y, b.y);
  const ix2 = Math.min(a.x + a.width, b.x + b.width);
  const iy2 = Math.min(a.y + a.height, b.y + b.height);

  const iw = Math.max(0, ix2 - ix1);
  const ih = Math.max(0, iy2 - iy1);
  const intersection = iw * ih;
  if (intersection <= 0) {
    return 0;
  }
  const union = a.width * a.height + b.width * b.height - intersection;
  return union > 0 ? intersection / union : 0;
}

function multiplyMatrices(m1: Matrix2D, m2: Matrix2D): Matrix2D {
  return [
    m1[0] * m2[0] + m1[2] * m2[1],
    m1[1] * m2[0] + m1[3] * m2[1],
    m1[0] * m2[2] + m1[2] * m2[3],
    m1[1] * m2[2] + m1[3] * m2[3],
    m1[0] * m2[4] + m1[2] * m2[5] + m1[4],
    m1[1] * m2[4] + m1[3] * m2[5] + m1[5],
  ];
}

function transformRectByMatrix(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  m: Matrix2D,
): Bounds {
  const corners = [
    [minX, minY],
    [maxX, minY],
    [minX, maxY],
    [maxX, maxY],
  ].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);

  const xs = corners.map((c) => c[0]);
  const ys = corners.map((c) => c[1]);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const bottom = Math.min(...ys);
  const top = Math.max(...ys);

  return {
    x: left,
    y: bottom,
    width: Math.max(0, right - left),
    height: Math.max(0, top - bottom),
  };
}

function boxesCloseOrOverlap(
  a: VectorPrimitiveBox,
  b: VectorPrimitiveBox,
  paddingX: number,
  paddingY: number,
): boolean {
  return !(
    a.x + a.width + paddingX < b.x ||
    b.x + b.width + paddingX < a.x ||
    a.y + a.height + paddingY < b.y ||
    b.y + b.height + paddingY < a.y
  );
}

/**
 * Deterministic CTM-aware vector-path clustering from a PDF.js operator list.
 * Filters decorative borders, full-page backgrounds, and hairline rules while
 * grouping nearby drawing primitives into padded region candidates.
 */
export function detectVectorClusters(
  opList: { fnArray: number[]; argsArray: unknown[] },
  ops: Record<string, number>,
  pageWidth: number,
  pageHeight: number,
): { clusters: Bounds[]; primitiveCount: number; denseUnsegmentable: boolean } {
  const ctmStack: Matrix2D[] = [];
  let ctm: Matrix2D = [...IDENTITY_MATRIX];
  const primitives: VectorPrimitiveBox[] = [];
  const pageArea = Math.max(1, pageWidth * pageHeight);

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i];

    if (fn === ops.save) {
      ctmStack.push([...ctm] as Matrix2D);
      continue;
    }
    if (fn === ops.restore) {
      ctm = ctmStack.pop() ?? [...IDENTITY_MATRIX];
      continue;
    }
    if (fn === ops.transform && Array.isArray(args) && args.length >= 6) {
      const m2: Matrix2D = [
        Number(args[0]) || 0,
        Number(args[1]) || 0,
        Number(args[2]) || 0,
        Number(args[3]) || 0,
        Number(args[4]) || 0,
        Number(args[5]) || 0,
      ];
      ctm = multiplyMatrices(ctm, m2);
      continue;
    }

    if (fn === ops.constructPath && Array.isArray(args)) {
      const boundsTuple = args[2] as ArrayLike<number> | null | undefined;
      if (
        !boundsTuple ||
        typeof boundsTuple.length !== 'number' ||
        boundsTuple.length < 4
      ) {
        continue;
      }
      const minX = Number(boundsTuple[0]);
      const minY = Number(boundsTuple[1]);
      const maxX = Number(boundsTuple[2]);
      const maxY = Number(boundsTuple[3]);
      if (
        !Number.isFinite(minX) ||
        !Number.isFinite(minY) ||
        !Number.isFinite(maxX) ||
        !Number.isFinite(maxY)
      ) {
        continue;
      }

      const rect = transformRectByMatrix(minX, minY, maxX, maxY, ctm);
      const areaRatio = (rect.width * rect.height) / pageArea;
      const minSide = Math.min(rect.width, rect.height);
      const maxSide = Math.max(rect.width, rect.height);

      // Skip full-page background fills/frames and tiny specks or thin divider lines
      if (areaRatio >= 0.9) {
        continue;
      }
      if (maxSide < 18) {
        continue;
      }
      if (minSide < 6 && maxSide / Math.max(1, minSide) > 14) {
        continue;
      }

      const subOps = args[1] as ArrayLike<ArrayLike<number>> | undefined;
      const coordLen = subOps?.[0]?.length ?? 1;
      primitives.push({
        ...rect,
        opWeight: Math.max(1, Math.floor(coordLen / 5)),
      });
    }
  }

  if (primitives.length === 0) {
    return { clusters: [], primitiveCount: 0, denseUnsegmentable: false };
  }

  const paddingX = Math.max(16, pageWidth * 0.035);
  const paddingY = Math.max(16, pageHeight * 0.035);

  const merged: VectorPrimitiveBox[] = [];
  for (const prim of primitives) {
    let absorbed = false;
    for (let i = 0; i < merged.length; i++) {
      if (boxesCloseOrOverlap(merged[i], prim, paddingX, paddingY)) {
        const left = Math.min(merged[i].x, prim.x);
        const bottom = Math.min(merged[i].y, prim.y);
        const right = Math.max(merged[i].x + merged[i].width, prim.x + prim.width);
        const top = Math.max(merged[i].y + merged[i].height, prim.y + prim.height);
        merged[i] = {
          x: left,
          y: bottom,
          width: right - left,
          height: top - bottom,
          opWeight: merged[i].opWeight + prim.opWeight,
        };
        absorbed = true;
        break;
      }
    }
    if (!absorbed) {
      merged.push({ ...prim });
    }
  }

  // Filter final clusters to meaningful visual diagram regions (>= 1.5% page area, non-trivial complexity)
  const clusters: Bounds[] = [];
  for (const box of merged) {
    const areaRatio = (box.width * box.height) / pageArea;
    if (
      box.width >= 36 &&
      box.height >= 24 &&
      areaRatio >= 0.015 &&
      box.opWeight >= 2
    ) {
      const margin = 8;
      const x = Math.max(0, box.x - margin);
      const y = Math.max(0, box.y - margin);
      const maxWidth = Math.max(0, pageWidth - x);
      const maxHeight = Math.max(0, pageHeight - y);
      clusters.push({
        x,
        y,
        width: Math.min(maxWidth, box.width + margin * 2),
        height: Math.min(maxHeight, box.height + margin * 2),
      });
    }
  }

  const totalCoveredArea = clusters.reduce(
    (sum, c) => sum + c.width * c.height,
    0,
  );
  const totalOpWeight = primitives.reduce((sum, p) => sum + p.opWeight, 0);
  const denseUnsegmentable =
    (primitives.length >= 25 || totalOpWeight >= 20) &&
    (clusters.length === 0 || totalCoveredArea / pageArea > 0.6);

  return {
    clusters,
    primitiveCount: primitives.length,
    denseUnsegmentable,
  };
}

/**
 * Finds deterministic nearby caption/title text immediately above or below a
 * candidate visual region on the same page.
 */
export function extractNearbyCaption(
  textItems: StructuredTextItem[],
  bbox: INormalizedVisualBbox | null,
  pageWidth: number,
  pageHeight: number,
): string | null {
  if (
    textItems.length === 0 ||
    pageWidth <= 0 ||
    pageHeight <= 0
  ) {
    return null;
  }

  const captionRegex = /^(figure|fig\.?|diagram|chart|table|exhibit)\b/i;

  if (!bbox) {
    const captionLine = textItems.find((item) =>
      captionRegex.test(item.str.trim()),
    );
    return captionLine ? captionLine.str.trim().slice(0, 500) : null;
  }

  const candidateStrings: string[] = [];
  for (const item of textItems) {
    const text = item.str.trim();
    if (!text) {
      continue;
    }

    const itemNorm = normalizePdfBounds(
      {
        x: item.x,
        y: item.y,
        width: Math.max(item.width, 8),
        height: Math.max(item.height, 8),
      },
      pageWidth,
      pageHeight,
    );
    if (!itemNorm) {
      continue;
    }

    const horizontalOverlap =
      itemNorm.x <= bbox.x + bbox.width + 0.12 &&
      itemNorm.x + itemNorm.width >= bbox.x - 0.12;
    const nearBelow =
      itemNorm.y >= bbox.y + bbox.height - 0.02 &&
      itemNorm.y <= bbox.y + bbox.height + 0.1;
    const nearAbove =
      itemNorm.y + itemNorm.height <= bbox.y + 0.02 &&
      itemNorm.y + itemNorm.height >= bbox.y - 0.08;

    if (horizontalOverlap && (nearBelow || (nearAbove && captionRegex.test(text)))) {
      candidateStrings.push(text);
    }
  }

  if (candidateStrings.length === 0) {
    return null;
  }

  const joined = candidateStrings.join(' ').replace(/\s+/g, ' ').trim();
  return joined ? joined.slice(0, 500) : null;
}

async function normalizeAndEncodeImage(
  inputBuffer: Buffer,
  limits: VisualExtractionLimits,
): Promise<{
  buffer: Buffer;
  width: number;
  height: number;
  sizeBytes: number;
  mimeType: VisualAssetMimeType;
  contentHash: string;
}> {
  const mimeType: VisualAssetMimeType =
    limits.outputFormat === 'webp' ? 'image/webp' : 'image/png';

  const pipeline = sharp(inputBuffer).resize({
    width: limits.maxDimensionPx,
    height: limits.maxDimensionPx,
    fit: 'inside',
    withoutEnlargement: true,
  });

  const output =
    limits.outputFormat === 'webp'
      ? await pipeline.webp({ quality: 88 }).toBuffer({ resolveWithObject: true })
      : await pipeline.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true });

  const width = output.info.width;
  const height = output.info.height;
  const sizeBytes = output.data.length;
  const contentHash = crypto
    .createHash('sha256')
    .update(output.data)
    .digest('hex');

  return {
    buffer: output.data,
    width,
    height,
    sizeBytes,
    mimeType,
    contentHash,
  };
}

function classifyLoadError(error: unknown): VisualExtractionError {
  if (error instanceof VisualExtractionError) {
    return error;
  }
  const message =
    error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  const name = error instanceof Error ? error.name : '';

  if (
    name === 'PasswordException' ||
    message.includes('password') ||
    message.includes('encrypted')
  ) {
    return new VisualExtractionError(
      'PASSWORD_PROTECTED',
      422,
      'Password-protected PDFs are not supported for visual extraction',
    );
  }

  if (
    name === 'InvalidPDFException' ||
    message.includes('invalid pdf') ||
    message.includes('formaterror') ||
    message.includes('xref')
  ) {
    return new VisualExtractionError(
      'INVALID_PDF',
      422,
      'PDF file is corrupt or malformed',
    );
  }

  return new VisualExtractionError(
    'VISUAL_EXTRACTION_FAILED',
    500,
    'Failed to inspect PDF for visual extraction',
  );
}

/**
 * Deterministic local PDF visual extractor reusing `unpdf`, `@napi-rs/canvas`,
 * and `sharp`. Extracts embedded raster images, detects vector diagram clusters
 * to crop from page renders, and preserves full-page fallback renders for
 * low-text or dense unsegmentable pages.
 */
export class PdfVisualDetector implements PdfVisualDetectorInterface {
  async detectFromPdfBytes(
    pdfBytes: Uint8Array,
    limits: VisualExtractionLimits,
    signal?: AbortSignal,
  ): Promise<VisualDetectionBatchResult> {
    if (signal?.aborted) {
      throw new VisualExtractionError(
        'VISUAL_EXTRACTION_FAILED',
        500,
        'Visual extraction was cancelled',
      );
    }

    let document: Awaited<ReturnType<typeof getDocumentProxy>>;
    try {
      document = await getDocumentProxy(new Uint8Array(pdfBytes));
    } catch (error) {
      throw classifyLoadError(error);
    }

    const warnings: string[] = [];
    const failedPages: Array<{ pageNumber: number; reason: string }> = [];
    const pageResults: PageVisualDetectionResult[] = [];
    let limitReached = false;

    try {
      const totalPdfPages = document.numPages;
      if (totalPdfPages <= 0) {
        throw new VisualExtractionError(
          'INVALID_PDF',
          422,
          'PDF contains no pages',
        );
      }

      const pagesToInspect = Math.min(totalPdfPages, limits.maxPages);
      if (totalPdfPages > limits.maxPages) {
        limitReached = true;
        warnings.push(
          `Inspected first ${limits.maxPages} of ${totalPdfPages} pages due to page limit`,
        );
      }

      let pageInspections: Awaited<ReturnType<typeof inspectPages>>['pages'] = [];
      let textItemsByPage: StructuredTextItem[][] = [];

      try {
        const [inspected, extractedTextItems] = await Promise.all([
          inspectPages(document),
          extractTextItems(document),
        ]);
        pageInspections = inspected.pages;
        textItemsByPage = extractedTextItems.items;
      } catch {
        // Continue per-page inspection using direct page text metrics if global inspection fails.
      }

      const pdfjs = await getResolvedPDFJS();
      const ops = pdfjs.OPS as unknown as Record<string, number>;

      for (let pageNumber = 1; pageNumber <= pagesToInspect; pageNumber++) {
        if (signal?.aborted) {
          throw new VisualExtractionError(
            'VISUAL_EXTRACTION_FAILED',
            500,
            'Visual extraction was cancelled',
          );
        }

        const pageWarnings: string[] = [];
        const pageCandidates: DetectedVisualCandidate[] = [];
        let skippedDueToLimit = 0;

        try {
          const page = await document.getPage(pageNumber);
          const viewport = page.getViewport({ scale: 1 });
          const pageWidth = viewport.width || 612;
          const pageHeight = viewport.height || 792;
          const pageArea = pageWidth * pageHeight;
          const textItems = textItemsByPage[pageNumber - 1] ?? [];
          const inspectedTextLen =
            pageInspections[pageNumber - 1]?.textLength ??
            textItems.reduce((sum, item) => sum + item.str.trim().length, 0);

          // 1) Embedded raster images via unpdf
          const embedded = await extractImages(document, pageNumber, {
            format: 'png',
          });
          const embeddedBboxes: INormalizedVisualBbox[] = [];

          for (const img of embedded) {
            if (
              img.width < MIN_EMBEDDED_DIMENSION_PX ||
              img.height < MIN_EMBEDDED_DIMENSION_PX
            ) {
              continue;
            }
            const normBbox = normalizePdfBounds(img.bounds, pageWidth, pageHeight);
            const coverageRatio = normBbox ? normBbox.width * normBbox.height : 0;
            if (coverageRatio > 0 && coverageRatio < MIN_EMBEDDED_AREA_RATIO && img.width * img.height < 2500) {
              continue;
            }

            const encoded = await normalizeAndEncodeImage(
              Buffer.from(img.data),
              limits,
            );
            if (encoded.sizeBytes > limits.maxAssetBytes) {
              skippedDueToLimit += 1;
              pageWarnings.push(
                `Page ${pageNumber}: skipped oversized embedded image (${encoded.sizeBytes} bytes)`,
              );
              continue;
            }

            if (normBbox) {
              embeddedBboxes.push(normBbox);
            }

            pageCandidates.push({
              assetType: 'embedded_image',
              extractionMethod: 'unpdf_extract_images',
              mimeType: encoded.mimeType,
              buffer: encoded.buffer,
              width: encoded.width,
              height: encoded.height,
              sizeBytes: encoded.sizeBytes,
              contentHash: encoded.contentHash,
              bbox: normBbox,
              nearbyCaption: extractNearbyCaption(
                textItems,
                normBbox,
                pageWidth,
                pageHeight,
              ),
            });
          }

          // 2) Vector region candidate detection
          const opList = await page.getOperatorList();
          const vectorAnalysis = detectVectorClusters(
            opList as { fnArray: number[]; argsArray: unknown[] },
            ops,
            pageWidth,
            pageHeight,
          );

          const distinctVectorClusters = vectorAnalysis.clusters.filter(
            (cluster) => {
              const clusterNorm = normalizePdfBounds(
                cluster,
                pageWidth,
                pageHeight,
              );
              if (!clusterNorm) {
                return false;
              }
              return !embeddedBboxes.some(
                (emb) => computeNormalizedBboxIoU(emb, clusterNorm) >= 0.65,
              );
            },
          );

          const hasLargeExtractedAsset = pageCandidates.some(
            (c) => c.bbox !== null && c.bbox.width * c.bbox.height >= 0.6,
          );
          const isLowTextVisualCandidate =
            inspectedTextLen < LOW_TEXT_CHAR_THRESHOLD &&
            (embedded.length > 0 || vectorAnalysis.primitiveCount >= 2);
          const needsFullPageFallback =
            !hasLargeExtractedAsset &&
            (vectorAnalysis.denseUnsegmentable ||
              (isLowTextVisualCandidate &&
                pageCandidates.length === 0 &&
                distinctVectorClusters.length === 0));

          // Render page on demand (at most once) when cropping vector regions or capturing full-page fallback
          if (distinctVectorClusters.length > 0 || needsFullPageFallback) {
            const scale = limits.renderDpi / 72;
            const renderedBytes = await renderPageAsImage(
              document,
              pageNumber,
              {
                canvasImport: () => import('@napi-rs/canvas'),
                scale,
                format: 'png',
              },
            );
            const renderedBuffer = Buffer.from(renderedBytes);
            const renderedMeta = await sharp(renderedBuffer).metadata();
            const renderWidth = renderedMeta.width ?? Math.round(pageWidth * scale);
            const renderHeight =
              renderedMeta.height ?? Math.round(pageHeight * scale);

            if (needsFullPageFallback) {
              const encoded = await normalizeAndEncodeImage(
                renderedBuffer,
                limits,
              );
              if (encoded.sizeBytes <= limits.maxAssetBytes) {
                const fullBbox: INormalizedVisualBbox = {
                  x: 0,
                  y: 0,
                  width: 1,
                  height: 1,
                };
                pageCandidates.push({
                  assetType: 'full_page_fallback',
                  extractionMethod: 'pdf_full_page_render',
                  mimeType: encoded.mimeType,
                  buffer: encoded.buffer,
                  width: encoded.width,
                  height: encoded.height,
                  sizeBytes: encoded.sizeBytes,
                  contentHash: encoded.contentHash,
                  bbox: fullBbox,
                  nearbyCaption: extractNearbyCaption(
                    textItems,
                    null,
                    pageWidth,
                    pageHeight,
                  ),
                });
              } else {
                skippedDueToLimit += 1;
                pageWarnings.push(
                  `Page ${pageNumber}: skipped oversized full-page fallback (${encoded.sizeBytes} bytes)`,
                );
              }
            } else {
              for (const cluster of distinctVectorClusters) {
                const normBbox = normalizePdfBounds(
                  cluster,
                  pageWidth,
                  pageHeight,
                );
                if (!normBbox) {
                  continue;
                }

                const left = Math.max(0, Math.floor(normBbox.x * renderWidth));
                const top = Math.max(0, Math.floor(normBbox.y * renderHeight));
                const cropWidth = Math.min(
                  renderWidth - left,
                  Math.max(1, Math.ceil(normBbox.width * renderWidth)),
                );
                const cropHeight = Math.min(
                  renderHeight - top,
                  Math.max(1, Math.ceil(normBbox.height * renderHeight)),
                );

                if (cropWidth < 16 || cropHeight < 16) {
                  continue;
                }

                const croppedBuffer = await sharp(renderedBuffer)
                  .extract({ left, top, width: cropWidth, height: cropHeight })
                  .png()
                  .toBuffer();

                const encoded = await normalizeAndEncodeImage(
                  croppedBuffer,
                  limits,
                );
                if (encoded.sizeBytes > limits.maxAssetBytes) {
                  skippedDueToLimit += 1;
                  pageWarnings.push(
                    `Page ${pageNumber}: skipped oversized vector crop (${encoded.sizeBytes} bytes)`,
                  );
                  continue;
                }

                const assetType: VisualAssetType =
                  (cluster.width * cluster.height) / pageArea > 0.65
                    ? 'rendered_region'
                    : 'vector_region';
                const extractionMethod: VisualExtractionMethod =
                  assetType === 'rendered_region'
                    ? 'pdf_page_region_render'
                    : 'pdf_vector_cluster_crop';

                pageCandidates.push({
                  assetType,
                  extractionMethod,
                  mimeType: encoded.mimeType,
                  buffer: encoded.buffer,
                  width: encoded.width,
                  height: encoded.height,
                  sizeBytes: encoded.sizeBytes,
                  contentHash: encoded.contentHash,
                  bbox: normBbox,
                  nearbyCaption: extractNearbyCaption(
                    textItems,
                    normBbox,
                    pageWidth,
                    pageHeight,
                  ),
                });
              }
            }
          }

          pageResults.push({
            pageNumber,
            candidates: pageCandidates,
            skippedDueToLimit,
            warnings: pageWarnings,
          });
        } catch (pageError) {
          if (pageError instanceof VisualExtractionError) {
            throw pageError;
          }
          const msg =
            pageError instanceof Error
              ? pageError.message
              : 'Page visual extraction failed';
          failedPages.push({ pageNumber, reason: msg });
          pageWarnings.push(`Page ${pageNumber}: ${msg}`);
        }
      }

      return {
        totalPdfPages,
        inspectedPages: pagesToInspect,
        pageResults,
        failedPages,
        limitReached: limitReached || pageResults.some((r) => r.skippedDueToLimit > 0),
        warnings,
      };
    } finally {
      const cleanupDoc = document as unknown as {
        cleanup?: () => Promise<void>;
        destroy?: () => Promise<void>;
      };
      await cleanupDoc.cleanup?.().catch(() => {});
      await cleanupDoc.destroy?.().catch(() => {});
    }
  }
}
