import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { shareOrDownloadFormReportCard } from '../../../services/formCheck/formReportCard';
import {
  clearPersonalCalibration,
  recordSetCalibration,
} from '../../../services/formCheck/personalCalibration';
import { saveFormCheckPrefs } from '../../../services/formCheck/prefs';
import { RULE } from '../../../services/formCheck/rules';
import {
  type RecordedRep,
  type VideoResult,
  analyseVideo,
} from '../../../services/formCheck/session';
import { FormCheckOverlay } from '../FormCheckOverlay';
import { RepTimeline } from '../RepTimeline';

// The camera runner needs getUserMedia + WASM; these screens are tested up to
// the point where it would start.
vi.mock('../../../services/formCheck/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/formCheck/session')>()),
  startLiveCoach: vi.fn(() => Promise.reject(new Error('no camera in tests'))),
  analyseVideo: vi.fn(() => Promise.reject(new Error('no video in tests'))),
}));

vi.mock('../../../services/formCheck/formReportCard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/formCheck/formReportCard')>()),
  shareOrDownloadFormReportCard: vi.fn(() => Promise.resolve('shared' as const)),
}));

const rep = (n: number, durationS: number, faults: RecordedRep['faults'] = []): RecordedRep => ({
  n,
  at: n * 3,
  startAt: n * 3 - durationS,
  durationS,
  faults,
  detail: '',
  unclear: false,
  judged: true,
});

describe('RepTimeline', () => {
  it('shows one chip per rep with its time and fault', () => {
    render(<RepTimeline reps={[rep(1, 1.2), rep(2, 1.5, ['depth']), rep(3, 2.4)]} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('לא עמוק')).toBeTruthy();
    expect(screen.getByText('הכי איטית')).toBeTruthy();
  });

  it('jumps to a rep on tap and marks it selected', () => {
    const onSelect = vi.fn();
    render(
      <RepTimeline
        reps={[rep(1, 1.2), rep(2, 1.4)]}
        selected={2}
        onSelect={onSelect}
        trace={[
          { t: 0, v: 170 },
          { t: 2, v: 90 },
          { t: 4, v: 170 },
        ]}
        duration={6}
      />
    );
    const second = screen.getByRole('button', { name: /חזרה 2/ });
    expect(second.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /חזרה 1/ }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ n: 1 }));
    expect(screen.getByRole('img', { name: /גרף התנועה/ })).toBeTruthy();
  });

  it('renders eccentric/concentric tempo badges and RIR fatigue pill when split timing is present', () => {
    const splitRep = (n: number, eccentricMs: number, concentricMs: number): RecordedRep => ({
      ...rep(n, (eccentricMs + concentricMs) / 1000),
      eccentricMs,
      concentricMs,
    });
    render(
      <RepTimeline
        reps={[
          splitRep(1, 2300, 1100),
          splitRep(2, 2200, 1100),
          splitRep(3, 2300, 1400),
          splitRep(4, 2400, 1600),
        ]}
      />
    );
    expect(screen.getByText('2.3↓ · 1.1↑')).toBeTruthy();
    expect(screen.getByText('קרוב לכישלון (0–1 RIR)')).toBeTruthy();
  });

  it('renders nothing without reps', () => {
    const { container } = render(<RepTimeline reps={[]} />);
    expect(container.textContent).toBe('');
  });

  it('shows Selected Rep Detail Card with measurement, fault why, and actionable drill when showSelectedDetail is enabled', () => {
    const detailedReps: RecordedRep[] = [
      {
        ...rep(1, 2.2),
        eccentricMs: 1200,
        concentricMs: 1000,
        detail: 'מרפק בנקודה הנמוכה: 45°, הורדה: 1.2 שנ׳',
      },
      {
        ...rep(2, 2.5, ['depth', 'lean']),
        eccentricMs: 1400,
        concentricMs: 1100,
        detail: 'זווית ברך: 108°, נטיית גו: 54°',
      },
    ];

    const { rerender } = render(
      <RepTimeline reps={detailedReps} selected={2} onSelect={vi.fn()} showSelectedDetail />
    );

    const card = screen.getByRole('region', { name: 'פירוט חזרה 2' });
    expect(card).toHaveTextContent('חזרה 2');
    expect(card).toHaveTextContent('זווית ברך: 108°, נטיית גו: 54°');
    expect(card).toHaveTextContent(RULE.depth.name);
    expect(card).toHaveTextContent(RULE.depth.why);
    expect(card).toHaveTextContent(RULE.depth.fix);
    expect(card).toHaveTextContent(RULE.lean.name);
    expect(card).toHaveTextContent(RULE.lean.fix);

    rerender(
      <RepTimeline reps={detailedReps} selected={1} onSelect={vi.fn()} showSelectedDetail />
    );
    const cleanCard = screen.getByRole('region', { name: 'פירוט חזרה 1' });
    expect(cleanCard).toHaveTextContent('מרפק בנקודה הנמוכה: 45°, הורדה: 1.2 שנ׳');
    expect(cleanCard).toHaveTextContent('חזרה נקייה בלי הערות טכניקה.');
  });
});

