// workoutShareCard — renders the workout summary as a shareable Obsidian
// athletic PNG card (Strava / Hevy / Apple Fitness+ flex-card pattern).
//
// Pure canvas composition — no html2canvas/DOM rasterization — so output is
// crisp at 1080x1350 (4:5 portrait) with zero layout drift. Fresh Steel /
// Obsidian tokens are read live from :root with dark-surface fallbacks so the
// card always renders as a deep Obsidian athletic graphic regardless of theme.
// Web fonts are awaited before drawing so canvas never falls back silently.

import { translateMuscle } from '../constants/muscleNames';
import type { PersonalItem } from '../types';

export interface WorkoutShareTopLift {
  exerciseName: string;
  weight: number;
  reps: number;
}

export interface WorkoutShareStats {
  totalVolume: number;
  totalSets: number;
  durationSec: number;
  prsCount: number;
  /** Workout title (e.g. "חזה + כתפיים" or "אימון כוח"). */
  title?: string;
  /** Number of exercises performed in the session. */
  exerciseCount?: number;
  /** Standout best working set to spotlight on the card. */
  topLift?: WorkoutShareTopLift | null;
  /** Worked muscle groups (raw catalog keys or Hebrew labels). */
  muscles?: string[];
  /** Optional session date (Date or ISO string); overridden by opts.date if passed. */
  date?: Date | string;
  /**
   * Replaces the volume hero — a run highlights kilometres, not "0 ק״ג".
   * `secondary` replaces the working-sets column ("5:31" / "דק׳/ק״מ").
   */
  hero?: { value: string; label: string; secondary?: { value: string; label: string } };
}

/** 4:5 portrait — fills Instagram / WhatsApp Status / X previews cleanly. */
const CARD_W = 1080;
const CARD_H = 1350;

const SHARE_DATE_FORMATTER =
  typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
    ? new Intl.DateTimeFormat('he-IL', { dateStyle: 'long' })
    : null;

const SHARE_VOLUME_FORMATTER =
  typeof Intl !== 'undefined' && typeof Intl.NumberFormat === 'function'
    ? new Intl.NumberFormat('he-IL')
    : null;

function readToken(name: string, fallback: string): string {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
}

