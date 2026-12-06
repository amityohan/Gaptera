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
const DEFAULT_GEMINI_MODEL_FAST = 'gemini-3.1-flash-lite';
const DEFAULT_GEMINI_MODEL_STANDARD = 'gemini-3.8-flash';
const DEFAULT_STRUCTURING_DEFAULT_PROFILE = 'balanced' as const;
const DEFAULT_GEMINI_REQUEST_TIMEOUT_MS = 30_000;
const DEFAULT_GEMINI_MAX_RETRIES = 2;
const DEFAULT_STRUCTURING_MAX_COST_USD_ECONOMY = 0.06;
const DEFAULT_STRUCTURING_MAX_COST_USD_BALANCED = 0.25;
const DEFAULT_MAX_VISUAL_EXTRACTION_PAGES = 50;
const DEFAULT_MAX_VISUAL_ASSET_DIMENSION_PX = 2048;
const DEFAULT_MAX_VISUAL_ASSET_BYTES = 5 * 1024 * 1024;
const DEFAULT_MAX_MATERIAL_VISUAL_BYTES = 50 * 1024 * 1024;
const DEFAULT_VISUAL_RENDER_DPI = 150;
const DEFAULT_VISUAL_OUTPUT_FORMAT = 'png' as const;

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeInt(
  raw: string | undefined,
  fallback: number,
): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function parsePositiveFloat(
  raw: string | undefined,
  fallback: number,
): number {
  if (raw === undefined || raw.trim() === '') {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseStructuringDefaultProfile(
  raw: string | undefined,
): 'economy' | 'balanced' {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'economy') {
    return 'economy';
  }
  return DEFAULT_STRUCTURING_DEFAULT_PROFILE;
}

function parseVisualOutputFormat(raw: string | undefined): 'png' | 'webp' {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'webp') {
    return 'webp';
  }
  return DEFAULT_VISUAL_OUTPUT_FORMAT;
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
const geminiApiKey = (process.env.GEMINI_API_KEY ?? '').trim();
const geminiModelFast =
  (process.env.GEMINI_MODEL_FAST ?? DEFAULT_GEMINI_MODEL_FAST).trim() ||
  DEFAULT_GEMINI_MODEL_FAST;
const geminiModelStandard =
  (process.env.GEMINI_MODEL_STANDARD ?? DEFAULT_GEMINI_MODEL_STANDARD).trim() ||
  DEFAULT_GEMINI_MODEL_STANDARD;
const structuringDefaultProfile = parseStructuringDefaultProfile(
  process.env.STRUCTURING_DEFAULT_PROFILE,
);
const geminiRequestTimeoutMs = parsePositiveInt(
  process.env.GEMINI_REQUEST_TIMEOUT_MS,
  DEFAULT_GEMINI_REQUEST_TIMEOUT_MS,
);
const geminiMaxRetries = parseNonNegativeInt(
  process.env.GEMINI_MAX_RETRIES,
  DEFAULT_GEMINI_MAX_RETRIES,
);
const structuringMaxCostUsdEconomy = parsePositiveFloat(
  process.env.STRUCTURING_MAX_COST_USD_ECONOMY,
  DEFAULT_STRUCTURING_MAX_COST_USD_ECONOMY,
);
const structuringMaxCostUsdBalanced = parsePositiveFloat(
  process.env.STRUCTURING_MAX_COST_USD_BALANCED,
  DEFAULT_STRUCTURING_MAX_COST_USD_BALANCED,
);

const materialsStorageDir = path.resolve(
  serverRoot,
  process.env.MATERIALS_STORAGE_DIR ?? 'storage/materials',
);
const materialsTempDir = path.resolve(materialsStorageDir, '../tmp');
const visualAssetsStorageDir = path.resolve(
  serverRoot,
  process.env.VISUAL_ASSETS_STORAGE_DIR ?? 'storage/visuals',
);
const visualAssetsTempDir = path.resolve(
  visualAssetsStorageDir,
  '../tmp-visuals',
);
const maxVisualExtractionPages = parsePositiveInt(
  process.env.MAX_VISUAL_EXTRACTION_PAGES,
  DEFAULT_MAX_VISUAL_EXTRACTION_PAGES,
);
const maxVisualAssetDimensionPx = parsePositiveInt(
  process.env.MAX_VISUAL_ASSET_DIMENSION_PX,
  DEFAULT_MAX_VISUAL_ASSET_DIMENSION_PX,
);
const maxVisualAssetBytes = parsePositiveInt(
  process.env.MAX_VISUAL_ASSET_BYTES,
  DEFAULT_MAX_VISUAL_ASSET_BYTES,
);
const maxMaterialVisualBytes = parsePositiveInt(
  process.env.MAX_MATERIAL_VISUAL_BYTES,
  DEFAULT_MAX_MATERIAL_VISUAL_BYTES,
);
const visualRenderDpi = Math.min(
  300,
  Math.max(
    72,
    parsePositiveInt(process.env.VISUAL_RENDER_DPI, DEFAULT_VISUAL_RENDER_DPI),
  ),
);
const visualOutputFormat = parseVisualOutputFormat(
  process.env.VISUAL_OUTPUT_FORMAT,
);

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
  visualAssetsStorageDir,
  visualAssetsTempDir,
  maxMaterialSizeBytes,
  maxPdfPages,
  maxExtractedTextChars,
  extractionTimeoutMs,
  maxStructuringPages,
  maxStructuringChars,
  structuringTimeoutMs,
  structuringLeaseMs,
  geminiApiKey,
  geminiModelFast,
  geminiModelStandard,
  structuringDefaultProfile,
  geminiRequestTimeoutMs,
  geminiMaxRetries,
  structuringMaxCostUsdEconomy,
  structuringMaxCostUsdBalanced,
  maxVisualExtractionPages,
  maxVisualAssetDimensionPx,
  maxVisualAssetBytes,
  maxMaterialVisualBytes,
  visualRenderDpi,
  visualOutputFormat,
};
