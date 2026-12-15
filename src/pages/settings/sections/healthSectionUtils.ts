import type { HealthImportResult } from '../../../services/health/healthImport';
import type { HealthPlatform } from '../../../services/health/healthMapping';

export function formatHealthImportTime(epochMs: number | null): string | null {
  if (!epochMs) return null;
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('he-IL', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** One line on what an import did. */
export function importResultText(
  r: HealthImportResult,
  platform: HealthPlatform,
  firstImport: boolean
): string {
  if (r.error) return 'הייבוא נכשל. נסו שוב בעוד כמה דקות.';
  const parts: string[] = [];
  if (r.imported === 1) parts.push('נכנס אימון אחד.');
  else if (r.imported > 1) parts.push(`נכנסו ${r.imported} אימונים.`);
  if (r.updated === 1) parts.push('אימון קיים קיבל נתונים מהשעון.');
  else if (r.updated > 1) parts.push(`${r.updated} אימונים קיימים קיבלו נתונים מהשעון.`);
  if (r.weighIn) parts.push('נוספה שקילה.');
  if (parts.length > 0) return parts.join(' ');
  // HealthKit never says whether reading was allowed; an empty first import is
  // the one hint the user gets that the permission sheet was declined.
  if (firstImport && platform === 'ios') {
    return 'לא נמצאו אימונים בחודש האחרון. אם חסמתם את הגישה, פתחו בהגדרות האייפון: בריאות, גישה לנתונים ומכשירים.';
  }
  return 'אין אימונים חדשים.';
}