function resolveDate(input?: Date | string): Date {
  if (input instanceof Date && !Number.isNaN(input.getTime())) return input;
  if (typeof input === 'string' && input.trim().length > 0) {
    const parsed = new Date(input);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date();
}

function formatDateFilenamePart(date: Date): string {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

async function ensureFonts(): Promise<void> {
  try {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts?.load) return;
    // Sample Hebrew + Latin/numeric glyphs so both webfont subsets load before canvas draw.
    await Promise.all([
      fonts.load('700 180px "Bricolage Grotesque"', 'SPARKOS 12345'),
      fonts.load('800 180px Assistant', 'אימון 12345'),
      fonts.load('700 64px Assistant', 'סיכום אימון כוח'),
      fonts.load('600 40px Assistant', 'ק״ג נפח סטים'),
    ]);
    await fonts.ready;
  } catch {
    // Font API unavailable/blocked -> system fallback still renders legibly.
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function colorToRgba(color: string, alpha: number): string {
  const trimmed = color.trim();
  const hexMatch = /^#?([0-9a-f]{6})$/i.exec(trimmed);
  if (hexMatch) {
    const n = Number.parseInt(hexMatch[1] ?? '000000', 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i.exec(trimmed);
  if (rgbMatch) {
    return `rgba(${rgbMatch[1]}, ${rgbMatch[2]}, ${rgbMatch[3]}, ${alpha})`;
  }
  return trimmed;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = text.trim();
  if (!clean) return '';
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  const ellipsis = '...';
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${clean.slice(0, mid).trimEnd()}${ellipsis}`;
    if (ctx.measureText(candidate).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${clean.slice(0, Math.max(1, lo)).trimEnd()}${ellipsis}`;
}

function formatDurationColumn(durationSec: number): { value: string; label: string } {
  const totalMinutes = Math.max(1, Math.round(durationSec / 60));
  if (totalMinutes >= 60) {
    const hours = Math.floor(totalMinutes / 60);
    const remMin = totalMinutes % 60;
    return {
      value: `${hours}:${String(remMin).padStart(2, '0')}`,
      label: 'שעות',
    };
  }
  return {
    value: String(totalMinutes),
    label: totalMinutes === 1 ? 'דקה' : 'דקות',
  };
}

function normalizeMuscles(rawMuscles?: string[]): string[] {
  if (!rawMuscles || rawMuscles.length === 0) return [];
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawMuscles) {
    const label = translateMuscle(raw);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    unique.push(label);
  }
  const meaningful = unique.filter((label) => label !== 'אחר');
  return (meaningful.length > 0 ? meaningful : unique).slice(0, 5);
}

/** Draw a geometric 4-point athletic emblem for the PR badge (no emoji glyphs). */
function drawPrEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.42;
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/**
 * Renders the Obsidian athletic workout share card. Returns null when canvas
 * is unavailable (SSR, headless tests without canvas, exotic webviews).
 */
export async function renderWorkoutShareCard(
  stats: WorkoutShareStats,
  opts?: { date?: Date }
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined') return null;
  try {
    await ensureFonts();

    const accent = readToken('--fs-accent', '#4ddcbb');
    const accent2 = readToken('--fs-accent-2', '#2c7f91');
    // Signal lime is strictly reserved for the PR celebration badge (prsCount > 0).
    const signal = readToken('--fs-signal', '#e2fb70');
    const ink = '#f4f7f6';
    const muted = 'rgba(244, 247, 246, 0.66)';
    const subtle = 'rgba(244, 247, 246, 0.46)';
    const bgTop = '#070a0b';
    const bgBottom = '#0e1518';
    const trayBg = 'rgba(255, 255, 255, 0.045)';
    const trayBorder = 'rgba(255, 255, 255, 0.10)';

    const canvas = document.createElement('canvas');
    canvas.width = CARD_W;
    canvas.height = CARD_H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // ── 1. Deep Obsidian base gradient + top mint atmospheric spotlight ───
    const baseGrad = ctx.createLinearGradient(0, 0, 0, CARD_H);
    baseGrad.addColorStop(0, bgTop);
    baseGrad.addColorStop(1, bgBottom);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    const glow = ctx.createRadialGradient(CARD_W / 2, 110, 30, CARD_W / 2, 110, 680);
    glow.addColorStop(0, colorToRgba(accent, 0.2));
    glow.addColorStop(0.55, colorToRgba(accent2, 0.07));
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    // Subtle top brand mint accent beam
    const beamGrad = ctx.createLinearGradient(80, 0, CARD_W - 80, 0);
    beamGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    beamGrad.addColorStop(0.25, colorToRgba(accent2, 0.75));
    beamGrad.addColorStop(0.5, accent);
    beamGrad.addColorStop(0.75, colorToRgba(accent2, 0.75));
    beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 0, CARD_W, 8);

    // Crisp outer architectural frame
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    roundRect(ctx, 36, 36, CARD_W - 72, CARD_H - 72, 42);
    ctx.stroke();

    // ── 2. Header row: Date (RTL start = right) + SPARKOS wordmark (left) ──
    const date = resolveDate(opts?.date ?? stats.date);
    let dateLine = '';
    try {
      dateLine = SHARE_DATE_FORMATTER
        ? SHARE_DATE_FORMATTER.format(date)
        : date.toLocaleDateString();
    } catch {
      dateLine = date.toLocaleDateString();
    }

    // Left: Sparkos geometric wordmark + mint dot (LTR)
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(96, 108, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = '700 30px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
    ctx.fillText('SPARKOS', 116, 109);
    ctx.restore();

    // Right: formatted Hebrew date
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = muted;
    ctx.font = '600 28px Assistant, system-ui, sans-serif';
    ctx.fillText(dateLine, CARD_W - 84, 109);
    ctx.restore();

    // Header separator
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(84, 152, CARD_W - 168, 1.5);

    // ── 3. Kicker badge + Workout Title ───────────────────────────────────
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';

    const kicker = 'סיכום אימון';
    ctx.font = '700 26px Assistant, system-ui, sans-serif';
    const kickerW = ctx.measureText(kicker).width + 52;
    const kickerH = 48;
    const kickerX = (CARD_W - kickerW) / 2;
    const kickerY = 186;
    ctx.fillStyle = colorToRgba(accent, 0.14);
    roundRect(ctx, kickerX, kickerY, kickerW, kickerH, kickerH / 2);
    ctx.fill();
    ctx.strokeStyle = colorToRgba(accent, 0.36);
    ctx.lineWidth = 1.5;
    roundRect(ctx, kickerX, kickerY, kickerW, kickerH, kickerH / 2);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textBaseline = 'middle';
    ctx.fillText(kicker, CARD_W / 2, kickerY + kickerH / 2 + 1);
    ctx.textBaseline = 'alphabetic';

    const workoutTitle = stats.title?.trim() || (stats.hero ? 'אימון אירובי' : 'אימון כוח');
    ctx.fillStyle = ink;
    ctx.font = '700 56px Assistant, system-ui, sans-serif';
    ctx.fillText(fitText(ctx, workoutTitle, CARD_W - 168), CARD_W / 2, 304);

    // ── 4. Big Kinetic Hero Stat ──────────────────────────────────────────
    let heroValue: string;
    let heroLabel: string;
    if (stats.hero) {
      heroValue = stats.hero.value;
      heroLabel = stats.hero.label;
    } else if (stats.totalVolume > 0) {
      heroValue = SHARE_VOLUME_FORMATTER
        ? SHARE_VOLUME_FORMATTER.format(stats.totalVolume)
        : String(stats.totalVolume);
      heroLabel = 'ק״ג נפח כולל';
    } else {
      heroValue = String(stats.totalSets);
      heroLabel = stats.totalSets === 1 ? 'סט עבודה' : 'סטים הושלמו';
    }

    const heroFontSize = heroValue.length > 7 ? 148 : heroValue.length > 5 ? 172 : 196;
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = ink;
    ctx.font = `700 ${heroFontSize}px "Bricolage Grotesque", Assistant, system-ui, sans-serif`;
    ctx.fillText(heroValue, CARD_W / 2, 520);
    ctx.restore();

    ctx.fillStyle = muted;
    ctx.font = '600 38px Assistant, system-ui, sans-serif';
    ctx.fillText(heroLabel, CARD_W / 2, 582);

    // Accent bar beneath hero label
    ctx.fillStyle = accent;
    roundRect(ctx, CARD_W / 2 - 64, 616, 128, 5, 3);
    ctx.fill();

    // ── 5. Recessed Obsidian KPI Tray (duration / working sets / exercises) ─
    const trayX = 84;
    const trayY = 666;
    const trayW = CARD_W - 168;
    const trayH = 168;

    ctx.fillStyle = trayBg;
    roundRect(ctx, trayX, trayY, trayW, trayH, 28);
    ctx.fill();
    ctx.strokeStyle = trayBorder;
    ctx.lineWidth = 1.5;
    roundRect(ctx, trayX, trayY, trayW, trayH, 28);
    ctx.stroke();

    const durationCol = formatDurationColumn(stats.durationSec);
    const setsCol = stats.hero?.secondary
      ? stats.hero.secondary
      : {
          value: String(stats.totalSets),
          label: stats.totalSets === 1 ? 'סט עבודה' : 'סטים עבודה',
        };
    const hasExercisesCol = typeof stats.exerciseCount === 'number' && stats.exerciseCount > 0;
    const kpiCols: Array<{ value: string; label: string }> = [
      durationCol,
      setsCol,
      ...(hasExercisesCol
        ? [
            {
              value: String(stats.exerciseCount),
              label: stats.exerciseCount === 1 ? 'תרגיל' : 'תרגילים',
            },
          ]
        : []),
    ];

    const colW = trayW / kpiCols.length;
    // RTL visual order: index 0 sits on the right (inline-start), last on the left.
    kpiCols.forEach((col, index) => {
      const centerX = trayX + trayW - colW * (index + 0.5);

      if (index > 0) {
        const dividerX = trayX + trayW - colW * index;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.fillRect(dividerX, trayY + 34, 1.5, trayH - 68);
      }

      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.fillStyle = ink;
      ctx.font = '700 62px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
      ctx.fillText(col.value, centerX, trayY + 90);
      ctx.restore();

      ctx.fillStyle = muted;
      ctx.font = '600 26px Assistant, system-ui, sans-serif';
      ctx.fillText(col.label, centerX, trayY + 136);
    });

    // ── 6. Dynamic Lower Stack (Top Lift + Muscle Chips + PR Badge) ───────
    let cursorY = trayY + trayH + 30;

    // 6a. Top lift / best set spotlight
    if (stats.topLift?.exerciseName.trim() && stats.topLift.weight > 0) {
      const stripH = 112;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
      roundRect(ctx, trayX, cursorY, trayW, stripH, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
      ctx.lineWidth = 1.5;
      roundRect(ctx, trayX, cursorY, trayW, stripH, 24);
      ctx.stroke();

      // Inline-start (right in RTL) mint accent bar
      ctx.fillStyle = accent;
      roundRect(ctx, trayX + trayW - 10, cursorY + 20, 5, stripH - 40, 3);
      ctx.fill();

      // Left side (anchored left, RTL Hebrew bidi so "100 ק״ג × 8" reads cleanly right-to-left)
      const liftMetric = `${stats.topLift.weight} ק״ג × ${stats.topLift.reps}`;
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = accent;
      ctx.font = '700 36px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
      const metricWidth = ctx.measureText(liftMetric).width;
      ctx.fillText(liftMetric, trayX + 34, cursorY + stripH / 2 + 2);
      ctx.restore();

      // Right side (RTL): kicker + exercise name (strip catalog bilingual pipe if present)
      const topLiftDisplayName =
        stats.topLift.exerciseName.split('|')[0]?.trim() || stats.topLift.exerciseName;
      const nameMaxW = Math.max(240, trayW - metricWidth - 110);
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = muted;
      ctx.font = '600 22px Assistant, system-ui, sans-serif';
      ctx.fillText('הסט החזק באימון', trayX + trayW - 34, cursorY + 42);

      ctx.fillStyle = ink;
      ctx.font = '700 32px Assistant, system-ui, sans-serif';
      ctx.fillText(fitText(ctx, topLiftDisplayName, nameMaxW), trayX + trayW - 34, cursorY + 84);
      ctx.restore();

      cursorY += stripH + 28;
    }

    // 6b. Worked muscle group chips
    const muscles = normalizeMuscles(stats.muscles);
    if (muscles.length > 0) {
      ctx.font = '600 25px Assistant, system-ui, sans-serif';
      const chipH = 52;
      const chipGap = 14;
      const chipPadX = 28;
      const measured = muscles.map((label) => ({
        label,
        w: ctx.measureText(label).width + chipPadX * 2,
      }));
      // Trim chips that would exceed tray width so the row always stays clean and centered.
      const row: typeof measured = [];
      let totalRowW = 0;
      for (const item of measured) {
        const nextW = totalRowW + (row.length > 0 ? chipGap : 0) + item.w;
        if (nextW > trayW) break;
        row.push(item);
        totalRowW = nextW;
      }

      if (row.length > 0) {
        let chipRightX = (CARD_W + totalRowW) / 2;
        for (const chip of row) {
          const cx = chipRightX - chip.w;
          ctx.fillStyle = colorToRgba(accent, 0.12);
          roundRect(ctx, cx, cursorY, chip.w, chipH, chipH / 2);
          ctx.fill();
          ctx.strokeStyle = colorToRgba(accent, 0.34);
          ctx.lineWidth = 1.5;
          roundRect(ctx, cx, cursorY, chip.w, chipH, chipH / 2);
          ctx.stroke();

          ctx.fillStyle = ink;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(chip.label, cx + chip.w / 2, cursorY + chipH / 2 + 1);
          chipRightX = cx - chipGap;
        }
        ctx.textBaseline = 'alphabetic';
        cursorY += chipH + 28;
      }
    }

    // 6c. PR celebration badge — --fs-signal (#e2fb70) ONLY when prsCount > 0!
    if (stats.prsCount > 0) {
      const prLabel =
        stats.prsCount === 1 ? 'שיא אישי חדש' : `${stats.prsCount} שיאים אישיים חדשים`;
      ctx.font = '700 36px Assistant, system-ui, sans-serif';
      const textW = ctx.measureText(prLabel).width;
      const emblemSpace = 44;
      const padX = 44;
      const boxW = Math.min(trayW, textW + emblemSpace + padX * 2);
      const boxH = 84;
      const bx = (CARD_W - boxW) / 2;
      const by = Math.min(cursorY + 6, CARD_H - 196);

      ctx.fillStyle = colorToRgba(signal, 0.16);
      roundRect(ctx, bx, by, boxW, boxH, boxH / 2);
      ctx.fill();
      ctx.strokeStyle = colorToRgba(signal, 0.72);
      ctx.lineWidth = 2.5;
      roundRect(ctx, bx, by, boxW, boxH, boxH / 2);
      ctx.stroke();

      // Emblem on inline-start (right side inside pill)
      drawPrEmblem(ctx, bx + boxW - padX - 10, by + boxH / 2, 13, signal);

      ctx.fillStyle = signal;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prLabel, CARD_W / 2 - 14, by + boxH / 2 + 2);
      ctx.textBaseline = 'alphabetic';
    }

    // ── 7. Footer Brand Signature ─────────────────────────────────────────
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(84, CARD_H - 106, CARD_W - 168, 1.5);

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = subtle;
    ctx.font = '600 24px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
    ctx.fillText('SparkOS Fitness', CARD_W / 2, CARD_H - 68);
    ctx.restore();

    return canvas;
  } catch {
    return null;
  }
}

/**
 * Renders the share card to a PNG data URL for live previewing or saving on any device.
 * Returns null if canvas rendering is unavailable.
 */
export async function renderWorkoutShareCardDataUrl(
  stats: WorkoutShareStats,
  opts?: { date?: Date }
): Promise<string | null> {
  const canvas = await renderWorkoutShareCard(stats, opts);
  if (!canvas) return null;
  try {
    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      if (typeof canvas.toBlob !== 'function') {
        resolve(null);
        return;
      }
      canvas.toBlob((b) => resolve(b), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

/**
 * True when the current browser supports sharing a PNG file via the OS share sheet.
 */
export function canNativeShareCard(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({
      files: [new File([], 'workout-summary.png', { type: 'image/png' })],
    });
  } catch {
    return false;
  }
}

/**
 * Outcome of an image-share attempt. Only `unsupported` should trigger a
 * fallback — after `cancelled` popping another share sheet or download would
 * feel hostile (the user just dismissed the sheet).
 */
export type ShareCardResult = 'shared' | 'cancelled' | 'unsupported';

/**
 * Try to share the summary as a PNG image via Web Share API. Never throws.
 */
export async function shareWorkoutCard(
  stats: WorkoutShareStats,
  _item?: PersonalItem
): Promise<ShareCardResult> {
  if (!canNativeShareCard()) return 'unsupported';

  const date = resolveDate(stats.date);
  const canvas = await renderWorkoutShareCard(stats, { date });
  if (!canvas) return 'unsupported';
  const blob = await canvasToBlob(canvas);
  if (!blob) return 'unsupported';

  try {
    const filename = `sparkos-workout-${formatDateFilenamePart(date)}.png`;
    const file = new File([blob], filename, { type: 'image/png' });
    await navigator.share({
      files: [file],
      title: stats.title?.trim() ? `סיכום אימון · ${stats.title.trim()}` : 'סיכום אימון',
    });
    return 'shared';
  } catch {
    // User-cancel rejects here — report cancelled so callers don't pop a second sheet.
    return 'cancelled';
  }
}

/**
 * Instant PNG download fallback for desktop & browsers without native file share.
 * Never throws; returns true if the download trigger succeeded.
 */
export async function downloadWorkoutCard(
  stats: WorkoutShareStats,
  opts?: { date?: Date; filename?: string }
): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const date = resolveDate(opts?.date ?? stats.date);
  const canvas = await renderWorkoutShareCard(stats, { date });
  if (!canvas) return false;

  const filename = opts?.filename ?? `sparkos-workout-${formatDateFilenamePart(date)}.png`;
  const blob = await canvasToBlob(canvas);

  try {
    let href: string | null = null;
    let revoke = false;

    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      href = URL.createObjectURL(blob);
      revoke = true;
    } else if (typeof canvas.toDataURL === 'function') {
      href = canvas.toDataURL('image/png');
    }

    if (!href) return false;

    const anchor = document.createElement('a');
    anchor.href = href;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    if (revoke) {
      window.setTimeout(() => URL.revokeObjectURL(href as string), 1000);
    }
    return true;
  } catch {
    return false;
  }
}

export type ShareOrDownloadResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

/**
 * Share natively via OS share sheet when file-sharing is supported, else
 * trigger an instant PNG download. Never downloads after user cancellation.
 */
export async function shareOrDownloadWorkoutCard(
  stats: WorkoutShareStats,
  opts?: { date?: Date; filename?: string }
): Promise<ShareOrDownloadResult> {
  const shareResult = await shareWorkoutCard(stats);
  if (shareResult === 'shared') return 'shared';
  if (shareResult === 'cancelled') return 'cancelled';

  const downloaded = await downloadWorkoutCard(stats, opts);
  return downloaded ? 'downloaded' : 'failed';
}
