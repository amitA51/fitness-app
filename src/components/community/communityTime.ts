// ============================================================================
// Pure Hebrew date/time formatting helpers for Community posts & comments.
// ============================================================================

// Hoisted formatter — constructed once per module, not per render.
const HE_DATE_FMT = new Intl.DateTimeFormat('he-IL', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
});

/** Formats an ISO timestamp for a PostCard header; returns '' for invalid dates. */
export function formatPostDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return HE_DATE_FMT.format(date);
}

/** Formats an ISO timestamp as a short Hebrew relative time for comments. */
export function formatRelativeTime(isoString: string): string {
  const timestamp = new Date(isoString).getTime();
  if (Number.isNaN(timestamp)) return '';

  const diffMs = Date.now() - timestamp;
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'עכשיו';
  if (diffMin < 60) return `לפני ${diffMin} דק׳`;

  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `לפני ${diffHr} שע׳`;

  const diffDay = Math.floor(diffHr / 24);
  // Hebrew day pluralization: 1 -> יום, 2 -> יומיים, n -> ${n} ימים.
  if (diffDay === 1) return 'לפני יום';
  if (diffDay === 2) return 'לפני יומיים';
  return `לפני ${diffDay} ימים`;
}
