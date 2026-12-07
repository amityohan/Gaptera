import type { PublicMaterial } from '../types/material';
import type {
  PublicSubject,
  SubjectColorId,
  SubjectDetailResponse,
  SubjectIconId,
  SubjectListResponse,
} from '../types/subject';
import { apiRequest } from './api';

export interface CreateSubjectPayload {
  name: string;
  description?: string;
  color: SubjectColorId;
  icon: SubjectIconId;
}

export interface UpdateSubjectPayload {
  name?: string;
  description?: string;
  color?: SubjectColorId;
  icon?: SubjectIconId;
}

export function listSubjects(): Promise<SubjectListResponse> {
  const tzOffset = new Date().getTimezoneOffset();
  return apiRequest<SubjectListResponse>(
    `/subjects?tzOffsetMinutes=${encodeURIComponent(String(tzOffset))}`,
  );
}

export function createSubject(
  payload: CreateSubjectPayload,
): Promise<{ subject: PublicSubject }> {
  return apiRequest<{ subject: PublicSubject }>('/subjects', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function getSubjectDetail(
  subjectId: string,
): Promise<SubjectDetailResponse> {
  const tzOffset = new Date().getTimezoneOffset();
  return apiRequest<SubjectDetailResponse>(
    `/subjects/${encodeURIComponent(subjectId)}?tzOffsetMinutes=${encodeURIComponent(String(tzOffset))}`,
  );
}

export function updateSubject(
  subjectId: string,
  payload: UpdateSubjectPayload,
): Promise<{ subject: PublicSubject }> {
  return apiRequest<{ subject: PublicSubject }>(
    `/subjects/${encodeURIComponent(subjectId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
}

export function deleteSubject(
  subjectId: string,
): Promise<{ deletedSubjectId: string; unassignedMaterialsCount: number }> {
  return apiRequest<{
    deletedSubjectId: string;
    unassignedMaterialsCount: number;
  }>(`/subjects/${encodeURIComponent(subjectId)}`, {
    method: 'DELETE',
  });
}

export function addMaterialsToSubject(
  subjectId: string,
  materialIds: string[],
): Promise<{ addedCount: number }> {
  return apiRequest<{ addedCount: number }>(
    `/subjects/${encodeURIComponent(subjectId)}/materials`,
    {
      method: 'POST',
      body: JSON.stringify({ materialIds }),
    },
  );
}

export function removeMaterialFromSubject(
  subjectId: string,
  materialId: string,
): Promise<{ material: PublicMaterial }> {
  return apiRequest<{ material: PublicMaterial }>(
    `/subjects/${encodeURIComponent(subjectId)}/materials/${encodeURIComponent(materialId)}`,
    {
      method: 'DELETE',
    },
  );
}

export function assignMaterialSubject(
  materialId: string,
  subjectId: string | null,
): Promise<{ material: PublicMaterial }> {
  return apiRequest<{ material: PublicMaterial }>(
    `/materials/${encodeURIComponent(materialId)}/subject`,
    {
      method: 'PATCH',
      body: JSON.stringify({ subjectId }),
    },
  );
}

export function setMaterialRepresentativePalaceTopic(
  materialId: string,
  topicId: string | null,
): Promise<{ material: PublicMaterial }> {
  return apiRequest<{ material: PublicMaterial }>(
    `/materials/${encodeURIComponent(materialId)}/palace/representative-topic`,
    {
      method: 'PATCH',
      body: JSON.stringify({ topicId }),
    },
  );
}
