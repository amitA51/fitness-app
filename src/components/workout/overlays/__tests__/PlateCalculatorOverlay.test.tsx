import { fireEvent, render, screen, within } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PlateCalculatorOverlay from '../PlateCalculatorOverlay';

const mockReduced = vi.hoisted(() => ({ value: false }));

vi.mock('../../../../hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReduced.value,
  useMotionConfigMode: () => (mockReduced.value ? 'always' : 'user'),
}));

vi.mock('../../../../utils/haptics', () => ({
  triggerHaptic: vi.fn(),
  triggerHapticEffect: vi.fn(),
}));

function renderOverlay(props: Partial<React.ComponentProps<typeof PlateCalculatorOverlay>> = {}) {
  return render(
    <LazyMotion features={domAnimation}>
      <PlateCalculatorOverlay isOpen onClose={vi.fn()} initialTarget={100} {...props} />
    </LazyMotion>
  );
}

describe('PlateCalculatorOverlay — visual barbell sleeve & interactive controls', () => {
  beforeEach(() => {
    mockReduced.value = false;
  });

  it('renders machined SVG barbell sleeve with proportional plate heights and locking collar', () => {
    // 117.5 kg on 20 kg bar = 48.75 kg per side => [25, 20, 2.5, 1.25]
    renderOverlay({ initialTarget: 117.5, initialBar: 20 });

    const svg = screen.getByTestId('barbell-sleeve-svg');
    expect(svg).toBeInTheDocument();
    expect(svg.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByTestId('barbell-lock-collar')).toBeInTheDocument();

    const plates = screen.getAllByTestId('barbell-plate');
    expect(plates.map((p) => Number(p.getAttribute('data-plate-weight')))).toEqual([
      25, 20, 2.5, 1.25,
    ]);

    // Verify strictly descending proportional plate heights
    const heights = plates.map((p) => Number(p.getAttribute('data-plate-height')));
    for (let i = 1; i < heights.length; i++) {
      expect(heights[i - 1]).toBeGreaterThan(heights[i] ?? 0);
    }

    // Lime --fs-signal must never be used on non-PR barbell plates
    expect(svg.innerHTML).not.toContain('--fs-signal');
    // Localized Hebrew bar weight tag on sleeve (never English "20 kg")
    expect(svg.textContent).toContain('20 ק״ג');
    expect(svg.textContent).not.toContain('20 kg');
  });

  it('supports 20 / 15 / 10 kg barbell selector and updates per-side load live', () => {
    renderOverlay({ initialTarget: 60, initialBar: 20 });

    expect(screen.getByTestId('per-side-weight')).toHaveTextContent('20');

    const barGroup = screen.getByRole('group', { name: 'בחירה מהירה למשקל מוט' });
    expect(within(barGroup).getByRole('button', { name: 'מוט 20 ק״ג' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    const bar15 = within(barGroup).getByRole('button', { name: 'מוט 15 ק״ג' });
    const bar10 = within(barGroup).getByRole('button', { name: 'מוט 10 ק״ג' });
    expect(bar15).toBeInTheDocument();
    expect(bar10).toBeInTheDocument();

    // Switch to 10 kg bar -> (60 - 10) / 2 = 25 kg per side
    fireEvent.click(bar10);
    expect(bar10).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('per-side-weight')).toHaveTextContent('25');
  });

  it('provides >= 44px +/- 2.5 kg steppers, per-side breakdown pills, and 1-tap Apply CTA', () => {
    const onApplyWeight = vi.fn();
    const onClose = vi.fn();
    renderOverlay({ initialTarget: 100, initialBar: 20, onApplyWeight, onClose });

    const decBtn = screen.getByRole('button', { name: 'הפחתת משקל יעד ב-2.5 ק״ג' });
    const incBtn = screen.getByRole('button', { name: 'הגדלת משקל יעד ב-2.5 ק״ג' });
    expect(Number.parseInt(decBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);
    expect(Number.parseInt(incBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(44);

    // +2.5 kg -> 102.5 kg (41.25 kg per side = 25 + 15 + 1.25)
    fireEvent.click(incBtn);
    expect(screen.getByLabelText('משקל יעד (ק״ג)')).toHaveValue(102.5);
    expect(screen.getByTestId('per-side-weight')).toHaveTextContent('41.25');
    expect(screen.getByTestId('total-loaded-weight')).toHaveTextContent('102.5');

    const pillsList = screen.getByTestId('plate-breakdown-pills');
    expect(pillsList).toHaveTextContent('1× 25');
    expect(pillsList).toHaveTextContent('1× 15');
    expect(pillsList).toHaveTextContent('1× 1.25');

    // Apply weight CTA fires callback with loadedWeight and closes overlay
    const applyBtn = screen.getByRole('button', { name: /החל משקל לסט/ });
    expect(Number.parseInt(applyBtn.style.minHeight, 10)).toBeGreaterThanOrEqual(48);
    fireEvent.click(applyBtn);
    expect(onApplyWeight).toHaveBeenCalledWith(102.5);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders cleanly when prefers-reduced-motion is enabled and shows empty bar state', () => {
    mockReduced.value = true;
    renderOverlay({ initialTarget: 20, initialBar: 20 });

    expect(screen.queryAllByTestId('barbell-plate')).toHaveLength(0);
    expect(screen.queryByTestId('barbell-lock-collar')).not.toBeInTheDocument();
    expect(screen.getByText('מוט ריק — אין צורך בפלטות')).toBeInTheDocument();
  });
});
