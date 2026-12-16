// ============================================================================
// formCheck/formReportCard — shareable 4:5 (1080×1350) Obsidian Form Report
// Card rendered purely via Canvas 2D (RTL-safe, zero emojis, SparkOS brand).
// ----------------------------------------------------------------------------
// Displays Exercise Name, radial Form Score ring, Clean Reps, Tempo / VBT RIR
// badge, drawn Bar Path Trajectory preview (when available), and Top Coaching
// Takeaway — with Web Share API file sharing + 1-tap PNG download fallback.
// ============================================================================

import type { BarPathPoint, SetBarPathSummary } from './barPath';
import type { RirZone } from './report';

/** 4:5 portrait — fills Instagram / WhatsApp Status / Stories cleanly. */
export const FORM_CARD_WIDTH = 1080;
export const FORM_CARD_HEIGHT = 1350;

export interface FormReportCardData {
  /** Hebrew or catalog bilingual ("עברית | English") exercise name. */
  readonly exerciseName: string;
  /** 0–100 Form Accuracy Score, or null for count-only sets. */
  readonly score: number | null;
  /** Number of clean reps among judged reps. */
  readonly cleanReps?: number;
  /** Total judged reps. */
  readonly judgedReps?: number;
  /** Fallback total reps (e.g. count-only sets). */
  readonly totalReps?: number;
  /** Hold duration in seconds (for planks). */
  readonly holdSeconds?: number;
  /** Mean rep duration in seconds. */
  readonly tempoAvgS?: number | null;
  /** Mean eccentric phase duration in seconds. */
  readonly avgEccentricS?: number | null;
  /** Mean concentric phase duration in seconds. */
  readonly avgConcentricS?: number | null;
  /** Concise Hebrew VBT RIR estimate (e.g. "1–2 חזרות במאגר"). */
  readonly rirEstimateHe?: string | null;
  readonly rirZone?: RirZone | null;
  /** Compact set bar-path summary (renders Rep 1 vs Final Rep trajectory preview). */
  readonly barPath?: SetBarPathSummary | null;
  /** Top coaching takeaway in concise Hebrew. */
  readonly takeawayHe: string;
  /** Optional session timestamp (Date or ISO string). */
  readonly date?: Date | string;
}

export type FormCardShareResult = 'shared' | 'cancelled' | 'unsupported';
export type FormCardExportResult = 'shared' | 'downloaded' | 'cancelled' | 'failed';

const DATE_FORMATTER =
  typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
    ? new Intl.DateTimeFormat('he-IL', { dateStyle: 'long' })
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

function splitExerciseName(raw: string): { readonly hebrew: string; readonly english: string } {
  const idx = raw.indexOf('|');
  if (idx < 0) return { hebrew: raw.trim(), english: '' };
  return {
    hebrew: raw.slice(0, idx).trim(),
    english: raw.slice(idx + 1).trim(),
  };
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

function drawRoundedRect(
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

function measureWidth(ctx: CanvasRenderingContext2D, text: string): number {
  return typeof ctx.measureText === 'function' ? ctx.measureText(text).width : text.length * 16;
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  const clean = text.trim();
  if (!clean) return '';
  if (measureWidth(ctx, clean) <= maxWidth) return clean;
  const ellipsis = '...';
  let lo = 0;
  let hi = clean.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${clean.slice(0, mid).trimEnd()}${ellipsis}`;
    if (measureWidth(ctx, candidate) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${clean.slice(0, Math.max(1, lo)).trimEnd()}${ellipsis}`;
}

function wrapTwoLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (measureWidth(ctx, candidate) <= maxWidth) {
      current = candidate;
    } else if (!current) {
      lines.push(fitText(ctx, word, maxWidth));
    } else {
      lines.push(current);
      current = word;
      if (lines.length === 1) continue;
    }
    if (lines.length >= 2) break;
  }
  if (current && lines.length < 2) {
    lines.push(current);
  } else if (lines.length === 2 && current) {
    const lastIdx = words.indexOf(current);
    const tail = lastIdx >= 0 ? words.slice(lastIdx).join(' ') : current;
    lines[1] = fitText(ctx, `${lines[1]} ${tail}`, maxWidth);
  }
  if (lines[1]) lines[1] = fitText(ctx, lines[1], maxWidth);
  return lines;
}

