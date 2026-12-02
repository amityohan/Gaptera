export interface MaterialStorage {
  saveFromTempFile(tempFilePath: string, storageKey: string): Promise<void>;
  openReadStream(storageKey: string): Promise<NodeJS.ReadableStream>;
  delete(storageKey: string): Promise<void>;
  exists(storageKey: string): Promise<boolean>;
}
