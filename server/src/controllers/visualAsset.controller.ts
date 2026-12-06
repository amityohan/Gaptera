import type { Request, Response } from 'express';
import { pdfVisualExtractionService } from '../services/extraction/pdfVisualExtraction.service.js';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';

function requireUserId(req: Request): string {
  if (!req.userId) {
    throw new AppError(401, 'Authentication required');
  }
  return req.userId;
}

export async function listMaterialVisualsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const result = await pdfVisualExtractionService.listMaterialVisualAssets(
    userId,
    materialId,
  );
  res.status(200).json(result);
}

export async function getMaterialVisualImageHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const userId = requireUserId(req);
  const materialId = String(req.params.id ?? '');
  const visualId = String(req.params.visualId ?? '');

  const asset = await pdfVisualExtractionService.getMaterialVisualAssetStream(
    userId,
    materialId,
    visualId,
  );

  res.setHeader('Content-Type', asset.mimeType);
  res.setHeader('Content-Length', String(asset.sizeBytes));
  res.setHeader('Content-Disposition', `inline; filename="${asset.fileName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');

  asset.stream.on('error', (err) => {
    logger.error(`Error streaming visual asset ${visualId}`, err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to stream visual asset' });
      return;
    }
    res.destroy(err);
  });

  asset.stream.pipe(res);
}