async function ensureFonts(): Promise<void> {
  try {
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    if (!fonts?.load) return;
    await Promise.all([
      fonts.load('700 120px "Bricolage Grotesque"', 'SPARKOS 100%'),
      fonts.load('700 56px Assistant', 'דוח טכניקה סקוואט'),
      fonts.load('600 30px Assistant', 'חזרות נקיות קצב ממוצע'),
    ]);
    await fonts.ready;
  } catch {
    // Font loading unavailable in headless / older environments -> system fallback renders cleanly.
  }
}

function gradeCaptionHe(score: number | null): string {
  if (score === null) return 'ספירה בלבד';
  if (score >= 90) return 'טכניקה נקייה';
  if (score >= 70) return 'ביצוע יציב';
  return 'דגש לשיפור';
}

function drawBarPathPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  barPath: SetBarPathSummary,
  accent: string,
  warn: string,
  ink: string,
  muted: string
): void {
  ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
  drawRoundedRect(ctx, x, y, w, h, 28);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, x, y, w, h, 28);
  ctx.stroke();

  // Left side: trajectory stage box; Right side (RTL inline-start): metrics & legend.
  const plotX = x + 28;
  const plotY = y + 24;
  const plotW = 360;
  const plotH = h - 48;

  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  drawRoundedRect(ctx, plotX, plotY, plotW, plotH, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, plotX, plotY, plotW, plotH, 20);
  ctx.stroke();

  const firstPts = barPath.firstRep.points;
  const lastPts = barPath.lastRep?.points ?? null;
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const scan = (pts: readonly BarPathPoint[]) => {
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
  };
  scan(firstPts);
  if (lastPts && lastPts.length >= 2) scan(lastPts);

  const spanX = Math.max(maxX - minX, 0.08);
  const spanY = Math.max(maxY - minY, 0.12);
  const padX = 34;
  const padY = 20;
  const scale = Math.min((plotW - padX * 2) / spanX, (plotH - padY * 2) / spanY);
  const midX = (minX + maxX) * 0.5;
  const midY = (minY + maxY) * 0.5;
  const mapX = (px: number) => plotX + plotW * 0.5 + (px - midX) * scale;
  const mapY = (py: number) => plotY + plotH * 0.5 + (py - midY) * scale;

  const firstStart = firstPts[0] as BarPathPoint;
  const plumbX = mapX(firstStart.x);

  // Plumb line
  ctx.save();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([6, 6]);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(plumbX, plotY + 12);
  ctx.lineTo(plumbX, plotY + plotH - 12);
  ctx.stroke();
  if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);

  // Rep 1 glow + solid mint curve
  const traceCurve = (pts: readonly BarPathPoint[]) => {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const cx = mapX(p.x);
      const cy = mapY(p.y);
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
  };

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = colorToRgba(accent, 0.26);
  ctx.lineWidth = 10;
  traceCurve(firstPts);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  traceCurve(firstPts);

  const degraded =
    barPath.lastRep != null &&
    (barPath.lastRep.straightnessScore <= barPath.firstRep.straightnessScore - 8 ||
      barPath.lastRep.horizontalDriftPct >= barPath.firstRep.horizontalDriftPct + 6);
  const lastColor = degraded ? warn : 'rgba(244, 247, 246, 0.82)';

  if (lastPts && lastPts.length >= 2) {
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([10, 7]);
    ctx.strokeStyle = lastColor;
    ctx.lineWidth = 3.5;
    traceCurve(lastPts);
    if (typeof ctx.setLineDash === 'function') ctx.setLineDash([]);
  }

  // Start / end dots
  const firstEnd = firstPts[firstPts.length - 1] as BarPathPoint;
  ctx.fillStyle = '#070a0b';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(mapX(firstStart.x), mapY(firstStart.y), 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(mapX(firstEnd.x), mapY(firstEnd.y), 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Right side: RTL telemetry text
  const rightX = x + w - 34;
  ctx.save();
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = accent;
  ctx.font = '700 24px Assistant, system-ui, sans-serif';
  ctx.fillText(barPath.anchor === 'wrist' ? 'מסלול מוט / ידיים' : 'מסלול מרכז גוף', rightX, y + 58);

  ctx.fillStyle = ink;
  ctx.font = '700 42px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
  ctx.fillText(`ישרות ${barPath.avgStraightnessScore}%`, rightX, y + 114);

  ctx.fillStyle = muted;
  ctx.font = '600 26px Assistant, system-ui, sans-serif';
  ctx.fillText(`סטייה אופקית: ${barPath.avgHorizontalDriftPct}% מגובה הגו`, rightX, y + 156);

  // Compact legend row (RTL)
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.arc(rightX - 8, y + 186, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.font = '600 22px Assistant, system-ui, sans-serif';
  ctx.fillText('חזרה 1', rightX - 24, y + 193);

  if (barPath.lastRep) {
    ctx.fillStyle = lastColor;
    ctx.beginPath();
    ctx.arc(rightX - 134, y + 186, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = muted;
    ctx.fillText('חזרה אחרונה', rightX - 150, y + 193);
  }

  ctx.restore();
}

/**
 * Render the 1080×1350 (4:5) Obsidian Form Report Card onto an offscreen canvas.
 * Returns null if Canvas 2D is unavailable.
 */
export async function renderFormReportCard(
  data: FormReportCardData,
  opts?: { date?: Date }
): Promise<HTMLCanvasElement | null> {
  if (typeof document === 'undefined') return null;
  try {
    await ensureFonts();

    const accent = readToken('--fs-accent', '#4ddcbb');
    const accent2 = readToken('--fs-accent-2', '#2c7f91');
    const warn = readToken('--fs-warn', '#e26e3f');
    const ink = '#f4f7f6';
    const muted = 'rgba(244, 247, 246, 0.68)';
    const subtle = 'rgba(244, 247, 246, 0.46)';
    const bgTop = '#070a0b';
    const bgBottom = '#0e1518';
    const trayBg = 'rgba(255, 255, 255, 0.045)';
    const trayBorder = 'rgba(255, 255, 255, 0.10)';

    const canvas = document.createElement('canvas');
    canvas.width = FORM_CARD_WIDTH;
    canvas.height = FORM_CARD_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const scoreTone = data.score !== null && data.score < 70 ? warn : accent;

    // ── 1. Deep Obsidian backdrop + atmospheric mint radial spotlight ───────
    const baseGrad = ctx.createLinearGradient(0, 0, 0, FORM_CARD_HEIGHT);
    baseGrad.addColorStop(0, bgTop);
    baseGrad.addColorStop(1, bgBottom);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, FORM_CARD_WIDTH, FORM_CARD_HEIGHT);

    const glow = ctx.createRadialGradient(
      FORM_CARD_WIDTH / 2,
      140,
      30,
      FORM_CARD_WIDTH / 2,
      140,
      700
    );
    glow.addColorStop(0, colorToRgba(scoreTone, 0.2));
    glow.addColorStop(0.55, colorToRgba(accent2, 0.08));
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, FORM_CARD_WIDTH, FORM_CARD_HEIGHT);

    // Top accent gradient beam
    const beamGrad = ctx.createLinearGradient(80, 0, FORM_CARD_WIDTH - 80, 0);
    beamGrad.addColorStop(0, 'rgba(0, 0, 0, 0)');
    beamGrad.addColorStop(0.25, colorToRgba(accent2, 0.78));
    beamGrad.addColorStop(0.5, scoreTone);
    beamGrad.addColorStop(0.75, colorToRgba(accent2, 0.78));
    beamGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = beamGrad;
    ctx.fillRect(0, 0, FORM_CARD_WIDTH, 8);

    // Outer architectural border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2;
    drawRoundedRect(ctx, 36, 36, FORM_CARD_WIDTH - 72, FORM_CARD_HEIGHT - 72, 42);
    ctx.stroke();

    // ── 2. Header row: SPARKOS wordmark (left, LTR) + Date (right, RTL) ────
    const date = resolveDate(opts?.date ?? data.date);
    let dateLine = '';
    try {
      dateLine = DATE_FORMATTER ? DATE_FORMATTER.format(date) : date.toLocaleDateString();
    } catch {
      dateLine = date.toLocaleDateString();
    }

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.arc(96, 106, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ink;
    ctx.font = '700 30px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
    ctx.fillText('SPARKOS', 116, 107);
    ctx.restore();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = muted;
    ctx.font = '600 26px Assistant, system-ui, sans-serif';
    ctx.fillText(dateLine, FORM_CARD_WIDTH - 84, 107);
    ctx.restore();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(84, 148, FORM_CARD_WIDTH - 168, 1.5);

    // ── 3. Kicker Pill + Exercise Name (RTL-safe) ──────────────────────────
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';

    const kicker = 'דוח טכניקה AI';
    ctx.font = '700 24px Assistant, system-ui, sans-serif';
    const kickerW = measureWidth(ctx, kicker) + 52;
    const kickerH = 44;
    const kickerX = (FORM_CARD_WIDTH - kickerW) / 2;
    const kickerY = 176;
    ctx.fillStyle = colorToRgba(accent, 0.14);
    drawRoundedRect(ctx, kickerX, kickerY, kickerW, kickerH, kickerH / 2);
    ctx.fill();
    ctx.strokeStyle = colorToRgba(accent, 0.36);
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, kickerX, kickerY, kickerW, kickerH, kickerH / 2);
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.textBaseline = 'middle';
    ctx.fillText(kicker, FORM_CARD_WIDTH / 2, kickerY + kickerH / 2 + 1);

    const { hebrew, english } = splitExerciseName(data.exerciseName);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ink;
    ctx.font = '700 54px Assistant, system-ui, sans-serif';
    ctx.fillText(
      fitText(ctx, hebrew || data.exerciseName, FORM_CARD_WIDTH - 168),
      FORM_CARD_WIDTH / 2,
      286
    );

    if (english) {
      ctx.save();
      ctx.direction = 'ltr';
      ctx.fillStyle = subtle;
      ctx.font = '600 24px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
      ctx.fillText(fitText(ctx, english, FORM_CARD_WIDTH - 220), FORM_CARD_WIDTH / 2, 322);
      ctx.restore();
    }

    // ── 4. Radial Form Score Ring ──────────────────────────────────────────
    const ringCx = FORM_CARD_WIDTH / 2;
    const ringCy = english ? 476 : 464;
    const ringR = 122;
    const ringW = 18;
    const clampedScore =
      data.score !== null ? Math.min(100, Math.max(0, Math.round(data.score))) : null;

    // Background track ring
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
    ctx.lineWidth = ringW;
    ctx.beginPath();
    ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    if (clampedScore !== null && clampedScore > 0) {
      const startAng = -Math.PI / 2;
      const endAng = startAng + (clampedScore / 100) * Math.PI * 2;
      ctx.lineCap = 'round';
      // Soft halo underlay
      ctx.strokeStyle = colorToRgba(scoreTone, 0.24);
      ctx.lineWidth = ringW + 14;
      ctx.beginPath();
      ctx.arc(ringCx, ringCy, ringR, startAng, endAng);
      ctx.stroke();
      // Crisp active arc
      ctx.strokeStyle = scoreTone;
      ctx.lineWidth = ringW;
      ctx.beginPath();
      ctx.arc(ringCx, ringCy, ringR, startAng, endAng);
      ctx.stroke();
    }
    ctx.restore();

    // Score digits inside ring (LTR)
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = ink;
    ctx.font = '700 84px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
    ctx.fillText(clampedScore !== null ? `${clampedScore}%` : '—', ringCx, ringCy - 10);
    ctx.restore();

    // Hebrew grade caption inside ring (RTL)
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = scoreTone;
    ctx.font = '700 24px Assistant, system-ui, sans-serif';
    ctx.fillText(gradeCaptionHe(clampedScore), ringCx, ringCy + 52);
    ctx.restore();

    // ── 5. Recessed Obsidian KPI Tray ──────────────────────────────────────
    const trayX = 84;
    const trayW = FORM_CARD_WIDTH - 168;
    let cursorY = ringCy + ringR + 40;
    const trayH = 148;

    ctx.fillStyle = trayBg;
    drawRoundedRect(ctx, trayX, cursorY, trayW, trayH, 28);
    ctx.fill();
    ctx.strokeStyle = trayBorder;
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, trayX, cursorY, trayW, trayH, 28);
    ctx.stroke();

    const kpis: Array<{ readonly value: string; readonly label: string }> = [];
    if (typeof data.holdSeconds === 'number' && data.holdSeconds > 0 && !data.judgedReps) {
      kpis.push({ value: `${Math.round(data.holdSeconds)}″`, label: 'זמן החזקה' });
    } else if (typeof data.judgedReps === 'number' && data.judgedReps > 0) {
      const clean = Math.max(0, data.cleanReps ?? 0);
      kpis.push({ value: `${clean}/${data.judgedReps}`, label: 'חזרות נקיות' });
    } else if (typeof data.totalReps === 'number' && data.totalReps > 0) {
      kpis.push({ value: String(data.totalReps), label: data.totalReps === 1 ? 'חזרה' : 'חזרות' });
    } else {
      kpis.push({ value: '—', label: 'חזרות נקיות' });
    }

    if (
      typeof data.avgEccentricS === 'number' &&
      typeof data.avgConcentricS === 'number' &&
      data.avgEccentricS > 0 &&
      data.avgConcentricS > 0
    ) {
      kpis.push({
        value: `${data.avgEccentricS.toFixed(1)}↓ · ${data.avgConcentricS.toFixed(1)}↑`,
        label: 'קצב אקסצנטרי / קונצנטרי',
      });
    } else if (typeof data.tempoAvgS === 'number' && data.tempoAvgS > 0) {
      kpis.push({ value: `${data.tempoAvgS.toFixed(1)}″`, label: 'קצב ממוצע' });
    }

    if (data.barPath) {
      kpis.push({
        value: `${data.barPath.avgStraightnessScore}%`,
        label: 'ישרות מסלול',
      });
    }

    const colW = trayW / kpis.length;
    kpis.forEach((col, index) => {
      const centerX = trayX + trayW - colW * (index + 0.5);
      if (index > 0) {
        const dividerX = trayX + trayW - colW * index;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.fillRect(dividerX, cursorY + 28, 1.5, trayH - 56);
      }

      ctx.save();
      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = ink;
      const valFontSize = col.value.length > 7 ? 42 : 54;
      ctx.font = `700 ${valFontSize}px "Bricolage Grotesque", Assistant, system-ui, sans-serif`;
      ctx.fillText(col.value, centerX, cursorY + 80);
      ctx.restore();

      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = muted;
      ctx.font = '600 23px Assistant, system-ui, sans-serif';
      ctx.fillText(col.label, centerX, cursorY + 122);
      ctx.restore();
    });

    cursorY += trayH + 24;

    // ── 6. Tempo / VBT RIR Badge (when present) ────────────────────────────
    if (data.rirEstimateHe?.trim()) {
      const rirText = data.rirEstimateHe.trim();
      const rirTone =
        data.rirZone === 'near-failure' ? warn : data.rirZone === 'reserve' ? accent : ink;
      ctx.save();
      ctx.direction = 'rtl';
      ctx.font = '700 25px Assistant, system-ui, sans-serif';
      const pillW = Math.min(trayW, measureWidth(ctx, rirText) + 84);
      const pillH = 54;
      const pillX = (FORM_CARD_WIDTH - pillW) / 2;

      ctx.fillStyle = colorToRgba(rirTone, 0.14);
      drawRoundedRect(ctx, pillX, cursorY, pillW, pillH, pillH / 2);
      ctx.fill();
      ctx.strokeStyle = colorToRgba(rirTone, 0.42);
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, pillX, cursorY, pillW, pillH, pillH / 2);
      ctx.stroke();

      ctx.fillStyle = rirTone;
      ctx.beginPath();
      ctx.arc(pillX + pillW - 28, cursorY + pillH / 2, 6, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(rirText, FORM_CARD_WIDTH / 2 - 8, cursorY + pillH / 2 + 1);
      ctx.restore();

      cursorY += pillH + 22;
    }

    // ── 7. Drawn Bar Path Trajectory Preview (when available) ──────────────
    if (data.barPath && data.barPath.firstRep.points.length >= 2) {
      const panelH = 216;
      drawBarPathPanel(ctx, trayX, cursorY, trayW, panelH, data.barPath, accent, warn, ink, muted);
      cursorY += panelH + 22;
    }

    // ── 8. Top Coaching Takeaway Strip ─────────────────────────────────────
    const takeawayH = 128;
    const maxTakeawayY = FORM_CARD_HEIGHT - 120 - takeawayH;
    const takeawayY = Math.min(cursorY, maxTakeawayY);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    drawRoundedRect(ctx, trayX, takeawayY, trayW, takeawayH, 24);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)';
    ctx.lineWidth = 1.5;
    drawRoundedRect(ctx, trayX, takeawayY, trayW, takeawayH, 24);
    ctx.stroke();

    // Inline-start (right in RTL) accent bar
    ctx.fillStyle = scoreTone;
    drawRoundedRect(ctx, trayX + trayW - 10, takeawayY + 20, 5, takeawayH - 40, 3);
    ctx.fill();

    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = muted;
    ctx.font = '600 22px Assistant, system-ui, sans-serif';
    ctx.fillText('דגש מאמן לסט הבא', trayX + trayW - 34, takeawayY + 42);

    ctx.fillStyle = ink;
    ctx.font = '700 29px Assistant, system-ui, sans-serif';
    const lines = wrapTwoLines(ctx, data.takeawayHe, trayW - 68);
    if (lines[0]) ctx.fillText(lines[0], trayX + trayW - 34, takeawayY + 80);
    if (lines[1]) ctx.fillText(lines[1], trayX + trayW - 34, takeawayY + 114);
    ctx.restore();

    // ── 9. Footer Brand Signature ──────────────────────────────────────────
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(84, FORM_CARD_HEIGHT - 104, FORM_CARD_WIDTH - 168, 1.5);

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = subtle;
    ctx.font = '600 24px "Bricolage Grotesque", Assistant, system-ui, sans-serif';
    ctx.fillText('SparkOS Fitness · Form Lab', FORM_CARD_WIDTH / 2, FORM_CARD_HEIGHT - 66);
    ctx.restore();

    return canvas;
  } catch {
    return null;
  }
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      if (typeof canvas.toBlob !== 'function') {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    } catch {
      resolve(null);
    }
  });
}

