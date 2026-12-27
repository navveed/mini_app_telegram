export function resolveArchiveAssetUrl(
  baseUrl: string = (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'
): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return `${normalizedBase}assets/aistudio/WiseCast_-_________________________________.tcs_38f84837.json`;
}

export const WISECAST_ARCHIVE_URL = resolveArchiveAssetUrl();

export const WISECAST_ARCHIVE_META = {
  chatTitle: 'WiseCast - BBBBBB',
  memberCount: 4,
  messageCount: 1068,
  dayCount: 28,
  photoCount: 80,
  stickerCount: 1,
  pinnedCount: 4,
  dateRangeLabel: '۳۱ اردیبهشت تا ۱۹ تیر ۱۴۰۴',
} as const;
