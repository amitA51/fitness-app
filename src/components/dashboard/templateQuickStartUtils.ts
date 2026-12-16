import type { WorkoutTemplate } from '../../types';

export function parseLastUsedMs(lastUsed?: string | null): number | null {
  if (!lastUsed) return null;
  const ts = Date.parse(lastUsed);
  return Number.isFinite(ts) ? ts : null;
}

function isSameLocalDay(ts: number, now: number): boolean {
  const a = new Date(ts);
  const b = new Date(now);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

/**
 * Compute estimated workout duration in minutes from total template sets:
 * `totalSets * 2.5` rounded to the nearest 5 minutes, with a 15-minute floor.
 */
export function estimateTemplateMinutes(template: WorkoutTemplate): number {
  const exercises = template.exercises ?? [];
  let totalSets = 0;
  for (const ex of exercises) {
    const setsCount =
      typeof ex.targetSets === 'number' && Number.isFinite(ex.targetSets) && ex.targetSets > 0
        ? ex.targetSets
        : Array.isArray(ex.sets) && ex.sets.length > 0
          ? ex.sets.length
          : 3;
    totalSets += setsCount;
  }
  const rounded = Math.round((totalSets * 2.5) / 5) * 5;
  return Math.max(15, rounded);
}

/**
 * Smart Next-Up Rotation: when the lifter has at least 2 templates and has
 * completed at least one before, recommend the template done least recently
 * (or never used yet while others have been used), excluding any template
 * already done today whenever another template exists.
 */
export function pickRecommendedTemplateId(
  templates: readonly WorkoutTemplate[],
  now: number = Date.now()
): string | null {
  if (templates.length < 2) return null;

  const entries = templates.map((template, index) => {
    const lastUsedMs = parseLastUsedMs(template.lastUsed);
    return {
      template,
      index,
      lastUsedMs,
      doneToday: lastUsedMs !== null && isSameLocalDay(lastUsedMs, now),
    };
  });

  if (!entries.some((entry) => entry.lastUsedMs !== null)) {
    return null;
  }

  const notDoneToday = entries.filter((entry) => !entry.doneToday);
  const pool = notDoneToday.length > 0 ? notDoneToday : entries;

  const unusedInPool = pool.filter((entry) => entry.lastUsedMs === null);
  if (unusedInPool.length > 0) {
    unusedInPool.sort((a, b) => {
      if (a.template.isFavorite !== b.template.isFavorite) {
        return a.template.isFavorite ? -1 : 1;
      }
      return a.index - b.index;
    });
    return unusedInPool[0]?.template.id ?? null;
  }

  const sortedByOldest = pool.slice().sort((a, b) => {
    const diff = (a.lastUsedMs as number) - (b.lastUsedMs as number);
    if (diff !== 0) return diff;
    if (a.template.isFavorite !== b.template.isFavorite) {
      return a.template.isFavorite ? -1 : 1;
    }
    return a.index - b.index;
  });

  return sortedByOldest[0]?.template.id ?? null;
}

/**
 * Keep favorites first while promoting the recommended template to the front
 * of its group so it is immediately visible above the fold.
 */
export function orderTemplatesForStrip(
  templates: readonly WorkoutTemplate[],
  recommendedId: string | null
): WorkoutTemplate[] {
  const favorites: WorkoutTemplate[] = [];
  const regular: WorkoutTemplate[] = [];
  for (const template of templates) {
    if (template.isFavorite) favorites.push(template);
    else regular.push(template);
  }

  if (recommendedId) {
    const favIdx = favorites.findIndex((t) => t.id === recommendedId);
    if (favIdx > 0) {
      const [rec] = favorites.splice(favIdx, 1);
      if (rec) favorites.unshift(rec);
    } else {
      const regIdx = regular.findIndex((t) => t.id === recommendedId);
      if (regIdx > 0) {
        const [rec] = regular.splice(regIdx, 1);
        if (rec) regular.unshift(rec);
      }
    }
  }

  return [...favorites, ...regular];
}

export function relativeLastUsed(lastUsed?: string | null): string {
  if (!lastUsed) return 'מוכן להתחלה';
  const ts = parseLastUsedMs(lastUsed);
  if (ts === null) return 'מוכן להתחלה';
  const days = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
  if (days === 0) return 'בוצע היום';
  if (days === 1) return 'אתמול';
  if (days < 7) return `לפני ${days} ימים`;
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? 'לפני שבוע' : `לפני ${weeks} שבועות`;
}
