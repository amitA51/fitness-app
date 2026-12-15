import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BentoMetricCard } from '../BentoMetricCard';
import { SegmentedArcGauge } from '../SegmentedArcGauge';

describe('SegmentedArcGauge accessibility', () => {
  it('never nests interactive flanking controls inside role="img"', () => {
    const onDec = vi.fn();
    const onInc = vi.fn();

    render(
      <SegmentedArcGauge
        progress={60}
        ariaLabel="זמן מנוחה נותר 01:00"
        value="01:00"
        sublabel="מתוך 01:30 מנוחה"
        leftControl={
          <button type="button" onClick={onDec} aria-label="הפחתת 15 שניות">
            -15
          </button>
        }
        rightControl={
          <button type="button" onClick={onInc} aria-label="הוספת 15 שניות">
            +15
          </button>
        }
      />
    );

    const img = screen.getByRole('img', { name: 'זמן מנוחה נותר 01:00' });
    const decBtn = screen.getByRole('button', { name: 'הפחתת 15 שניות' });
    const incBtn = screen.getByRole('button', { name: 'הוספת 15 שניות' });

    // No interactive controls may live inside role="img"
    expect(img.contains(decBtn)).toBe(false);
    expect(img.contains(incBtn)).toBe(false);
    expect(img.querySelector('button, a, input')).toBeNull();

    // SVG stays decorative
    const svg = img.querySelector('svg');
    expect(svg).toHaveAttribute('aria-hidden', 'true');

    fireEvent.click(decBtn);
    fireEvent.click(incBtn);
    expect(onDec).toHaveBeenCalledTimes(1);
    expect(onInc).toHaveBeenCalledTimes(1);
  });
});

describe('BentoMetricCard accessibility & interaction', () => {
  it('renders an interactive button with tactile press feedback respecting reduced motion', () => {
    const onClick = vi.fn();
    render(
      <BentoMetricCard
        tone="cardio"
        label="נפח השבוע"
        value="4.2k"
        unit="ק״ג"
        onClick={onClick}
        ariaLabel="נפח השבוע: 4200 קילוגרם"
      />
    );

    const btn = screen.getByRole('button', { name: 'נפח השבוע: 4200 קילוגרם' });
    expect(btn.className).toContain('active:scale-[0.98]');
    expect(btn.className).toContain('motion-reduce:active:scale-100');

    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
