import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SetBarPathSummary } from '../barPath';
import {
  FORM_CARD_HEIGHT,
  FORM_CARD_WIDTH,
  type FormReportCardData,
  canNativeShareFormCard,
  downloadFormReportCard,
  renderFormReportCard,
  shareFormReportCard,
  shareOrDownloadFormReportCard,
} from '../formReportCard';

const EMOJI_RE = /\p{Extended_Pictographic}/u;

function createMockCanvasContext() {
  const texts: Array<{ text: string; direction: string }> = [];
  const ctx = {
    direction: 'ltr',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    font: '',
    save: vi.fn(),
    restore: vi.fn(),
    fillRect: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arc: vi.fn(),
    arcTo: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    setLineDash: vi.fn(),
    measureText: vi.fn((t: string) => ({ width: t.length * 14 })),
    fillText: vi.fn(function (this: { direction: string }, text: string) {
      texts.push({ text, direction: this.direction });
    }),
    createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
  };
  return { ctx, texts };
}

const SAMPLE_BAR_PATH: SetBarPathSummary = {
  anchor: 'torso',
  firstRep: {
    points: [
      { x: 0.5, y: 0.32 },
      { x: 0.51, y: 0.58 },
      { x: 0.5, y: 0.33 },
    ],
    horizontalDriftPct: 4.5,
    straightnessScore: 95,
  },
  lastRep: {
    points: [
      { x: 0.5, y: 0.32 },
      { x: 0.54, y: 0.57 },
      { x: 0.51, y: 0.34 },
    ],
    horizontalDriftPct: 14.2,
    straightnessScore: 84,
  },
  avgHorizontalDriftPct: 9.4,
  avgStraightnessScore: 90,
  repCount: 6,
};

const SAMPLE_DATA: FormReportCardData = {
  exerciseName: 'סקוואט | Back Squat',
  score: 92,
  cleanReps: 11,
  judgedReps: 12,
  tempoAvgS: 2.3,
  rirEstimateHe: '1–2 חזרות במאגר',
  rirZone: 'moderate',
  barPath: SAMPLE_BAR_PATH,
  takeawayHe: 'שליטה מעולה בירידה — לשמור על ברכיים יציבות בחזרות האחרונות',
  date: '2026-12-16T10:00:00Z',
};

describe('formCheck/formReportCard — 4:5 Obsidian Canvas 2D renderer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders a 1080×1350 RTL-safe Obsidian card with score ring, bar path, VBT RIR, takeaway, and zero emojis', async () => {
    const { ctx, texts } = createMockCanvasContext();
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
          toDataURL: () => 'data:image/png;base64,abc',
        } as unknown as HTMLCanvasElement;
      }
      return realCreate(tag);
    });

    const canvas = await renderFormReportCard(SAMPLE_DATA);
    expect(canvas).not.toBeNull();
    expect(canvas?.width).toBe(FORM_CARD_WIDTH);
    expect(canvas?.height).toBe(FORM_CARD_HEIGHT);
    expect(FORM_CARD_WIDTH / FORM_CARD_HEIGHT).toBeCloseTo(4 / 5, 5);

    const renderedStrings = texts.map((t) => t.text);
    // Hebrew RTL strings rendered with ctx.direction === 'rtl'
    expect(texts.some((t) => t.text === 'סקוואט' && t.direction === 'rtl')).toBe(true);
    expect(texts.some((t) => t.text === 'דוח טכניקה AI' && t.direction === 'rtl')).toBe(true);
    expect(texts.some((t) => t.text === '1–2 חזרות במאגר' && t.direction === 'rtl')).toBe(true);
    expect(texts.some((t) => t.text.includes('ישרות 90%') && t.direction === 'rtl')).toBe(true);
    expect(texts.some((t) => t.text.includes('דגש מאמן לסט הבא') && t.direction === 'rtl')).toBe(
      true
    );

    // Kinetic score, clean reps, and brand wordmark
    expect(renderedStrings).toContain('92%');
    expect(renderedStrings).toContain('11/12');
    expect(renderedStrings).toContain('SPARKOS');

    // Radial ring arcs & bar-path dashed trajectory were drawn
    expect(ctx.arc).toHaveBeenCalled();
    expect(ctx.lineTo).toHaveBeenCalled();
    expect(ctx.setLineDash).toHaveBeenCalledWith([10, 7]);

    // Strictly zero emoji glyphs in any drawn label
    for (const s of renderedStrings) {
      expect(EMOJI_RE.test(s)).toBe(false);
    }
  });

  it('handles count-only sets (score: null) and missing barPath cleanly without throwing', async () => {
    const { ctx, texts } = createMockCanvasContext();
    const realCreate = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
        } as unknown as HTMLCanvasElement;
      }
      return realCreate(tag);
    });

    const canvas = await renderFormReportCard({
      exerciseName: 'פלאנק',
      score: null,
      holdSeconds: 45,
      takeawayHe: 'החזקה יציבה',
    });
    expect(canvas).not.toBeNull();
    expect(texts.map((t) => t.text)).toContain('—');
    expect(texts.map((t) => t.text)).toContain('45″');
    expect(texts.map((t) => t.text)).toContain('ספירה בלבד');
  });
});

describe('formCheck/formReportCard — Web Share API & PNG download fallback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined });
  });

  function stubCanvas() {
    const { ctx } = createMockCanvasContext();
    const realCreate = document.createElement.bind(document);
    const anchorClicks: string[] = [];
    vi.spyOn(document, 'createElement').mockImplementation((tag: string) => {
      if (tag === 'canvas') {
        return {
          width: 0,
          height: 0,
          getContext: () => ctx,
          toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(['png'], { type: 'image/png' })),
          toDataURL: () => 'data:image/png;base64,abc',
        } as unknown as HTMLCanvasElement;
      }
      if (tag === 'a') {
        const el = realCreate('a');
        vi.spyOn(el, 'click').mockImplementation(() => {
          anchorClicks.push(el.download);
        });
        return el;
      }
      return realCreate(tag);
    });
    return { anchorClicks };
  }

  it('shares via Web Share API when supported and never falls back to download on cancel', async () => {
    const { anchorClicks } = stubCanvas();
    const shareMock = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true });
    Object.defineProperty(navigator, 'share', { configurable: true, value: shareMock });

    expect(canNativeShareFormCard()).toBe(true);
    expect(await shareOrDownloadFormReportCard(SAMPLE_DATA)).toBe('shared');
    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(anchorClicks).toHaveLength(0);

    // User dismisses share sheet -> returns 'cancelled' and does NOT force a download
    shareMock.mockRejectedValueOnce(new DOMException('Abort', 'AbortError'));
    expect(await shareOrDownloadFormReportCard(SAMPLE_DATA)).toBe('cancelled');
    expect(anchorClicks).toHaveLength(0);
  });

  it('falls back to 1-tap PNG download when Web Share API file sharing is unsupported', async () => {
    const { anchorClicks } = stubCanvas();
    expect(canNativeShareFormCard()).toBe(false);
    expect(await shareFormReportCard(SAMPLE_DATA)).toBe('unsupported');
    expect(await shareOrDownloadFormReportCard(SAMPLE_DATA)).toBe('downloaded');
    expect(anchorClicks).toHaveLength(1);
    expect(anchorClicks[0]).toMatch(/^sparkos-form-.*2026-12-16\.png$/);

    const directOk = await downloadFormReportCard(SAMPLE_DATA, { filename: 'custom-form.png' });
    expect(directOk).toBe(true);
    expect(anchorClicks[1]).toBe('custom-form.png');
  });
});
