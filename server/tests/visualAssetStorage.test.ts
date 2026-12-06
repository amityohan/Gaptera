import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LocalVisualAssetStorageService } from '../src/services/storage/localVisualAssetStorage.service.js';

const MAT_ID = '507f1f77bcf86cd799439099';
const VALID_KEY = `${MAT_ID}_11111111-1111-4111-8111-111111111111.png`;

describe('LocalVisualAssetStorageService', () => {
  const tempDirs: string[] = [];

  async function makeStorage() {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'gaptera-vis-store-'));
    tempDirs.push(root);
    return {
      root,
      storage: new LocalVisualAssetStorageService(
        path.join(root, 'visuals'),
        path.join(root, 'tmp'),
      ),
    };
  }

  afterEach(async () => {
    vi.restoreAllMocks();
    for (const dir of tempDirs.splice(0)) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  it('validates storage keys, MIME types, and binary image magic bytes', async () => {
    const { storage } = await makeStorage();
    const realPng = await sharp({
      create: {
        width: 32,
        height: 32,
        channels: 3,
        background: { r: 10, g: 80, b: 160 },
      },
    })
      .png()
      .toBuffer();

    await expect(
      storage.saveBuffer(realPng, '../../escape.png', 'image/png'),
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(
      storage.saveBuffer(Buffer.from('not-a-png-header'), VALID_KEY, 'image/png'),
    ).rejects.toMatchObject({
      statusCode: 400,
      message: 'Visual asset binary content does not match declared MIME type',
    });

    await storage.saveBuffer(realPng, VALID_KEY, 'image/png');
    expect(await storage.exists(VALID_KEY)).toBe(true);

    const stream = await storage.openReadStream(VALID_KEY);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    expect(Buffer.concat(chunks)).toEqual(realPng);
  });

  it('cleans up temporary files on failed atomic write and supports ENOENT-safe deleteMany', async () => {
    const { root, storage } = await makeStorage();
    const realPng = await sharp({
      create: {
        width: 24,
        height: 24,
        channels: 3,
        background: { r: 200, g: 60, b: 40 },
      },
    })
      .png()
      .toBuffer();

    vi.spyOn(fs, 'rename').mockRejectedValueOnce(new Error('Simulated rename failure'));
    await expect(
      storage.saveBuffer(realPng, VALID_KEY, 'image/png'),
    ).rejects.toThrow('Simulated rename failure');

    expect(await storage.exists(VALID_KEY)).toBe(false);
    const remainingTemp = await fs.readdir(path.join(root, 'tmp'));
    expect(remainingTemp).toEqual([]);

    // Save two keys and ensure deleteMany removes both and tolerates missing keys
    const key2 = `${MAT_ID}_22222222-2222-4222-8222-222222222222.png`;
    const otherMatKey = `507f1f77bcf86cd799439088_33333333-3333-4333-8333-333333333333.png`;
    await storage.saveBuffer(realPng, VALID_KEY, 'image/png');
    await storage.saveBuffer(realPng, key2, 'image/png');
    await storage.saveBuffer(realPng, otherMatKey, 'image/png');

    await storage.deleteMany([
      VALID_KEY,
      key2,
      `${MAT_ID}_99999999-9999-4999-8999-999999999999.png`,
    ]);
    expect(await storage.exists(VALID_KEY)).toBe(false);
    expect(await storage.exists(key2)).toBe(false);
    expect(await storage.exists(otherMatKey)).toBe(true);
  });
});
