import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { BbtDay, BbtExercise } from '../../../services/programCatalogService';
import { ProgramDayCard } from '../ProgramDayCard';
import { summarizeProgramDayVolume } from '../programDaySummary';

const makeExercise = (overrides: Partial<BbtExercise> = {}): BbtExercise => ({
  order: 1,
  name: 'Incline Barbell Press',
  nameHe: 'לחיצת חזה בשיפוע עליון',
  muscle: 'Chest',
  warmupSets: '2',
  workingSets: 3,
  reps: '6-8',
  targetReps: 6,
  earlyRpe: '7',
  lastRpe: '8',
  rpeTarget: 8,
  rest: '2-3 min',
  restSeconds: 120,
  technique: '',
  techniqueHe: '',
  sub1: 'Incline Dumbbell Press',
  sub1He: 'לחיצת משקולות בשיפוע עליון',
  sub2: '',
  sub2He: '',
  notes: '',
  ...overrides,
});

const makeDay = (exercises: BbtExercise[]): BbtDay => ({
  week: 1,
  block: 'Foundation Block',
  blockHe: 'בלוק יסוד',
  dayType: 'Upper',
  focus: 'Strength',
  day: 'Upper (Strength Focus)',
  dayHe: 'פלג גוף עליון · דגש כוח',
  exercises,
});

describe('summarizeProgramDayVolume', () => {
  it('computes total working sets and 5-minute rounded session estimate', () => {
    // 7 exercises, 18 sets -> 18 * 2.5 + 7 * 1.5 = 55.5 -> 55 min
    const exercises = [
      makeExercise({ order: 1, workingSets: 3 }),
      makeExercise({ order: 2, workingSets: 3 }),
      makeExercise({ order: 3, workingSets: 3 }),
      makeExercise({ order: 4, workingSets: 3 }),
      makeExercise({ order: 5, workingSets: 2 }),
      makeExercise({ order: 6, workingSets: 2 }),
      makeExercise({ order: 7, workingSets: 2 }),
    ];
    expect(summarizeProgramDayVolume(exercises)).toEqual({
      exerciseCount: 7,
      totalSets: 18,
      estimatedMinutes: 55,
    });
  });

  it('clamps short non-empty sessions to 5 minutes and handles empty lists', () => {
    expect(summarizeProgramDayVolume([makeExercise({ workingSets: 1 })])).toEqual({
      exerciseCount: 1,
      totalSets: 1,
      estimatedMinutes: 5,
    });
    expect(summarizeProgramDayVolume([])).toEqual({
      exerciseCount: 0,
      totalSets: 0,
      estimatedMinutes: 0,
    });
  });
});

describe('ProgramDayCard', () => {
  it('displays exercise count, total working sets, and estimated minutes in collapsed header', () => {
    const day = makeDay([
      makeExercise({ order: 1, workingSets: 3 }),
      makeExercise({ order: 2, workingSets: 4 }),
      makeExercise({ order: 3, workingSets: 3 }),
    ]);

    render(
      <ProgramDayCard
        day={day}
        week={1}
        swaps={{}}
        done={false}
        isCurrent
        expanded={false}
        starting={false}
        onToggle={vi.fn()}
        onStart={vi.fn()}
        onSwap={vi.fn()}
      />
    );

    // 3 exercises, 10 sets -> 10 * 2.5 + 3 * 1.5 = 29.5 -> 30 min
    const trigger = screen.getByRole('button', { name: /פלג גוף עליון · דגש כוח/ });
    expect(trigger).toHaveTextContent('3 תרגילים · 10 סטים · ~30 דק׳');

    const kineticNums = trigger.querySelectorAll('.kinetic-number[dir="ltr"]');
    expect(Array.from(kineticNums).map((el) => el.textContent)).toEqual(['3', '10', '~30']);
  });

  it('uses singular Hebrew pluralization for 1 exercise / 1 set and shows done state', () => {
    const day = makeDay([makeExercise({ order: 1, workingSets: 1 })]);

    render(
      <ProgramDayCard
        day={day}
        week={2}
        swaps={{}}
        done
        isCurrent={false}
        expanded={false}
        starting={false}
        onToggle={vi.fn()}
        onStart={vi.fn()}
        onSwap={vi.fn()}
      />
    );

    const trigger = screen.getByRole('button', { name: /פלג גוף עליון · דגש כוח/ });
    expect(trigger).toHaveTextContent('תרגיל אחד · סט אחד · ~5 דק׳ · הושלם');
  });

  it('triggers toggle, swap, and start workout callbacks when expanded', () => {
    const onToggle = vi.fn();
    const onStart = vi.fn();
    const onSwap = vi.fn();
    const day = makeDay([makeExercise({ order: 1, workingSets: 3 })]);

    render(
      <ProgramDayCard
        day={day}
        week={1}
        swaps={{}}
        done={false}
        isCurrent
        expanded
        starting={false}
        onToggle={onToggle}
        onStart={onStart}
        onSwap={onSwap}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /פלג גוף עליון · דגש כוח/ }));
    expect(onToggle).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'לחיצת משקולות בשיפוע עליון' }));
    expect(onSwap).toHaveBeenCalledWith(1, 'לחיצת משקולות בשיפוע עליון | Incline Dumbbell Press');

    fireEvent.click(screen.getByRole('button', { name: 'התחלת אימון זה' }));
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('enforces tactile active scale and 3-way reduced-motion parity in program.css', () => {
    const css = readFileSync(join(__dirname, '..', 'program.css'), 'utf8');
    expect(css).toContain('.prog-day-card__trigger:active');
    expect(css).toContain('.prog-week-btn:active');
    expect(css).toContain('transform: scale(0.97)');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('html.reduce-motion .prog-day-card__trigger:active');
    expect(css).toContain('html.a11y-reduce-motion .prog-day-card__trigger:active');
  });
});
