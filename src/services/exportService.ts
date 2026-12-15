import type { BodyWeightEntry, MealEntry, WorkoutSession } from '../types';
import { todayStr } from '../utils/dateUtils';
import { logger } from '../utils/logger';
import { exerciseVolume, setVolume } from '../utils/workoutMath';
import { STORES, dbGetAll } from './indexedDBCore';

const HE_DATE_FORMATTER = new Intl.DateTimeFormat('he-IL');
const HE_LONG_DATE_FORMATTER = new Intl.DateTimeFormat('he-IL', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

function formatHeDate(date: Date, formatter: Intl.DateTimeFormat): string {
  return Number.isNaN(date.getTime()) ? '' : formatter.format(date);
}

// CSV Export
export function exportWorkoutHistoryCSV(sessions: WorkoutSession[]): void {
  const headers = [
    'תאריך',
    'תרגיל',
    'סט',
    'חזרות',
    'משקל',
    'נפח',
    'RPE',
    'זמן (שניות)',
    'מרחק (ק״מ)',
    'דופק ממוצע',
    'הערות',
  ];
  const rows: string[][] = [];

  for (const session of sessions) {
    const date = session.date || formatHeDate(new Date(session.startTime), HE_DATE_FORMATTER);
    for (const exercise of session.exercises ?? []) {
      for (const set of exercise.sets ?? []) {
        if (set.isWarmup) continue;
        rows.push([
          date,
          exercise.exerciseName || exercise.id || '',
          String(set.setNumber ?? ''),
          String(set.reps ?? 0),
          String(set.weight ?? 0),
          String(setVolume(set)),
          set.rpe != null ? String(set.rpe) : '',
          set.duration ? String(Math.round(set.duration)) : '',
          set.distanceKm ? set.distanceKm.toFixed(2) : '',
          set.avgHr ? String(set.avgHr) : '',
          set.notes || '',
        ]);
      }
    }
  }

  downloadCSV(headers, rows, `workout-history-${todayStr()}.csv`);
}

export function exportNutritionCSV(entries: MealEntry[]): void {
  const headers = ['תאריך', 'שם ארוחה', 'סוג', 'קלוריות', 'חלבון', 'פחמימות', 'שומן'];
  const rows: string[][] = [];

  for (const entry of entries) {
    for (const meal of entry.meals ?? []) {
      const macros = meal.totalMacros;
      rows.push([
        entry.date || '',
        entry.name || '',
        meal.name || '',
        String(macros?.calories ?? 0),
        String(macros?.protein ?? 0),
        String(macros?.carbs ?? 0),
        String(macros?.fat ?? 0),
      ]);
    }
  }

  downloadCSV(headers, rows, `nutrition-history-${todayStr()}.csv`);
}

export function exportBodyWeightCSV(entries: BodyWeightEntry[]): void {
  const headers = ['תאריך', 'משקל', 'הערות'];
  const rows = entries.map((e) => [e.date || '', String(e.weight ?? ''), e.notes || '']);

  downloadCSV(headers, rows, `body-weight-${todayStr()}.csv`);
}

// Full weekly report as text (can be shared)
export async function generateWeeklyReport(): Promise<string> {
  const sessions = await dbGetAll<WorkoutSession>(STORES.WORKOUT_SESSIONS);
  const now = new Date();
  const oneWeekAgo = new Date(now);
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  const oneWeekAgoMs = oneWeekAgo.getTime();

  const weekSessions = sessions
    .filter((s) => s.status === 'completed' && new Date(s.startTime).getTime() >= oneWeekAgoMs)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  let totalVolume = 0;
  let totalDuration = 0;
  let totalSets = 0;
  const muscleGroups = new Set<string>();
  const detailBlocks: string[] = [];

  for (const s of weekSessions) {
    totalVolume += s.totalVolume || 0;
    totalDuration += s.duration || 0;

    const date = formatHeDate(new Date(s.startTime), HE_LONG_DATE_FORMATTER);
    const exerciseLines: string[] = [];

    for (const e of s.exercises ?? []) {
      const m = e.muscleGroup || e.targetMuscle;
      if (m) muscleGroups.add(m);

      for (const set of e.sets ?? []) {
        if (set.isCompleted && !set.isWarmup) totalSets++;
      }

      const vol = exerciseVolume(e);
      exerciseLines.push(`  • ${e.exerciseName || e.id}: ${vol.toLocaleString()} ק״ג`);
    }

    detailBlocks.push(`${date}:\n${exerciseLines.join('\n')}`);
  }

  const avgDuration =
    weekSessions.length > 0 ? Math.round(totalDuration / 60 / weekSessions.length) : 0;
  const exerciseDetails = detailBlocks.join('\n\n');

  return `דוח שבועי · SparkOS Fitness

תקופה: ${formatHeDate(oneWeekAgo, HE_DATE_FORMATTER)} — ${formatHeDate(now, HE_DATE_FORMATTER)}

סיכום:
אימונים: ${weekSessions.length}
זמן ממוצע: ${avgDuration} דקות
נפח כולל: ${totalVolume.toLocaleString()} ק״ג
סטים: ${totalSets}
שרירים: ${Array.from(muscleGroups).join(', ')}

פירוט אימונים:
${exerciseDetails || 'אין אימונים השבוע'}`;
}

// Helper functions

/** Escape a CSV cell per RFC 4180: double internal quotes, wrap in quotes,
 *  and neutralize formula-injection characters (=, +, -, @, tab, CR). */
function escapeCSVCell(cell: string): string {
  let safe = cell;
  // Neutralize formula injection: prefix with a single-quote if the cell
  // starts with a character that spreadsheet apps interpret as a formula.
  if (/^[=+\-@\t\r]/.test(safe)) {
    safe = `'${safe}`;
  }
  // RFC 4180: double any embedded quotes, then wrap in quotes.
  return `"${safe.replace(/"/g, '""')}"`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  try {
    document.body.appendChild(a);
    a.click();
  } finally {
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function downloadCSV(headers: string[], rows: string[][], filename: string): void {
  const bom = '\uFEFF'; // BOM for Hebrew support in Excel
  const csv =
    bom +
    [
      headers.map(escapeCSVCell).join(','),
      ...rows.map((row) => row.map(escapeCSVCell).join(',')),
    ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, filename);
}

/**
 * Trigger a browser download of a cloud DSAR account export payload as a
 * timestamped JSON file (`sparkos-cloud-data-YYYY-MM-DD.json`).
 */
export function downloadCloudDsarExport(payload: unknown): string {
  const filename = `sparkos-cloud-data-${todayStr()}.json`;
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, filename);

  return filename;
}

// Share via Web Share API
export async function shareReport(reportText: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.share) return false;

  try {
    await navigator.share({
      title: 'SparkOS Fitness - דוח אימונים',
      text: reportText,
    });
    return true;
  } catch (err) {
    logger.app.debug('shareReport failed', err);
    return false;
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    logger.app.debug('copyToClipboard failed', err);
    return false;
  }
}
