import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { saveFormCheckPrefs } from '../../../services/formCheck/prefs';
import { type RecordedRep, analyseVideo } from '../../../services/formCheck/session';
import { FormCheckOverlay } from '../FormCheckOverlay';
import { RepTimeline } from '../RepTimeline';

// The camera runner needs getUserMedia + WASM; these screens are tested up to
// the point where it would start.
vi.mock('../../../services/formCheck/session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../services/formCheck/session')>()),
  startLiveCoach: vi.fn(() => Promise.reject(new Error('no camera in tests'))),
  analyseVideo: vi.fn(() => Promise.reject(new Error('no video in tests'))),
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
  it('opens on the live camera with animated ExerciseFormGuide, phone-placement tip, and voice choices', () => {
    renderOverlay();
    expect(screen.getByRole('dialog', { name: /בדיקת תנועה במצלמה: סקוואט/ })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'הדגמת תנועה של סקוואט' })).toBeTruthy();
    expect(screen.getByText(/בודק עומק ונטייה/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'ספירה והערות' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(screen.getByRole('button', { name: /להפעיל מצלמה/ })).toBeTruthy();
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

  it('remembers the voice choice', () => {
    renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: 'רק ספירה' }));
    expect(screen.getByRole('button', { name: 'רק ספירה' }).getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(localStorage.getItem('form_check_prefs_v1')).toContain('"count"');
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

  it('closes from the header', () => {
    const { onClose } = renderOverlay();
    fireEvent.click(screen.getByRole('button', { name: 'סגירת בדיקת התנועה' }));
    expect(onClose).toHaveBeenCalled();
  });
});
