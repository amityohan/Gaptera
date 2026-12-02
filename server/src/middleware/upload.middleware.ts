import crypto from 'node:crypto';
import fs from 'node:fs';
import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/appError.js';
import { hasPdfExtension, isPdfMimeType } from '../utils/fileValidation.js';

const tempStorage = multer.diskStorage({
  destination(_req, _file, cb) {
    fs.mkdirSync(env.materialsTempDir, { recursive: true });
    cb(null, env.materialsTempDir);
  },
  filename(_req, _file, cb) {
    cb(null, `${crypto.randomUUID()}.upload`);
  },
});

export function uploadPdfMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const upload = multer({
    storage: tempStorage,
    limits: {
      fileSize: env.maxMaterialSizeBytes,
      files: 1,
    },
    fileFilter(_req, file, cb) {
      if (
        !hasPdfExtension(file.originalname) ||
        !isPdfMimeType(file.mimetype)
      ) {
        cb(new AppError(400, 'Only PDF files are supported'));
        return;
      }
      cb(null, true);
    },
  }).single('file');

  upload(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof AppError) {
      next(error);
      return;
    }

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(413, 'Uploaded file exceeds the maximum allowed size'));
        return;
      }
      if (
        error.code === 'LIMIT_FILE_COUNT' ||
        error.code === 'LIMIT_UNEXPECTED_FILE'
      ) {
        next(new AppError(400, 'Upload a single PDF in the "file" field'));
        return;
      }
      next(new AppError(400, 'Invalid multipart upload'));
      return;
    }

    next(new AppError(400, 'Failed to process uploaded file'));
  });
}
