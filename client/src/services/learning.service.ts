import type {
  CreateLearningSessionPayload,
  LearningSessionResponse,
  LearningSessionsListResponse,
  MaterialLearningProgressResponse,
  MaterialStructureResponse,
  MaterialStructuringStatusResponse,
  StartStructuringPayload,
  StartStructuringResponse,
  SubmitExplanationResponse,
} from '../types/learning';
import { API_BASE_URL, apiRequest } from './api';

export function startMaterialStructuring(
  materialId: string,
  payload: StartStructuringPayload = {},
): Promise<StartStructuringResponse> {
  return apiRequest<StartStructuringResponse>(
    `/materials/${encodeURIComponent(materialId)}/structure`,
    {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        profile: 'economy',
      }),
    },
  );
}

export function getMaterialStructuringStatus(
  materialId: string,
): Promise<MaterialStructuringStatusResponse> {
  return apiRequest<MaterialStructuringStatusResponse>(
    `/materials/${encodeURIComponent(materialId)}/structure/status`,
  );
}

export function getMaterialStructure(
  materialId: string,
  includeRelationships = false,
): Promise<MaterialStructureResponse> {
  const query = includeRelationships
    ? '?includeRelationships=true'
    : '?includeRelationships=false';
  return apiRequest<MaterialStructureResponse>(
    `/materials/${encodeURIComponent(materialId)}/structure${query}`,
  );
}

export function getVisualAssetImageUrl(
  materialId: string,
  visualAssetId: string,
): string {
  return `${API_BASE_URL}/materials/${encodeURIComponent(materialId)}/visuals/${encodeURIComponent(visualAssetId)}/image`;
}

export function createLearningSession(
  materialId: string,
  payload: CreateLearningSessionPayload,
): Promise<LearningSessionResponse> {
  return apiRequest<LearningSessionResponse>(
    `/materials/${encodeURIComponent(materialId)}/learning-sessions`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
}

export function listMaterialLearningSessions(
  materialId: string,
): Promise<LearningSessionsListResponse> {
  return apiRequest<LearningSessionsListResponse>(
    `/materials/${encodeURIComponent(materialId)}/learning-sessions`,
  );
}

export function getMaterialLearningProgress(
  materialId: string,
): Promise<MaterialLearningProgressResponse> {
  return apiRequest<MaterialLearningProgressResponse>(
    `/materials/${encodeURIComponent(materialId)}/learning-progress`,
  );
}

export function getLearningSession(
  sessionId: string,
): Promise<LearningSessionResponse> {
  return apiRequest<LearningSessionResponse>(
    `/learning-sessions/${encodeURIComponent(sessionId)}`,
  );
}

export function submitLearningExplanation(
  sessionId: string,
  explanation: string,
): Promise<SubmitExplanationResponse> {
  return apiRequest<SubmitExplanationResponse>(
    `/learning-sessions/${encodeURIComponent(sessionId)}/submit`,
    {
      method: 'POST',
      body: JSON.stringify({ explanation }),
    },
  );
}
