import type {
  CreateLearningSessionPayload,
  GlobalLearningProgressResponse,
  GlobalRevisionQueueResponse,
  LearningDashboardResponse,
  LearningSessionResponse,
  LearningSessionsListResponse,
  MaterialLearningProgressResponse,
  MaterialPalaceAssignmentsResponse,
  MaterialStructureResponse,
  MaterialStructuringStatusResponse,
  PalaceAssignmentResponse,
  SetPalaceRoomEnvironmentPayload,
  SetPalaceRoomEnvironmentResponse,
  StartStructuringPayload,
  StartStructuringResponse,
  SubmitExplanationResponse,
  UpsertPalaceAssignmentPayload,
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

export function listMaterialPalaceAssignments(
  materialId: string,
): Promise<MaterialPalaceAssignmentsResponse> {
  return apiRequest<MaterialPalaceAssignmentsResponse>(
    `/materials/${encodeURIComponent(materialId)}/palace/assignments`,
  );
}

export function upsertMaterialPalaceAssignment(
  materialId: string,
  payload: UpsertPalaceAssignmentPayload,
): Promise<PalaceAssignmentResponse> {
  return apiRequest<PalaceAssignmentResponse>(
    `/materials/${encodeURIComponent(materialId)}/palace/assignments`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  );
}

export function deleteMaterialPalaceAssignment(
  materialId: string,
  assignmentId: string,
): Promise<{ deletedId: string }> {
  return apiRequest<{ deletedId: string }>(
    `/materials/${encodeURIComponent(materialId)}/palace/assignments/${encodeURIComponent(assignmentId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function setTopicPalaceRoomEnvironment(
  materialId: string,
  topicId: string,
  payload: SetPalaceRoomEnvironmentPayload,
): Promise<SetPalaceRoomEnvironmentResponse> {
  return apiRequest<SetPalaceRoomEnvironmentResponse>(
    `/materials/${encodeURIComponent(materialId)}/palace/rooms/${encodeURIComponent(topicId)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload),
    },
  );
}

export function getGlobalRevisionQueue(filters: {
  materialId?: string;
  status?: string;
  category?: string;
} = {}): Promise<GlobalRevisionQueueResponse> {
  const params = new URLSearchParams({
    tzOffsetMinutes: String(new Date().getTimezoneOffset()),
  });
  if (filters.materialId) params.set('materialId', filters.materialId);
  if (filters.status) params.set('status', filters.status);
  if (filters.category) params.set('category', filters.category);
  return apiRequest<GlobalRevisionQueueResponse>(
    `/learning/revisions?${params.toString()}`,
  );
}

export function getLearningDashboard(): Promise<LearningDashboardResponse> {
  const params = new URLSearchParams({
    tzOffsetMinutes: String(new Date().getTimezoneOffset()),
  });
  return apiRequest<LearningDashboardResponse>(
    `/learning/dashboard?${params.toString()}`,
  );
}

export function getGlobalLearningProgress(): Promise<GlobalLearningProgressResponse> {
  const params = new URLSearchParams({
    tzOffsetMinutes: String(new Date().getTimezoneOffset()),
  });
  return apiRequest<GlobalLearningProgressResponse>(
    `/learning/progress?${params.toString()}`,
  );
}
