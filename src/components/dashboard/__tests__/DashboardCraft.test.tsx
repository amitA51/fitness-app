import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { WorkoutTemplate } from '../../../types';
import { LastWorkoutCard } from '../LastWorkoutCard';
import { TemplateItem } from '../TemplateQuickStart';
import { WeekHero } from '../WeekHero';

const sampleTemplate: WorkoutTemplate = {
  id: 'tpl-push',
  name: 'Push A',
  description: '',
  exercises: [
    {
      id: 'tpl-ex-1',
      exerciseId: 'bench',
      exerciseName: 'לחיצת חזה',
      targetMuscle: 'חזה',
      targetSets: 3,
      targetReps: 8,
      targetWeight: null,
      restSeconds: 90,
      order: 0,
      notes: '',
    },
  ],
  createdAt: '2026-10-01T10:00:00.000Z',
  updatedAt: '2026-10-01T10:00:00.000Z',
  lastUsed: null,
  timesUsed: 0,
  isFavorite: false,
};

describe('Dashboard pixel-craft contracts', () => {
  it('keeps the TemplateItem Play icon unflipped in RTL and applies reduced-motion-safe press feedback', () => {
    render(<TemplateItem template={sampleTemplate} onClick={vi.fn()} />);

    const btn = screen.getByRole('button', { name: /Push A/ });
    expect(btn.className).toContain('active:scale-[0.98]');
    expect(btn.className).toContain('motion-reduce:active:scale-100');

    const svgs = btn.querySelectorAll('svg');
    const playSvg = svgs[svgs.length - 1];
    expect(playSvg).toBeDefined();
    expect(playSvg?.style.transform).not.toContain('scaleX(-1)');
    expect(playSvg?.getAttribute('class') ?? '').not.toContain('rtl:-scale-x-100');
  });

  it('renders LastWorkoutCard digits with dir="ltr" .kinetic-number and PR pill in --fs-signal', () => {
    render(
      <MemoryRouter>
        <LastWorkoutCard
          recap={{
            id: 's-1',
            name: 'Upper A',
            dateLabel: 'אתמול',
            durationSec: 3200,
            volume: 4969.5,
            prCount: 2,
            distanceKm: 0,
          }}
        />
      </MemoryRouter>
    );

    const link = screen.getByRole('link', { name: /האימון האחרון: Upper A/ });
    expect(link.className).toContain('active:scale-[0.98]');
    expect(link.className).toContain('motion-reduce:active:scale-100');

    const volNum = screen.getByText('4,970');
    expect(volNum).toHaveAttribute('dir', 'ltr');
    expect(volNum.className).toContain('kinetic-number');

    const prCount = screen.getByText('2');
    expect(prCount).toHaveAttribute('dir', 'ltr');
    expect(prCount.className).toContain('kinetic-number');
    expect(prCount.parentElement?.style.background).toBe('var(--fs-signal)');
  });

  it('keeps WeekHero arc sublabel concise and places cardio distance cleanly below the arc', () => {
    render(<WeekHero sessions={3} target={4} volumeDeltaPct={14} distanceKm={5.4} />);

    expect(screen.getByText('אימונים השבוע')).toBeInTheDocument();
    expect(screen.queryByText(/אימונים מהיעד השבועי/)).toBeNull();
    expect(screen.getByText('5.4')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText(/אירובי השבוע/)).toBeInTheDocument();
  });
});
