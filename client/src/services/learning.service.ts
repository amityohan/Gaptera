import type {
  CreateLearningSessionPayload,
  LearningSessionResponse,
  LearningSessionsListResponse,
  MaterialStructureResponse,
  SubmitExplanationResponse,
} from '../types/learning';
import { apiRequest } from './api';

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
