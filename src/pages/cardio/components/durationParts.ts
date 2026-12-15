export interface DurationParts {
  h: string;
  m: string;
  s: string;
}

export const EMPTY_DURATION: DurationParts = { h: '', m: '', s: '' };

/** Seconds from the three parts; null when nothing usable was typed. */
export function durationPartsToSec(parts: DurationParts): number | null {
  const h = Number(parts.h || 0);
  const m = Number(parts.m || 0);
  const s = Number(parts.s || 0);
  if (![h, m, s].every((n) => Number.isFinite(n) && n >= 0)) return null;
  const total = Math.round(h * 3600 + m * 60 + s);
  return total > 0 ? total : null;
}

export function secToDurationParts(totalSec: number): DurationParts {
  const sec = Math.max(0, Math.round(totalSec));
  return {
    h: sec >= 3600 ? String(Math.floor(sec / 3600)) : '',
    m: String(Math.floor((sec % 3600) / 60)),
    s: String(sec % 60).padStart(2, '0'),
  };
}
