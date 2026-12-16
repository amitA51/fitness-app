import { render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { describe, expect, it, vi } from 'vitest';
import type { PersonalRecord } from '../../../../services/prService';
import PRCelebrationBanner from '../PRCelebrationBanner';

vi.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => true,
}));

describe('PRCelebrationBanner', () => {
  it('splits bilingual pipe exercise names, normalizes gershayim, and renders an inset PR pill without negative top clipping', () => {
    const pr: PersonalRecord = {
      id: 'pr-1',
      exerciseId: 'squat',
      exerciseName: 'סקוואט | Back Squat',
      type: 'volume',
      value: 880,
      weight: 110,
      reps: 8,
      date: '2026-12-16T00:00:00.000Z',
    };

    const { container } = render(
      <LazyMotion features={domAnimation}>
        <PRCelebrationBanner pr={pr} onDismiss={vi.fn()} />
      </LazyMotion>
    );

    expect(screen.getByText('סקוואט')).toBeInTheDocument();
    expect(container.textContent).not.toContain('|');
    expect(container.textContent).not.toContain('ק"ג');
    expect(container.textContent).toContain('ק״ג');
    expect(screen.getByText('PR')).toBeInTheDocument();
    expect(container.querySelector('.-top-2\\.5')).toBeNull();

    // Anchored above the bottom workout action bar so it never occludes Rest Timer controls at top.
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.className).not.toContain('top-16');
    expect(wrapper.className).toContain('bottom-');
    expect(wrapper.className).toContain('pointer-events-none');
    expect(wrapper.firstElementChild?.className).toContain('pointer-events-auto');
  });
});