function defaultFilename(exerciseName: string, date: Date): string {
  const { hebrew } = splitExerciseName(exerciseName);
  const slug =
    (hebrew || exerciseName).replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') ||
    'form-report';
  return `sparkos-form-${slug}-${formatDateFilenamePart(date)}.png`;
}

/** True when the browser supports sharing a PNG file via the OS Web Share API. */
export function canNativeShareFormCard(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({
      files: [new File([], 'form-report.png', { type: 'image/png' })],
    });
  } catch {
    return false;
  }
}

/** Share the rendered 4:5 Form Report Card PNG natively via Web Share API. Never throws. */
export async function shareFormReportCard(
  data: FormReportCardData,
  opts?: { date?: Date }
): Promise<FormCardShareResult> {
  if (!canNativeShareFormCard()) return 'unsupported';

  const date = resolveDate(opts?.date ?? data.date);
  const canvas = await renderFormReportCard(data, { date });
  if (!canvas) return 'unsupported';
  const blob = await canvasToPngBlob(canvas);
  if (!blob) return 'unsupported';

  try {
    const filename = defaultFilename(data.exerciseName, date);
    const file = new File([blob], filename, { type: 'image/png' });
    const { hebrew } = splitExerciseName(data.exerciseName);
    await navigator.share({
      files: [file],
      title: `דוח טכניקה · ${hebrew || data.exerciseName}`,
    });
    return 'shared';
  } catch {
    return 'cancelled';
  }
}

/** Instant PNG download fallback for desktop & browsers without native file share. */
export async function downloadFormReportCard(
  data: FormReportCardData,
  opts?: { date?: Date; filename?: string }
): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const date = resolveDate(opts?.date ?? data.date);
  const canvas = await renderFormReportCard(data, { date });
  if (!canvas) return false;

  const filename = opts?.filename ?? defaultFilename(data.exerciseName, date);
  const blob = await canvasToPngBlob(canvas);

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

/**
 * Share the Form Report Card natively via Web Share API when supported, else
 * trigger an instant PNG download. Never downloads after user cancellation.
 */
export async function shareOrDownloadFormReportCard(
  data: FormReportCardData,
  opts?: { date?: Date; filename?: string }
): Promise<FormCardExportResult> {
  const shareResult = await shareFormReportCard(data, opts);
  if (shareResult === 'shared') return 'shared';
  if (shareResult === 'cancelled') return 'cancelled';

  const downloaded = await downloadFormReportCard(data, opts);
  return downloaded ? 'downloaded' : 'failed';
}
