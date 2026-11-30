export function getFirstName(name?: string | null): string {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) {
    return '';
  }
  return trimmed.split(/\s+/)[0] ?? '';
}

export function getUserInitials(name?: string | null): string {
  const trimmed = name?.trim() ?? '';
  if (!trimmed) {
    return 'U';
  }

  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }

  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}
