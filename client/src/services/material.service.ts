import type {
  DeleteMaterialResponse,
  MaterialPagesResponse,
  MaterialResponse,
  MaterialsListResponse,
} from '../types/material';
import {
  API_BASE_URL,
  ApiError,
  apiRequest,
  createApiErrorFromResponse,
} from './api';

const DEFAULT_DOWNLOAD_FILENAME = 'material.pdf';

function sanitizeDownloadFileName(rawName: string | undefined): string {
  if (!rawName) {
    return DEFAULT_DOWNLOAD_FILENAME;
  }

  const withoutPath = rawName.split(/[\\/]/).pop() ?? '';
  const cleaned = withoutPath
    .replace(/[\u0000-\u001F\u007F"<>|:*?]/g, '')
    .trim();

  if (!cleaned) {
    return DEFAULT_DOWNLOAD_FILENAME;
  }

  return cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
}

function extractFileNameFromDisposition(
  headerValue: string | null,
): string | undefined {
  if (!headerValue) {
    return undefined;
  }

  const utf8Match = headerValue.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // Fall through to plain filename extraction.
    }
  }

  const quotedMatch = headerValue.match(/filename\s*=\s*"([^"]+)"/i);
  if (quotedMatch?.[1]) {
    return quotedMatch[1].trim();
  }

  const bareMatch = headerValue.match(/filename\s*=\s*([^;]+)/i);
  if (bareMatch?.[1]) {
    return bareMatch[1].trim();
  }

  return undefined;
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  if (
    typeof document === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return;
  }

  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';

  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    if (typeof URL.revokeObjectURL === 'function') {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

export function listMaterials(): Promise<MaterialsListResponse> {
  return apiRequest<MaterialsListResponse>('/materials');
}

export function getMaterial(materialId: string): Promise<MaterialResponse> {
  return apiRequest<MaterialResponse>(
    `/materials/${encodeURIComponent(materialId)}`,
  );
}

export function uploadMaterial(
  file: File,
  subjectId?: string | null,
): Promise<MaterialResponse> {
  const formData = new FormData();
  formData.append('file', file);
  if (subjectId) {
    formData.append('subjectId', subjectId);
  }

  return apiRequest<MaterialResponse>('/materials', {
    method: 'POST',
    body: formData,
  });
}

export function processMaterial(materialId: string): Promise<MaterialResponse> {
  return apiRequest<MaterialResponse>(
    `/materials/${encodeURIComponent(materialId)}/process`,
    {
      method: 'POST',
    },
  );
}

export function getMaterialPages(
  materialId: string,
  page?: number,
  limit?: number,
): Promise<MaterialPagesResponse> {
  const params = new URLSearchParams();
  if (page !== undefined) {
    params.set('page', String(page));
  }
  if (limit !== undefined) {
    params.set('limit', String(limit));
  }

  const query = params.toString();
  const suffix = query ? `?${query}` : '';

  return apiRequest<MaterialPagesResponse>(
    `/materials/${encodeURIComponent(materialId)}/pages${suffix}`,
  );
}

export function deleteMaterial(
  materialId: string,
): Promise<DeleteMaterialResponse> {
  return apiRequest<DeleteMaterialResponse>(
    `/materials/${encodeURIComponent(materialId)}`,
    {
      method: 'DELETE',
    },
  );
}

export interface MaterialDownloadResult {
  fileName: string;
  blob: Blob;
}

/**
 * Downloads an authenticated material as a binary PDF Blob and initiates a
 * browser file save without passing binary responses through JSON parsing.
 */
export async function downloadMaterial(
  materialId: string,
  fallbackFileName?: string,
): Promise<MaterialDownloadResult> {
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE_URL}/materials/${encodeURIComponent(materialId)}/download`,
      {
        method: 'GET',
        credentials: 'include',
      },
    );
  } catch {
    throw new ApiError('Unable to connect to the server', 0, undefined, true);
  }

  if (!response.ok) {
    throw await createApiErrorFromResponse(response);
  }

  const blob = await response.blob();
  const headerName = extractFileNameFromDisposition(
    response.headers.get('Content-Disposition'),
  );
  const fileName = sanitizeDownloadFileName(headerName ?? fallbackFileName);

  triggerBlobDownload(blob, fileName);

  return { fileName, blob };
}
