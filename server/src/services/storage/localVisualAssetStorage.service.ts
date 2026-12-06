import crypto from 'node:crypto';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/appError.js';
import type {
  VisualAssetMimeType,
  VisualAssetStorage,
} from './visualAssetStorage.interface.js';

// Strict <materialObjectId24hex>_<uuid36>.(png|webp|jpg) pattern ensures
// namespace isolation per material and rejects path traversal or arbitrary filenames.
const VISUAL_STORAGE_KEY_PATTERN =
  /^[a-f0-9]{24}_[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(png|webp|jpg)$/;

const ALLOWED_VISUAL_MIME_TYPES: ReadonlySet<string> = new Set([
  'image/png',
  'image/webp',
  'image/jpeg',
]);

function hasValidImageMagicBytes(
  buffer: Buffer,
  mimeType: VisualAssetMimeType,
): boolean {
  if (buffer.length < 12) {
    return false;
  }

  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }

  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }

  return false;
}

export class LocalVisualAssetStorageService implements VisualAssetStorage {
  private readonly baseDir: string;
  private readonly tempDir: string;

  constructor(baseDir: string, tempDir: string = path.resolve(baseDir, '../tmp-visuals')) {
    this.baseDir = path.resolve(baseDir);
    this.tempDir = path.resolve(tempDir);
  }

  private resolveSafePath(storageKey: string): string {
    if (!VISUAL_STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new AppError(400, 'Invalid visual asset storage key');
    }

    const resolvedPath = path.resolve(this.baseDir, storageKey);
    const normalizedBase = `${this.baseDir}${path.sep}`;
    if (!resolvedPath.startsWith(normalizedBase)) {
      throw new AppError(400, 'Invalid visual asset storage key');
    }

    return resolvedPath;
  }

  async saveBuffer(
    buffer: Buffer,
    storageKey: string,
    mimeType: VisualAssetMimeType,
  ): Promise<void> {
    if (!ALLOWED_VISUAL_MIME_TYPES.has(mimeType)) {
      throw new AppError(400, 'Unsupported visual asset MIME type');
    }
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new AppError(400, 'Visual asset buffer cannot be empty');
    }
    if (!hasValidImageMagicBytes(buffer, mimeType)) {
      throw new AppError(
        400,
        'Visual asset binary content does not match declared MIME type',
      );
    }

    const targetPath = this.resolveSafePath(storageKey);
    const tempPath = path.resolve(
      this.tempDir,
      `${crypto.randomUUID()}.part`,
    );

    await fs.mkdir(this.baseDir, { recursive: true });
    await fs.mkdir(this.tempDir, { recursive: true });

    try {
      await fs.writeFile(tempPath, buffer);
      try {
        await fs.rename(tempPath, targetPath);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException | undefined)?.code;
        if (code === 'EXDEV') {
          await fs.copyFile(tempPath, targetPath);
          await fs.unlink(tempPath).catch(() => {});
          return;
        }
        throw error;
      }
    } finally {
      await fs.unlink(tempPath).catch(() => {});
    }
  }

  async openReadStream(storageKey: string): Promise<NodeJS.ReadableStream> {
    const targetPath = this.resolveSafePath(storageKey);

    try {
      await fs.access(targetPath);
    } catch {
      throw new AppError(404, 'Visual asset file not found');
    }

    return createReadStream(targetPath);
  }

  async delete(storageKey: string): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);

    try {
      await fs.unlink(targetPath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'ENOENT') {
        return;
      }
      throw error;
    }
  }

  async deleteMany(storageKeys: string[]): Promise<void> {
    for (const key of storageKeys) {
      await this.delete(key);
    }
  }

  async exists(storageKey: string): Promise<boolean> {
    const targetPath = this.resolveSafePath(storageKey);
    try {
      await fs.access(targetPath);
      return true;
    } catch {
      return false;
    }
  }
}

export const visualAssetStorage = new LocalVisualAssetStorageService(
  env.visualAssetsStorageDir,
  env.visualAssetsTempDir,
);
