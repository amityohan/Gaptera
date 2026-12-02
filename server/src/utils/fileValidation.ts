import fs from 'node:fs/promises';
import path from 'node:path';

const PDF_SIGNATURE = Buffer.from('%PDF-', 'ascii');
const MAX_FILENAME_LENGTH = 180;

export function sanitizeOriginalFileName(rawName: string): string {
  const baseName = path.basename(rawName || '');
  const cleaned = baseName
    .replace(/[\x00-\x1f\x7f"\\/:*?<>|]/g, '')
    .trim();

  if (!cleaned) {
    return 'document.pdf';
  }

  if (cleaned.length <= MAX_FILENAME_LENGTH) {
    return cleaned;
  }

  const ext = path.extname(cleaned);
  const stem = cleaned.slice(0, MAX_FILENAME_LENGTH - ext.length);
  return `${stem}${ext}`;
}

export function hasPdfExtension(fileName: string): boolean {
  return path.extname(fileName).toLowerCase() === '.pdf';
}

export function isPdfMimeType(mimeType: string): boolean {
  return mimeType.trim().toLowerCase() === 'application/pdf';
}

export async function hasValidPdfSignature(filePath: string): Promise<boolean> {
  let handle: fs.FileHandle | undefined;
  try {
    handle = await fs.open(filePath, 'r');
    const buffer = Buffer.alloc(PDF_SIGNATURE.length);
    const { bytesRead } = await handle.read(buffer, 0, PDF_SIGNATURE.length, 0);
    if (bytesRead < PDF_SIGNATURE.length) {
      return false;
    }
    return buffer.equals(PDF_SIGNATURE);
  } catch {
    return false;
  } finally {
    await handle?.close();
  }
}

export function buildContentDispositionHeader(fileName: string): string {
  const safeName = sanitizeOriginalFileName(fileName);
  const asciiFallback = safeName.replace(/[^\x20-\x7e]/g, '_');
  const encoded = encodeURIComponent(safeName);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}

export async function safeUnlink(filePath?: string): Promise<void> {
  if (!filePath) return;
  try {
    await fs.unlink(filePath);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException | undefined)?.code;
    if (code !== 'ENOENT') {
      throw error;
    }
  }
}
