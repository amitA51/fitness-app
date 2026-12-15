import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type WorkoutShareStats,
  canNativeShareCard,
  downloadWorkoutCard,
  renderWorkoutShareCard,
  renderWorkoutShareCardDataUrl,
  shareOrDownloadWorkoutCard,
  shareWorkoutCard,
} from '../workoutShareCard';

interface MockCanvasCallTracker {
  fillStyles: string[];
  strokeStyles: string[];
  texts: string[];
}

function installCanvasMock(): MockCanvasCallTracker {
  const tracker: MockCanvasCallTracker = {
    fillStyles: [],
    strokeStyles: [],
    texts: [],
  };

  let currentFill: string | CanvasGradient = '';
  let currentStroke: string | CanvasGradient = '';

  const mockGrad = { addColorStop: vi.fn() } as unknown as CanvasGradient;

  const mockCtx = {
    get fillStyle() {
      return currentFill;
    },
    set fillStyle(val: string | CanvasGradient) {
      currentFill = val;
      if (typeof val === 'string') tracker.fillStyles.push(val);
    },
    get strokeStyle() {
      return currentStroke;
    },
    set strokeStyle(val: string | CanvasGradient) {
      currentStroke = val;
      if (typeof val === 'string') tracker.strokeStyles.push(val);
    },
    lineWidth: 1,
    font: '',
    direction: 'rtl' as CanvasDirection,
    textAlign: 'center' as CanvasTextAlign,
    textBaseline: 'alphabetic' as CanvasTextBaseline,
    fillRect: vi.fn(),
    fillText: vi.fn((text: string) => {
      tracker.texts.push(text);
    }),
    measureText: vi.fn((text: string) => ({ width: text.length * 20 })),
    createLinearGradient: vi.fn(() => mockGrad),
    createRadialGradient: vi.fn(() => mockGrad),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    arcTo: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
  } as unknown as CanvasRenderingContext2D;

  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(mockCtx);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(
    'data:image/png;base64,MOCK_PNG_DATA'
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
    cb(new Blob(['png-bytes'], { type: 'image/png' }));
  });

  return tracker;
}

const SAMPLE_STATS: WorkoutShareStats = {
  totalVolume: 6450,
  totalSets: 16,
  durationSec: 2820,
  prsCount: 0,
  title: 'חזה + כתפיים',
  exerciseCount: 5,
  topLift: { exerciseName: 'לחיצת חזה', weight: 100, reps: 8 },
  muscles: ['Chest', 'Shoulders', 'Triceps'],
  date: '2026-12-15T10:00:00.000Z',
};

describe('workoutShareCard', () => {
  let tracker: MockCanvasCallTracker;

  beforeEach(() => {
    tracker = installCanvasMock();
    document.documentElement.style.setProperty('--fs-accent', '#4ddcbb');
    document.documentElement.style.setProperty('--fs-signal', '#e2fb70');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders a 1080x1350 Obsidian athletic card with title, stats, top lift, and translated muscles', async () => {
    const canvas = await renderWorkoutShareCard(SAMPLE_STATS);
    expect(canvas).not.toBeNull();
    expect(canvas?.width).toBe(1080);
    expect(canvas?.height).toBe(1350);

    expect(tracker.texts).toContain('SPARKOS');
    expect(tracker.texts).toContain('סיכום אימון');
    expect(tracker.texts).toContain('חזה + כתפיים');
    expect(tracker.texts).toContain('6,450');
    expect(tracker.texts).toContain('16');
    expect(tracker.texts).toContain('5');
    expect(tracker.texts).toContain('הסט החזק באימון');
    expect(tracker.texts).toContain('לחיצת חזה');
    expect(tracker.texts).toContain('100 ק״ג × 8');
    expect(tracker.texts).toContain('חזה');
    expect(tracker.texts).toContain('כתפיים');
    expect(tracker.texts).toContain('יד אחורית');
    expect(tracker.texts).toContain('SparkOS Fitness');

    // Signal lime must NOT appear when prsCount === 0
    expect(tracker.fillStyles).not.toContain('#e2fb70');
    expect(tracker.texts.some((t) => t.includes('שיא אישי'))).toBe(false);
  });

  it('renders the --fs-signal PR celebration badge ONLY when prsCount > 0', async () => {
    const canvas = await renderWorkoutShareCard({ ...SAMPLE_STATS, prsCount: 2 });
    expect(canvas).not.toBeNull();

    expect(tracker.texts).toContain('2 שיאים אישיים חדשים');
    expect(tracker.fillStyles).toContain('#e2fb70');
  });

  it('strips bilingual pipe suffix from topLift exerciseName on rendered card', async () => {
    const canvas = await renderWorkoutShareCard({
      ...SAMPLE_STATS,
      topLift: { exerciseName: 'סקוואט | Back Squat', weight: 120, reps: 10 },
    });
    expect(canvas).not.toBeNull();
    expect(tracker.texts).toContain('סקוואט');
    expect(tracker.texts.some((t) => t.includes('|'))).toBe(false);
    expect(tracker.texts).toContain('120 ק״ג × 10');
  });

  it('exposes renderWorkoutShareCardDataUrl for live preview on any device', async () => {
    const dataUrl = await renderWorkoutShareCardDataUrl(SAMPLE_STATS);
    expect(dataUrl).toBe('data:image/png;base64,MOCK_PNG_DATA');
  });

  it('downloads PNG cleanly on desktop browsers without navigator.share', async () => {
    vi.stubGlobal('navigator', { share: undefined, canShare: undefined });
    expect(canNativeShareCard()).toBe(false);

    const createObjectURL = vi.fn(() => 'blob:mock-card-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const result = await shareOrDownloadWorkoutCard(SAMPLE_STATS);
    expect(result).toBe('downloaded');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    const directOk = await downloadWorkoutCard(SAMPLE_STATS, { filename: 'custom.png' });
    expect(directOk).toBe(true);
  });

  it('uses native navigator.share with a PNG File when supported and respects cancellation', async () => {
    const shareMock = vi.fn().mockResolvedValue(undefined);
    const canShareMock = vi.fn().mockReturnValue(true);
    vi.stubGlobal('navigator', { share: shareMock, canShare: canShareMock });
    expect(canNativeShareCard()).toBe(true);

    const shared = await shareWorkoutCard(SAMPLE_STATS);
    expect(shared).toBe('shared');
    expect(shareMock).toHaveBeenCalledTimes(1);
    const arg = shareMock.mock.calls[0]?.[0] as { files?: File[]; title?: string };
    expect(arg.files?.[0]).toBeInstanceOf(File);
    expect(arg.files?.[0]?.type).toBe('image/png');

    // User cancellation must NOT fall through to a download
    shareMock.mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'));
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const cancelled = await shareOrDownloadWorkoutCard(SAMPLE_STATS);
    expect(cancelled).toBe('cancelled');
    expect(clickSpy).not.toHaveBeenCalled();
  });
});
