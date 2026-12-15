import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { saveFormCheck } from '../../../services/formCheck/history';
import { CameraReviewCard } from '../CameraReviewCard';

beforeEach(() => localStorage.clear());

const START = '2026-12-14T10:00:00Z';
const END = '2026-12-14T11:00:00Z';

describe('CameraReviewCard', () => {
  it('shows, per filmed exercise, the sets, the clean reps and what to fix', () => {
    saveFormCheck({
      at: '2026-12-14T10:05:00Z',
      exercise: 'סקוואט | Back Squat',
      source: 'live',
      reps: 8,
      result: '',
      faults: [],
      repFaults: Array.from({ length: 8 }, () => []),
      judged: true,
      unclear: 0,
    });
    saveFormCheck({
      at: '2026-12-14T10:09:00Z',
      exercise: 'סקוואט | Back Squat',
      source: 'live',
      reps: 6,
      result: '',
      faults: ['depth'],
      repFaults: [[], [], [], [], ['depth'], ['depth']],
      repS: [1.6, 1.7, 1.8, 2, 2.3, 2.5],
      judged: true,
      unclear: 0,
    });
    render(<CameraReviewCard startTime={START} endTime={END} />);
    expect(screen.getByRole('heading', { name: 'מה המצלמה ראתה' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'סקוואט' })).toBeTruthy();
    expect(screen.getByText('8 · 6')).toBeTruthy();
    expect(screen.getByText('12 מתוך 14 חזרות בלי הערות')).toBeTruthy();
    expect(screen.getByText('לא עמוק — 2 חזרות (סט 2)')).toBeTruthy();
    expect(screen.getByText(/בסט האחרון החזרות האטו ב־45% — קרוב לכישלון/)).toBeTruthy();
    // Upgraded Form Accuracy Score badge + RTL progressbar
    const bar = screen.getByRole('progressbar', {
      name: 'ציון טכניקה לסקוואט',
    }) as HTMLProgressElement;
    expect(bar.value).toBeGreaterThanOrEqual(85);
    expect(screen.getByLabelText(/דיוק טכניקה לסקוואט/)).toBeTruthy();
    // The smart summary may not be on this screen (guest, offline): no promise.
    expect(screen.queryByText(/הסיכום החכם/)).toBeNull();
  });

  it('displays 100% elite badge for spotless sets and warn badge for safety-critical faults', () => {
    saveFormCheck({
      at: '2026-12-14T10:05:00Z',
      exercise: 'שכיבות סמיכה | Push Up',
      source: 'live',
      reps: 10,
      result: '',
      faults: [],
      repFaults: Array.from({ length: 10 }, () => []),
      judged: true,
      unclear: 0,
    });
    saveFormCheck({
      at: '2026-12-14T10:15:00Z',
      exercise: 'סקוואט | Back Squat',
      source: 'live',
      reps: 4,
      result: '',
      faults: ['valgus'],
      repFaults: [['valgus'], ['valgus'], ['valgus'], ['valgus']],
      judged: true,
      unclear: 0,
    });

    render(<CameraReviewCard startTime={START} endTime={END} />);
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.getByText('נקייה')).toBeTruthy();
    expect(screen.getByText('40%')).toBeTruthy();
    expect(screen.getByText('לשיפור')).toBeTruthy();

    const squatBar = screen.getByRole('progressbar', {
      name: 'ציון טכניקה לסקוואט',
    }) as HTMLProgressElement;
    expect(squatBar.value).toBe(40);
    const visualTrack = screen.getByTestId('score-bar-סקוואט');
    const fill = visualTrack.firstElementChild as HTMLElement | null;
    expect(fill?.style.transformOrigin).toBe('var(--progress-fill-origin-inline-start)');
  });

  it('omits the score badge and progress bar honestly on count-only sets', () => {
    saveFormCheck({
      at: '2026-12-14T10:10:00Z',
      exercise: 'כפיפות מרפקים | Barbell Curl',
      source: 'live',
      reps: 10,
      result: '',
      faults: [],
      repFaults: Array.from({ length: 10 }, () => []),
      judged: false,
      unclear: 0,
    });

    render(<CameraReviewCard startTime={START} endTime={END} />);
    expect(screen.getByRole('heading', { name: 'כפיפות מרפקים' })).toBeTruthy();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByLabelText(/דיוק טכניקה/)).toBeNull();
  });

  it('shows nothing when the camera was not used in this workout', () => {
    saveFormCheck({
      at: '2026-12-13T10:05:00Z',
      exercise: 'סקוואט',
      source: 'live',
      reps: 8,
      result: '',
      faults: [],
    });
    const { container } = render(<CameraReviewCard startTime={START} endTime={END} />);
    expect(container.innerHTML).toBe('');
  });
});
