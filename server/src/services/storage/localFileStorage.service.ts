import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/appError.js';
import type { MaterialStorage } from './storage.interface.js';

const STORAGE_KEY_PATTERN = /^[a-zA-Z0-9_-]+\.pdf$/;

export class LocalFileStorageService implements MaterialStorage {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = path.resolve(baseDir);
  }

  private resolveSafePath(storageKey: string): string {
    if (!STORAGE_KEY_PATTERN.test(storageKey)) {
      throw new AppError(400, 'Invalid storage key');
    }

    const resolvedPath = path.resolve(this.baseDir, storageKey);
    const normalizedBase = `${this.baseDir}${path.sep}`;
    if (!resolvedPath.startsWith(normalizedBase)) {
      throw new AppError(400, 'Invalid storage key');
    }

    return resolvedPath;
  }

  async saveFromTempFile(
    tempFilePath: string,
    storageKey: string,
  ): Promise<void> {
    const targetPath = this.resolveSafePath(storageKey);
    await fs.mkdir(this.baseDir, { recursive: true });

    try {
      await fs.rename(tempFilePath, targetPath);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'EXDEV') {
        await fs.copyFile(tempFilePath, targetPath);
        await fs.unlink(tempFilePath);
        return;
      }
      throw error;
    }
  }

  async openReadStream(storageKey: string): Promise<NodeJS.ReadableStream> {
    const targetPath = this.resolveSafePath(storageKey);

    try {
      await fs.access(targetPath);
    } catch {
      throw new AppError(404, 'Material file not found');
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

export const materialStorage = new LocalFileStorageService(
  env.materialsStorageDir,
);
