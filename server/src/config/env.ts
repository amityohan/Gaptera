import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = fileURLToPath(new URL('../../', import.meta.url));
const parsedPort = Number(process.env.PORT ?? 4000);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const isProduction = nodeEnv === 'production';
const jwtSecret =
  process.env.JWT_SECRET ??
  (isProduction ? '' : 'dev-only-jwt-secret-change-me');

if (isProduction && !jwtSecret) {
  throw new Error('JWT_SECRET must be set in production.');
}

const DEFAULT_MAX_MATERIAL_SIZE_BYTES = 20 * 1024 * 1024;
const DEFAULT_MAX_PDF_PAGES = 200;
const DEFAULT_MAX_EXTRACTED_TEXT_CHARS = 2_000_000;
const DEFAULT_EXTRACTION_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_STRUCTURING_PAGES = 200;
const DEFAULT_MAX_STRUCTURING_CHARS = 500_000;
const DEFAULT_STRUCTURING_TIMEOUT_MS = 60_000;
const DEFAULT_STRUCTURING_LEASE_MS = 120_000;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const maxMaterialSizeBytes = parsePositiveInt(
  process.env.MAX_MATERIAL_SIZE_BYTES,
  DEFAULT_MAX_MATERIAL_SIZE_BYTES,
);
const maxPdfPages = parsePositiveInt(
  process.env.MAX_PDF_PAGES,
  DEFAULT_MAX_PDF_PAGES,
);
const maxExtractedTextChars = parsePositiveInt(
  process.env.MAX_EXTRACTED_TEXT_CHARS,
  DEFAULT_MAX_EXTRACTED_TEXT_CHARS,
);
const extractionTimeoutMs = parsePositiveInt(
  process.env.EXTRACTION_TIMEOUT_MS,
  DEFAULT_EXTRACTION_TIMEOUT_MS,
);
const maxStructuringPages = parsePositiveInt(
  process.env.MAX_STRUCTURING_PAGES,
  DEFAULT_MAX_STRUCTURING_PAGES,
);
const maxStructuringChars = parsePositiveInt(
  process.env.MAX_STRUCTURING_CHARS,
  DEFAULT_MAX_STRUCTURING_CHARS,
);
const structuringTimeoutMs = parsePositiveInt(
  process.env.STRUCTURING_TIMEOUT_MS,
  DEFAULT_STRUCTURING_TIMEOUT_MS,
);
const structuringLeaseMs = parsePositiveInt(
  process.env.STRUCTURING_LEASE_MS,
  DEFAULT_STRUCTURING_LEASE_MS,
);

const materialsStorageDir = path.resolve(
  serverRoot,
  process.env.MATERIALS_STORAGE_DIR ?? 'storage/materials',
);
const materialsTempDir = path.resolve(materialsStorageDir, '../tmp');

export const env = {
  port: Number.isNaN(parsedPort) ? 4000 : parsedPort,
  nodeEnv,
  isProduction,
  clientOrigin: process.env.CLIENT_ORIGIN ?? 'http://localhost:5173',
  mongodbUri: process.env.MONGODB_URI ?? '',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  authCookieName: process.env.AUTH_COOKIE_NAME ?? 'gaptera_token',
  bcryptSaltRounds: nodeEnv === 'test' ? 4 : 12,
  materialsStorageDir,
  materialsTempDir,
  maxMaterialSizeBytes,
  maxPdfPages,
  maxExtractedTextChars,
  extractionTimeoutMs,
  maxStructuringPages,
  maxStructuringChars,
  structuringTimeoutMs,
  structuringLeaseMs,
};
