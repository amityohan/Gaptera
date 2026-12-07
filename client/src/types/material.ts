export type MaterialStatus = 'uploaded' | 'processing' | 'ready' | 'failed';

export type MaterialStructuringStatus =
  | 'idle'
  | 'structuring'
  | 'ready'
  | 'failed';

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
  subjectId?: string | null;
  representativePalaceTopicId?: string | null;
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
  structuringStatus?: MaterialStructuringStatus;
  activeStructuringVersion?: number;
  structuringErrorCode?: string | null;
  structuredAt?: string | null;
  topicCount?: number | null;
  subtopicCount?: number | null;
  conceptCount?: number | null;
  relationshipCount?: number | null;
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
