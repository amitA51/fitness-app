import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RecordedRep } from '../../../services/formCheck/session';
import { ExerciseFormGuide } from '../ExerciseFormGuide';
import { FormCheckHudBar } from '../FormCheckHudBar';
import { type RecordedClip, SetReplaySheet } from '../SetReplaySheet';

const makeRep = (
  n: number,
  startAt: number,
  durationS: number,
  faults: RecordedRep['faults'] = [],
  extra: Partial<RecordedRep> = {}
): RecordedRep => ({
  n,
  startAt,
  at: startAt + durationS,
  durationS,
  faults,
  detail: '',
  unclear: false,
  judged: true,
  ...extra,
});

afterEach(() => {
  document.documentElement.classList.remove('reduce-motion');
  vi.restoreAllMocks();
});

describe('ExerciseFormGuide', () => {
  it('renders full detail view with kinematic SVG, phase controls, phone placement, 3 steps, and RULE mistakes', () => {
    render(<ExerciseFormGuide kind="squat" mode="full" />);

    expect(screen.getByRole('heading', { name: 'סקוואט' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    // 3-step checklist
    expect(screen.getByText('איך לבצע נכון')).toBeTruthy();
    expect(screen.getByText(/לעמוד ברוחב כתפיים/)).toBeTruthy();
    // Phone placement (numerals isolated LTR inside RTL distance span)
    expect(screen.getByText('גובה מותניים')).toBeTruthy();
    const distDigits = screen.getByText('2–3');
    expect(distDigits.getAttribute('dir')).toBe('ltr');
    expect(distDigits.parentElement?.textContent).toBe('2–3 מ׳');
    // Mistake badges sourced from RULE
    expect(screen.getByText('מה המצלמה בודקת')).toBeTruthy();
    expect(screen.getByText('ברכיים קורסות פנימה')).toBeTruthy();
    expect(screen.getByText('ירידה לא מספיק עמוקה')).toBeTruthy();
    expect(screen.getByText('נטייה קדימה מוגזמת')).toBeTruthy();

    // Play/Pause toggle works
    const playPause = screen.getByRole('button', { name: 'השהיית ההדגמה' });
    expect(playPause.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(playPause);
    expect(screen.getByRole('button', { name: 'הפעלת ההדגמה' }).getAttribute('aria-pressed')).toBe(
      'false'
    );

    // 0.5x / 1x slow-motion toggle works
    const slowBtn = screen.getByRole('button', { name: 'הילוך איטי להדגמה' });
    expect(slowBtn.getAttribute('aria-pressed')).toBe('false');
    expect(slowBtn.textContent).toBe('1×');
    fireEvent.click(slowBtn);
    const normalBtn = screen.getByRole('button', { name: 'מהירות הדגמה רגילה' });
    expect(normalBtn.getAttribute('aria-pressed')).toBe('true');
    expect(normalBtn.textContent).toBe('0.5×');
  });

  it('respects useReducedMotion without auto-looping and lets user step through phases', () => {
    document.documentElement.classList.add('reduce-motion');
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame');

    render(<ExerciseFormGuide kind="pushup" mode="full" />);

    // Must not start a 60fps rAF animation loop under reduced motion.
    expect(rafSpy).not.toHaveBeenCalled();
    // Focus phase (bottom of push-up with 90° target) is selected initially.
    const lowPhaseBtn = screen.getByRole('button', { name: /חזה קרוב לרצפה/ });
    expect(lowPhaseBtn.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getAllByText('90°').length).toBeGreaterThanOrEqual(1);

    // Stepping to another phase updates selection immediately.
    const startPhaseBtn = screen.getByRole('button', { name: /עמדת מוצא/ });
    fireEvent.click(startPhaseBtn);
    expect(startPhaseBtn.getAttribute('aria-pressed')).toBe('true');
    expect(lowPhaseBtn.getAttribute('aria-pressed')).toBe('false');
  });

  it('renders compact setup mode without the long checklist/mistakes list', () => {
    render(<ExerciseFormGuide kind="rdl" mode="full" compact />);

    expect(screen.getByRole('img', { name: 'הדגמת תנועה של דדליפט רומני' })).toBeTruthy();
    expect(screen.getByText('קיפול מהירך ומוט צמוד לרגליים')).toBeTruthy();
    expect(screen.queryByText('איך לבצע נכון')).toBeNull();
    expect(screen.queryByText('מה המצלמה בודקת')).toBeNull();
  });

  it('omits duplicate title and muscle chips when hideHeader is true while keeping targetCue and figure', () => {
    render(<ExerciseFormGuide kind="squat" mode="full" hideHeader surface="card" />);

    expect(screen.queryByRole('heading', { name: 'סקוואט' })).toBeNull();
    expect(screen.queryByText('ארבע-ראשי')).toBeNull();
    expect(screen.getByText('ירך מתחת לקו הברך (90° ומטה)')).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    expect(screen.getByText('איך לבצע נכון')).toBeTruthy();
  });

  it('renders PiP mini-guide with animated figure, phase label, and 44x44 close button', () => {
    const onClose = vi.fn();
    render(<ExerciseFormGuide kind="squat" mode="pip" onClose={onClose} />);

    expect(screen.getByRole('complementary', { name: 'הדגמת תנועה: סקוואט' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    const closeBtn = screen.getByRole('button', { name: 'סגירת תצוגת ההדגמה' });
    expect(closeBtn.style.width).toBe('44px');
    expect(closeBtn.style.height).toBe('44px');
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('FormCheckHudBar', () => {
  it('displays view pill, live joint angle, live form score once reps are judged, and toggles', () => {
    const onToggleDemoPip = vi.fn();
    const onToggleAngles = vi.fn();
    const onFlipCamera = vi.fn();
    const onToggleRecord = vi.fn();

    render(
      <FormCheckHudBar
        view="side"
        framingReady
        kind="squat"
        primaryAngleDeg={92.4}
        reps={[makeRep(1, 0, 1.6), makeRep(2, 2.5, 1.6)]}
        showDemoPip
        onToggleDemoPip={onToggleDemoPip}
        showAngles={false}
        onToggleAngles={onToggleAngles}
        rearCamera={false}
        onFlipCamera={onFlipCamera}
        canRecord
        recording
        onToggleRecord={onToggleRecord}
      />
    );

    expect(screen.getByText('צד')).toBeTruthy();
    expect(screen.getByText('ברך')).toBeTruthy();
    expect(screen.getByText('92°')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();

    const pipBtn = screen.getByRole('button', { name: 'הסתרת הדגמת התרגיל' });
    expect(pipBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(pipBtn);
    expect(onToggleDemoPip).toHaveBeenCalledTimes(1);

    const anglesBtn = screen.getByRole('button', { name: 'הצגת זוויות ושלד' });
    expect(anglesBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(anglesBtn);
    expect(onToggleAngles).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'מעבר למצלמה אחורית' }));
    expect(onFlipCamera).toHaveBeenCalledTimes(1);

    const recBtn = screen.getByRole('button', { name: 'עצירת הקלטת הסט' });
    expect(recBtn.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(recBtn);
    expect(onToggleRecord).toHaveBeenCalledTimes(1);
  });

  it('shows 3D pill in count-only mode and hides form score & record button when unavailable', () => {
    render(
      <FormCheckHudBar
        view="slant"
        countOnly
        framingReady={false}
        reps={[makeRep(1, 0, 1.5, [], { judged: false })]}
        showDemoPip={false}
        onToggleDemoPip={vi.fn()}
        showAngles
        onToggleAngles={vi.fn()}
        onFlipCamera={vi.fn()}
        canRecord={false}
      />
    );

    expect(screen.getByText('3D')).toBeTruthy();
    expect(screen.queryByLabelText(/ציון טכניקה חי/)).toBeNull();
    expect(screen.queryByRole('button', { name: /הקלטת הסט/ })).toBeNull();
  });

  it('surfaces 3-bar signal strength, front-view symmetry badge, dark lighting warning, and ghost toggle', () => {
    const onToggleGhost = vi.fn();
    render(
      <FormCheckHudBar
        view="front"
        framingReady
        kind="squat"
        signalBars={3}
        symmetryPct={96}
        lighting={{ luma: 30, quality: 'dark', hintHe: 'תאורה חלשה — הפנו מקור אור' }}
        showDemoPip={false}
        onToggleDemoPip={vi.fn()}
        showGhost={false}
        onToggleGhost={onToggleGhost}
        showAngles
        onToggleAngles={vi.fn()}
        onFlipCamera={vi.fn()}
      />
    );

    expect(screen.getByLabelText('איכות זיהוי תנועה: 3 מתוך 3')).toBeTruthy();
    expect(screen.getByLabelText('סימטריה דו-צדדית: 96 אחוז')).toBeTruthy();
    expect(screen.getByText('96%')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('תאורה חלשה — הפנו מקור אור');

    const ghostBtn = screen.getByRole('button', { name: 'הצגת קווי יעד לתנוחה' });
    expect(ghostBtn.getAttribute('aria-pressed')).toBe('false');
    expect(ghostBtn.parentElement?.style.flexWrap).toBe('nowrap');
    fireEvent.click(ghostBtn);
    expect(onToggleGhost).toHaveBeenCalledTimes(1);
  });
});

describe('SetReplaySheet', () => {
  it('renders video with playsInline, Form Score strip, rep-seek timeline, download, coach handoff, and privacy note', () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const download = vi.fn();
    const onAskCoach = vi.fn();
    const onClose = vi.fn();
    const clip: RecordedClip = {
      url: 'blob:https://sparkos.local/set-1',
      mimeType: 'video/mp4',
      durationMs: 14_000,
      download,
    };
    const reps: RecordedRep[] = [
      makeRep(1, 1.0, 1.5, []),
      makeRep(2, 4.2, 1.7, ['depth']),
      makeRep(3, 8.0, 2.1, []),
    ];

    render(
      <SetReplaySheet
        isOpen
        clip={clip}
        exerciseName="סקוואט | Back Squat"
        reps={reps}
        onClose={onClose}
        onAskCoach={onAskCoach}
      />
    );

    expect(screen.getByRole('dialog', { name: 'צפייה חוזרת בסט: סקוואט' })).toBeTruthy();

    const video = document.querySelector('video') as HTMLVideoElement | null;
    expect(video).not.toBeNull();
    expect(video?.playsInline).toBe(true);
    expect(video?.getAttribute('src')).toBe(clip.url);

    // Form Score summary strip
    expect(screen.getByText('ציון טכניקה')).toBeTruthy();
    expect(screen.getByText('2/3')).toBeTruthy();

    // Tapping rep 2 seeks video to startAt - 0.25 and triggers playback
    const rep2Btn = screen.getByRole('button', { name: /חזרה 2/ });
    fireEvent.click(rep2Btn);
    expect(video?.currentTime).toBeCloseTo(3.95, 2);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(rep2Btn.getAttribute('aria-pressed')).toBe('true');

    // 0.5x / 1x playback speed toggle updates video.playbackRate and persists across rep seeks
    const slowBtn = screen.getByRole('button', { name: 'הילוך איטי 0.5x' });
    fireEvent.click(slowBtn);
    expect(slowBtn.getAttribute('aria-pressed')).toBe('true');
    expect(video?.playbackRate).toBe(0.5);
    fireEvent.click(screen.getByRole('button', { name: /חזרה 1/ }));
    expect(video?.playbackRate).toBe(0.5);
    fireEvent.click(screen.getByRole('button', { name: 'מהירות רגילה 1x' }));
    expect(video?.playbackRate).toBe(1);

    // Download button triggers clip.download
    fireEvent.click(screen.getByRole('button', { name: 'הורדת סרטון' }));
    expect(download).toHaveBeenCalledTimes(1);

    // Coach handoff passes structured Hebrew summary
    fireEvent.click(screen.getByRole('button', { name: 'שאלו את המאמן' }));
    expect(onAskCoach).toHaveBeenCalledWith(expect.stringContaining('ניתוח סט — סקוואט'));

    // Privacy disclaimer visible
    expect(screen.getByText('הסרטון נשמר זמנית במכשיר בלבד ויימחק בסגירה')).toBeTruthy();

    // Close button invokes onClose
    fireEvent.click(screen.getByRole('button', { name: 'סגירה' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
