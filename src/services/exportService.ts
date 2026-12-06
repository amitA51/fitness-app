import type { BodyWeightEntry, MealEntry, WorkoutSession } from '../types';
import { todayStr } from '../utils/dateUtils';
import { logger } from '../utils/logger';
import { exerciseVolume, setVolume } from '../utils/workoutMath';
import { STORES, dbGetAll } from './indexedDBCore';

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

  sessions.forEach((session) => {
    const date = session.date || new Date(session.startTime).toLocaleDateString('he-IL');
    session.exercises?.forEach((exercise) => {
      exercise.sets?.forEach((set) => {
        if (set.isWarmup) return;
        rows.push([
          date,
          exercise.exerciseName || exercise.id,
          set.setNumber.toString(),
          set.reps.toString(),
          set.weight.toString(),
          setVolume(set).toString(),
          set.rpe?.toString() || '',
          set.duration ? String(Math.round(set.duration)) : '',
          set.distanceKm ? set.distanceKm.toFixed(2) : '',
          set.avgHr ? String(set.avgHr) : '',
          set.notes || '',
        ]);
      });
    });
  });

  downloadCSV(headers, rows, `workout-history-${todayStr()}.csv`);
}

export function exportNutritionCSV(entries: MealEntry[]): void {
  const headers = ['תאריך', 'שם ארוחה', 'סוג', 'קלוריות', 'חלבון', 'פחמימות', 'שומן'];
  const rows: string[][] = [];

  entries.forEach((entry) => {
    entry.meals?.forEach((meal) => {
      rows.push([
        entry.date,
        entry.name,
        meal.name,
        meal.totalMacros.calories.toString(),
        meal.totalMacros.protein.toString(),
        meal.totalMacros.carbs.toString(),
        meal.totalMacros.fat.toString(),
      ]);
    });
  });

  downloadCSV(headers, rows, `nutrition-history-${todayStr()}.csv`);
}

export function exportBodyWeightCSV(entries: BodyWeightEntry[]): void {
  const headers = ['תאריך', 'משקל', 'הערות'];
  const rows = entries.map((e) => [e.date, e.weight.toString(), e.notes || '']);

  downloadCSV(headers, rows, `body-weight-${todayStr()}.csv`);
}

// Full weekly report as text (can be shared)
export async function generateWeeklyReport(): Promise<string> {
  const sessions = await dbGetAll<WorkoutSession>(STORES.WORKOUT_SESSIONS);
  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);

  const weekSessions = sessions
    .filter((s) => s.status === 'completed' && new Date(s.startTime) >= oneWeekAgo)
    .sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());

  const totalVolume = weekSessions.reduce((sum, s) => sum + (s.totalVolume || 0), 0);
  const totalDuration = weekSessions.reduce((sum, s) => sum + (s.duration || 0), 0);
  const totalSets = weekSessions.reduce(
    (sum, s) =>
      sum +
      (s.exercises || []).reduce(
        (es, ex) => es + (ex.sets || []).filter((set) => set.isCompleted && !set.isWarmup).length,
        0
      ),
    0
  );

  const muscleGroups = new Set<string>();
  weekSessions.forEach((s) =>
    (s.exercises || []).forEach((e) => {
      const m = e.muscleGroup || e.targetMuscle;
      if (m) muscleGroups.add(m);
    })
  );

  const avgDuration =
    weekSessions.length > 0 ? Math.round(totalDuration / 60 / weekSessions.length) : 0;

  const exerciseDetails = weekSessions
    .map((s) => {
      const date = new Date(s.startTime).toLocaleDateString('he-IL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      });
      const exercises = (s.exercises || [])
        .map((e) => {
          const vol = exerciseVolume(e);
          return `  • ${e.exerciseName}: ${vol.toLocaleString()} ק"ג`;
        })
        .join('\n');
      return `${date}:\n${exercises}`;
    })
    .join('\n\n');

  return `דוח שבועי · SparkOS Fitness

תקופה: ${new Date(oneWeekAgo).toLocaleDateString('he-IL')} — ${new Date().toLocaleDateString('he-IL')}

סיכום:
אימונים: ${weekSessions.length}
זמן ממוצע: ${avgDuration} דקות
נפח כולל: ${totalVolume.toLocaleString()} ק"ג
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

function downloadCSV(headers: string[], rows: string[][], filename: string): void {
  const bom = '\uFEFF'; // BOM for Hebrew support in Excel
  const csv =
    bom +
    [
      headers.map(escapeCSVCell).join(','),
      ...rows.map((row) => row.map(escapeCSVCell).join(',')),
    ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Trigger a browser download of a cloud DSAR account export payload as a
 * timestamped JSON file (`sparkos-cloud-data-YYYY-MM-DD.json`).
 */
export function downloadCloudDsarExport(payload: unknown): string {
  const filename = `sparkos-cloud-data-${todayStr()}.json`;
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  return filename;
}

// Share via Web Share API
export async function shareReport(reportText: string): Promise<boolean> {
  if (!navigator.share) return false;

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
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    logger.app.debug('copyToClipboard failed', err);
    return false;
  }
}
