import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ActivityPicker } from '../ActivityPicker';

describe('ActivityPicker', () => {
  it('renders distinct icons for outdoor running (ריצה) vs treadmill (הליכון) and frames the expand trigger', () => {
    const onChange = vi.fn();
    render(
      <ActivityPicker value="run" onChange={onChange} variant="tiles" label="הפעילויות שלכם" />
    );

    const runBtn = screen.getByRole('button', { name: 'ריצה' });
    const treadmillBtn = screen.getByRole('button', { name: 'הליכון' });

    const runSvg = runBtn.querySelector('svg');
    const treadmillSvg = treadmillBtn.querySelector('svg');
    expect(runSvg).not.toBeNull();
    expect(treadmillSvg).not.toBeNull();
    expect(runSvg?.innerHTML).not.toBe(treadmillSvg?.innerHTML);

    const expandToggle = screen.getByRole('button', { name: 'כל הפעילויות' });
    expect(expandToggle.className).toContain('cardio-more--surface');
    expect(expandToggle).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(expandToggle);
    expect(screen.getByRole('button', { name: 'פחות פעילויות' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });
});
