import type { RevisionPalaceLocation } from '../types/learning';

export function formatRevisionInterval(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '—';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  if (minutes < 1440) {
    const hours = Math.round(minutes / 60);
    return `${hours}h`;
  }
  const days = Math.round(minutes / 1440);
  return days === 1 ? '1 day' : `${days} days`;
}

export function formatLocalDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export function buildPalaceLocateUrl(loc: RevisionPalaceLocation): string {
  const params = new URLSearchParams({
    topicId: loc.topicId,
    section: loc.roomSectionId,
    mode: 'practice',
    objectId: loc.objectId,
  });
  return `/memory-palace/${encodeURIComponent(loc.materialId)}?${params.toString()}`;
}
