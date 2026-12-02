export type MaterialStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

export type MaterialProcessingErrorCode =
  | 'INVALID_PDF'
  | 'PASSWORD_PROTECTED'
  | 'PAGE_LIMIT_EXCEEDED'
  | 'TEXT_LIMIT_EXCEEDED'
  | 'FILE_TOO_LARGE'
  | 'FILE_NOT_FOUND'
  | 'PROCESSING_TIMEOUT'
  | 'EXTRACTION_FAILED';

export interface PublicMaterial {
  id: string;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  status: MaterialStatus;
  pageCount: number | null;
  pagesWithText: number | null;
  characterCount: number | null;
  hasExtractableText: boolean | null;
  extractedAt: string | null;
  processingErrorCode: MaterialProcessingErrorCode | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialPage {
  pageNumber: number;
  text: string;
  characterCount: number;
}

export interface MaterialPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface MaterialsListResponse {
  materials: PublicMaterial[];
}

export interface MaterialResponse {
  material: PublicMaterial;
}

export interface MaterialPagesResponse {
  materialId: string;
  status: MaterialStatus;
  pages: MaterialPage[];
  pagination: MaterialPagination;
}

export interface DeleteMaterialResponse {
  message: string;
}