function renderOverlay(canLog = true, initialTab?: 'live' | 'video') {
  const onCount = vi.fn();
  const onCompleteSet = vi.fn();
  const onClose = vi.fn();
  render(
    <MemoryRouter>
      <FormCheckOverlay
        isOpen
        onClose={onClose}
        exerciseName="סקוואט | Back Squat"
        kind="squat"
        canLog={canLog}
        onCount={onCount}
        onCompleteSet={onCompleteSet}
        initialTab={initialTab}
      />
    </MemoryRouter>
  );
  return { onCount, onCompleteSet, onClose };
}

describe('FormCheckOverlay', () => {
  it('opens on the live camera with optical viewfinder ExerciseFormGuide, compact studio toolbar, and primary CTA', () => {
    localStorage.clear();
    renderOverlay();
    expect(screen.getByRole('dialog', { name: /בדיקת תנועה במצלמה: סקוואט/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    expect(document.querySelector('.fc-studio-corners')).not.toBeNull();
    expect(screen.getByText(/בודק עומק ונטייה/)).toBeTruthy();
    // Single-row Studio Toolbar above primary CTA (camera flip, 1-tap voice cycle, settings drawer)
    expect(screen.getByRole('button', { name: /מצלמה: קדמית/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'משוב קולי: ספירה והערות' })).toBeTruthy();
    const settingsBtn = screen.getByRole('button', { name: 'הגדרות מצלמה' });
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByRole('button', { name: /להפעיל מצלמה/ })).toBeTruthy();
    // Settings drawer is closed by default so the setup screen stays uncluttered
    expect(screen.queryByRole('region', { name: 'הגדרות מצלמה' })).toBeNull();
  });

  it('shows a clear error when the camera cannot start', async () => {
    renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: /להפעיל מצלמה/ }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: /לנסות שוב/ })).toBeTruthy();
  });

  it('switches to the gallery-video tab', () => {
    renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: 'סרטון מהגלריה' }));
    expect(screen.getByText('סרטון של סט אחד')).toBeTruthy();
    expect(screen.getByRole('button', { name: /בחירת סרטון/ })).toBeTruthy();
  });

  it('cycles voice and camera from the studio toolbar and exposes all 5 controls in the settings drawer', () => {
    localStorage.clear();
    const { onClose } = renderOverlay();

    // 1-tap voice cycle pill switches cue -> count -> mute and persists to form_check_prefs_v1
    fireEvent.click(screen.getByRole('button', { name: 'משוב קולי: ספירה והערות' }));
    expect(screen.getByRole('button', { name: 'משוב קולי: רק ספירה' })).toBeTruthy();
    expect(localStorage.getItem('form_check_prefs_v1')).toContain('"count"');

    // 1-tap camera flip pill switches front -> rear and persists
    const camBtn = screen.getByRole('button', { name: /מצלמה: קדמית/ });
    expect(camBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(camBtn);
    expect(screen.getByRole('button', { name: /מצלמה: אחורית/ }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(localStorage.getItem('form_check_prefs_v1')).toContain('"rear":true');

    // Opening the frosted settings drawer exposes all 5 controls + privacy footer
    const settingsBtn = screen.getByRole('button', { name: 'הגדרות מצלמה' });
    fireEvent.click(settingsBtn);
    expect(settingsBtn.getAttribute('aria-expanded')).toBe('true');
    const drawer = screen.getByRole('region', { name: 'הגדרות מצלמה' });
    expect(drawer).toBeTruthy();
    expect(screen.getByRole('button', { name: 'רק ספירה' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    fireEvent.click(screen.getByRole('button', { name: 'בלי קול' }));
    expect(localStorage.getItem('form_check_prefs_v1')).toContain('"mute"');
    fireEvent.click(screen.getByRole('button', { name: 'בלחיצה' }));
    expect(localStorage.getItem('form_check_prefs_v1')).toContain('"autoFinish":false');
    expect(screen.getByText(/הווידאו נשאר בטלפון.*לא נשמר ולא נשלח/)).toBeTruthy();

    // Escape closes ONLY the inner settings drawer without dismissing the outer camera overlay
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('region', { name: 'הגדרות מצלמה' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();

    // A second Escape now dismisses the outer camera overlay normally
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    localStorage.clear();
  });

  it('follows the workout back to the live camera, and hides the clip tab where nothing is counted', () => {
    const props = {
      isOpen: true,
      onClose: vi.fn(),
      canLog: true,
      onCount: vi.fn(),
      onCompleteSet: vi.fn(),
    };
    const { rerender } = render(
      <MemoryRouter>
        <FormCheckOverlay {...props} exerciseId="a" exerciseName="סקוואט" kind="squat" />
      </MemoryRouter>
    );
    fireEvent.click(screen.getByRole('button', { name: 'סרטון מהגלריה' }));
    expect(screen.getByText('סרטון של סט אחד')).toBeTruthy();
    rerender(
      <MemoryRouter>
        <FormCheckOverlay {...props} exerciseId="b" exerciseName="פרפר במכונה" kind={null} />
      </MemoryRouter>
    );
    expect(screen.queryByText('סרטון של סט אחד')).toBeNull();
    expect(screen.queryByRole('button', { name: 'סרטון מהגלריה' })).toBeNull();
    expect(screen.getByText('את התרגיל הזה המצלמה לא סופרת')).toBeTruthy();
    rerender(
      <MemoryRouter>
        <FormCheckOverlay {...props} exerciseId="c" exerciseName="שכיבות סמיכה" kind="pushup" />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: 'מצלמה חיה' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
  });

  it('shows which set is up under the exercise name', () => {
    render(
      <MemoryRouter>
        <FormCheckOverlay
          isOpen
          onClose={vi.fn()}
          exerciseName="סקוואט"
          kind="squat"
          setLabel="סט 2 מתוך 4"
          canLog
          onCount={vi.fn()}
          onCompleteSet={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('סט 2 מתוך 4')).toBeTruthy();
    // No weight stepper for a set without one.
    expect(screen.queryByRole('button', { name: 'הגדלת משקל' })).toBeNull();
  });

  it('changes the weight without leaving the camera', () => {
    const onUp = vi.fn();
    const onDown = vi.fn();
    render(
      <MemoryRouter>
        <FormCheckOverlay
          isOpen
          onClose={vi.fn()}
          exerciseName="לחיצת חזה"
          kind="bench"
          weight={{ value: 62.5, onUp, onDown }}
          canLog
          onCount={vi.fn()}
          onCompleteSet={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByRole('status', { name: 'משקל' }).textContent).toContain('62.5');
    fireEvent.click(screen.getByRole('button', { name: 'הגדלת משקל' }));
    fireEvent.click(screen.getByRole('button', { name: 'הפחתת משקל' }));
    expect(onUp).toHaveBeenCalledTimes(1);
    expect(onDown).toHaveBeenCalledTimes(1);
  });

  it('opens directly on the gallery-video tab when initialTab="video"', () => {
    renderOverlay(true, 'video');
    expect(screen.getByRole('button', { name: 'סרטון מהגלריה' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(screen.getByText('סרטון של סט אחד')).toBeTruthy();
    expect(screen.getByRole('button', { name: /בחירת סרטון/ })).toBeTruthy();
  });

  it('honors initialTab when reopening the overlay for a new exercise', () => {
    const baseProps = {
      onClose: vi.fn(),
      canLog: true,
      onCount: vi.fn(),
      onCompleteSet: vi.fn(),
    };
    const { rerender } = render(
      <MemoryRouter>
        <FormCheckOverlay
          {...baseProps}
          isOpen={false}
          exerciseId="ex-1"
          exerciseName="סקוואט"
          kind="squat"
          initialTab="live"
        />
      </MemoryRouter>
    );
    rerender(
      <MemoryRouter>
        <FormCheckOverlay
          {...baseProps}
          isOpen
          exerciseId="ex-2"
          exerciseName="דדליפט"
          kind="deadlift"
          initialTab="video"
        />
      </MemoryRouter>
    );
    expect(screen.getByRole('button', { name: 'סרטון מהגלריה' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(screen.getByText('סרטון של סט אחד')).toBeTruthy();
  });

  it('forwards stored poseQuality preference into analyseVideo on the gallery-video tab', async () => {
    localStorage.clear();
    saveFormCheckPrefs({ poseQuality: 'fast' });
    renderOverlay(true, 'video');
    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement | null;
    expect(fileInput).toBeTruthy();
    const clip = new File(['video'], 'bench.mp4', { type: 'video/mp4' });
    if (fileInput) {
      fireEvent.change(fileInput, { target: { files: [clip] } });
    }
    await waitFor(() => {
      expect(analyseVideo).toHaveBeenCalledWith(expect.objectContaining({ poseQuality: 'fast' }));
    });
    localStorage.clear();
  });

  it('shows personal calibration badge on live camera setup overlay when calibrated', () => {
    localStorage.clear();
    const sample = {
      restAngle: 168,
      bottomAngle: 46,
      avgEccentricMs: 1300,
      avgConcentricMs: 950,
      cleanReps: 5,
    };

    const { unmount } = render(
      <MemoryRouter>
        <FormCheckOverlay
          isOpen
          onClose={vi.fn()}
          exerciseName="לחיצת חזה"
          kind="bench"
          canLog
          onCount={vi.fn()}
          onCompleteSet={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.queryByText(/מכויל אישית/)).toBeNull();
    unmount();

    recordSetCalibration('bench', sample);
    const oneSet = render(
      <MemoryRouter>
        <FormCheckOverlay
          isOpen
          onClose={vi.fn()}
          exerciseName="לחיצת חזה"
          kind="bench"
          canLog
          onCount={vi.fn()}
          onCompleteSet={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('מכויל אישית (סט אחד)')).toBeTruthy();
    oneSet.unmount();

    recordSetCalibration('bench', sample);
    recordSetCalibration('bench', sample);
    render(
      <MemoryRouter>
        <FormCheckOverlay
          isOpen
          onClose={vi.fn()}
          exerciseName="לחיצת חזה"
          kind="bench"
          canLog
          onCount={vi.fn()}
          onCompleteSet={vi.fn()}
        />
      </MemoryRouter>
    );
    expect(screen.getByText('מכויל אישית (3 סטים)')).toBeTruthy();
    clearPersonalCalibration();
  });

  it('renders Pro Video Debrief metrics strip, BarPathPlot, and Selected Rep Detail Card on finished video analysis', async () => {
    localStorage.clear();
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    try {
      const debriefResult: VideoResult = {
        kind: 'bench',
        view: 'side',
        started: true,
        reps: [
          {
            n: 1,
            at: 3,
            startAt: 0.8,
            durationS: 2.2,
            eccentricMs: 1200,
            concentricMs: 1000,
            faults: [],
            detail: 'מרפק בנקודה הנמוכה: 45°, הורדה: 1.2 שנ׳',
            unclear: false,
            judged: true,
          },
          {
            n: 2,
            at: 6,
            startAt: 3.8,
            durationS: 2.2,
            eccentricMs: 1200,
            concentricMs: 1000,
            faults: [],
            detail: 'מרפק בנקודה הנמוכה: 46°, הורדה: 1.2 שנ׳',
            unclear: false,
            judged: true,
          },
          {
            n: 3,
            at: 9.5,
            startAt: 7.0,
            durationS: 2.5,
            eccentricMs: 1300,
            concentricMs: 1200,
            faults: ['lockout'],
            detail: 'יישור מרפק: 140°, הורדה: 1.3 שנ׳',
            unclear: false,
            judged: true,
          },
          {
            n: 4,
            at: 13.5,
            startAt: 10.6,
            durationS: 2.9,
            eccentricMs: 1400,
            concentricMs: 1500,
            faults: ['lockout'],
            detail: 'יישור מרפק: 138°, הורדה: 1.4 שנ׳',
            unclear: false,
            judged: true,
          },
        ],
        cues: [],
        sets: [],
        frames: 120,
        seen: 120,
        seconds: 14,
        lastStatus: '',
        trace: [
          { t: 0, v: 170 },
          { t: 2, v: 46 },
          { t: 4, v: 168 },
        ],
        barPath: {
          anchor: 'wrist',
          firstRep: {
            points: [
              { x: 0.5, y: 0.3 },
              { x: 0.51, y: 0.6 },
              { x: 0.5, y: 0.3 },
            ],
            horizontalDriftPct: 4.2,
            straightnessScore: 92,
          },
          lastRep: {
            points: [
              { x: 0.5, y: 0.3 },
              { x: 0.55, y: 0.6 },
              { x: 0.52, y: 0.3 },
            ],
            horizontalDriftPct: 8.5,
            straightnessScore: 81,
          },
          avgHorizontalDriftPct: 6.4,
          avgStraightnessScore: 87,
          repCount: 4,
        },
      };

      vi.mocked(analyseVideo).mockResolvedValueOnce({
        done: Promise.resolve(debriefResult),
        stop: vi.fn(),
        release: vi.fn(),
      });

      render(
        <MemoryRouter>
          <FormCheckOverlay
            isOpen
            onClose={vi.fn()}
            exerciseName="לחיצת חזה"
            kind="bench"
            canLog
            onCount={vi.fn()}
            onCompleteSet={vi.fn()}
            initialTab="video"
          />
        </MemoryRouter>
      );

      const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
      fireEvent.change(fileInput, {
        target: { files: [new File(['video'], 'bench.mp4', { type: 'video/mp4' })] },
      });

      // Debrief Metrics Strip appears with score, average split tempo, and VBT/RIR.
      const strip = await screen.findByLabelText('מדדי ניתוח הסט');
      expect(strip).toHaveTextContent('ציון טכניקה');
      expect(strip).toHaveTextContent('קצב ממוצע');
      expect(strip).toHaveTextContent('1.3↓ · 1.2↑');
      expect(strip).toHaveTextContent('אובדן מהירות / RIR');
      expect(strip).toHaveTextContent('−35% · 0–1 RIR');

      // BarPathPlot renders in debrief section.
      expect(screen.getByText('מסלול מוט / ידיים')).toBeTruthy();
      expect(screen.getByText('87%')).toBeTruthy();

      // First faulted rep (Rep 3) is auto-selected immediately on completion with detail, why, and fix drill.
      const autoCard = screen.getByRole('region', { name: 'פירוט חזרה 3' });
      expect(autoCard).toHaveTextContent('יישור מרפק: 140°, הורדה: 1.3 שנ׳');
      expect(autoCard).toHaveTextContent(RULE.lockout.name);
      expect(autoCard).toHaveTextContent(RULE.lockout.why);
      expect(autoCard).toHaveTextContent(RULE.lockout.fix);

      // Clicking Rep 1 switches RepDetailCard to Rep 1 cleanly.
      fireEvent.click(screen.getByRole('button', { name: /חזרה 1/ }));
      const card1 = screen.getByRole('region', { name: 'פירוט חזרה 1' });
      expect(card1).toHaveTextContent('חזרה נקייה בלי הערות טכניקה.');

      // 1-tap Shareable Form Report Card button appears on done debrief and lazy-exports report data.
      vi.mocked(shareOrDownloadFormReportCard).mockClear();
      vi.mocked(shareOrDownloadFormReportCard).mockResolvedValueOnce('shared');
      const shareBtn = screen.getByRole('button', { name: 'שיתוף דוח' });
      expect(shareOrDownloadFormReportCard).not.toHaveBeenCalled();

      fireEvent.click(shareBtn);

      await waitFor(() => {
        expect(shareOrDownloadFormReportCard).toHaveBeenCalledTimes(1);
      });
      expect(shareOrDownloadFormReportCard).toHaveBeenCalledWith(
        expect.objectContaining({
          exerciseName: 'לחיצת חזה',
          cleanReps: 2,
          judgedReps: 4,
          totalReps: 4,
          rirEstimateHe: 'קרוב לכישלון (0–1 RIR)',
          rirZone: 'near-failure',
          barPath: debriefResult.barPath,
          takeawayHe: `${RULE.lockout.name} — ${RULE.lockout.cue}`,
        })
      );
      expect(await screen.findByRole('button', { name: 'הדוח שותף' })).toBeTruthy();
    } finally {
      playSpy.mockRestore();
    }
  });

  it('hides the Share Report button on video pick phase before any clip is analysed', () => {
    renderOverlay(true, 'video');
    expect(screen.queryByRole('button', { name: /שיתוף דוח/ })).toBeNull();
  });

  it('closes from the header', () => {
    const { onClose } = renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: 'סגירת בדיקת התנועה' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('enforces studio glass CSS contract (optical brackets, reduced-transparency fallback, HC/RM parity, no transition: all)', () => {
    const css = readFileSync(join(__dirname, '..', 'formCheck.css'), 'utf8');
    expect(css).toContain('.fc-studio-corners');
    expect(css).toContain('.fc-studio-settings-sheet');
    expect(css).toContain('.fc-hud-layers-tray');
    expect(css).toContain('backdrop-filter: blur(20px) saturate(180%)');
    expect(css).toContain('inset 0 1px 0 rgba(255, 255, 255, 0.1)');
    expect(css).toContain('@media (prefers-reduced-transparency: reduce)');
    expect(css).toContain('html.a11y-contrast-high .fc-studio-settings-sheet');
    expect(css).toContain('html.a11y-reduce-motion .fc-studio-settings-sheet');
    expect(css).not.toMatch(/transition\s*:\s*all\b/);
  });
});
