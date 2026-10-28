import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { CardioEffortLine, cardioEffortText } from '../../../../components/cardio/CardioEffortLine';
import type { CardioActivity, WorkoutSession } from '../../../../types';
import { buildCardioSession, cardioEffortsOf } from '../../../../utils/cardio';
import { CardioSection } from '../CardioSection';

vi.mock('../../../../services/localStateMirror', () => ({ mirrorLocalKey: vi.fn() }));

const DAY = 24 * 60 * 60 * 1000;

const session = (
  activity: CardioActivity,
  durationSec: number,
  distanceKm: number | null,
  daysAgo: number
): WorkoutSession =>
  buildCardioSession({
    activity,
    startTime: new Date(Date.now() - daysAgo * DAY - 2 * 60 * 60 * 1000).toISOString(),
    durationSec,
    distanceKm,
  });

function show(sessions: WorkoutSession[]) {
  return render(
    <MemoryRouter>
      <CardioSection sessions={sessions} />
    </MemoryRouter>
  );
}

describe('Progress › cardio with sports that have no distance', () => {
  it('lists yoga and padel by name with their time, and no kilometres or pace anywhere', () => {
    show([session('yoga', 3600, null, 1), session('padel', 5400, 3.4, 2)]);

    expect(screen.getByText('הפעילויות שלכם ב־30 הימים האחרונים')).toBeInTheDocument();
    expect(screen.getByText('יוגה')).toBeInTheDocument();
    expect(screen.getByText('פאדל')).toBeInTheDocument();
    expect(screen.getByText('1:00:00')).toBeInTheDocument();
    expect(screen.getByText('1:30:00')).toBeInTheDocument();
    // The week is counted in minutes, which every sport has.
    expect(screen.getByText('דקות פעילות בשבוע')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/ק״מ/);
    expect(document.body.textContent).not.toContain('מכשירים ואחר');
  });

  it('keeps a runner on running kilometres and lists the sports beside', () => {
    show([session('run', 1800, 5, 1), session('tennis', 3600, null, 2)]);
    expect(screen.getByText('קילומטרים ריצה בשבוע')).toBeInTheDocument();
    expect(screen.getByText('פעילויות נוספות ב־30 הימים האחרונים')).toBeInTheDocument();
    expect(screen.getByText('טניס')).toBeInTheDocument();
  });
});

describe('the cardio list line for a sport without distance', () => {
  it('is the time alone — no "0 ק״מ" and no pace', () => {
    const [effort] = cardioEffortsOf(session('padel', 5400, 3.4, 0));
    if (!effort) throw new Error('expected an effort');
    expect(cardioEffortText(effort)).toBe('1:30:00');
    const { container } = render(<CardioEffortLine effort={effort} />);
    expect(container.textContent).toBe('1:30:00');
  });

  it('still shows distance and speed for a SUP outing that has one', () => {
    const [effort] = cardioEffortsOf(session('sup', 3600, 6, 0));
    if (!effort) throw new Error('expected an effort');
    expect(cardioEffortText(effort)).toBe('1:00:00 · 6 ק״מ · 6.0 קמ״ש');
  });
});
