export type VisualAssetMimeType = 'image/png' | 'image/webp' | 'image/jpeg';

export interface VisualAssetStorage {
  saveBuffer(
    buffer: Buffer,
    storageKey: string,
    mimeType: VisualAssetMimeType,
  ): Promise<void>;
  openReadStream(storageKey: string): Promise<NodeJS.ReadableStream>;
  delete(storageKey: string): Promise<void>;
  deleteMany(storageKeys: string[]): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}
