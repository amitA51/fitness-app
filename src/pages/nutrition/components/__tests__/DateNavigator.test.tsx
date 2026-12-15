import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DateNavigator } from '../DateNavigator';

describe('DateNavigator', () => {
  it('enforces >= 44px tactile targets, Hebrew ARIA labels, and RTL prev-before-next order', () => {
    const goBack = vi.fn();
    const goForward = vi.fn();
    const onEditGoals = vi.fn();

    render(
      <DateNavigator
        isToday={true}
        selectedDate="2026-05-10"
        goBack={goBack}
        goForward={goForward}
        onEditGoals={onEditGoals}
      />
    );

    const prevBtn = screen.getByRole('button', { name: 'יום קודם' });
    const nextBtn = screen.getByRole('button', { name: 'יום הבא' });
    const goalsBtn = screen.getByRole('button', { name: 'עריכת יעדי תזונה' });

    for (const btn of [prevBtn, nextBtn, goalsBtn]) {
      expect(btn.style.minWidth).toBe('44px');
      expect(btn.style.minHeight).toBe('44px');
      expect(btn.className).toContain('active:scale-[0.98]');
      expect(btn.className).toContain('motion-reduce:active:scale-100');
    }

    // RTL visual order: inline-start (prev/older day) appears before inline-end (next/newer day)
    expect(
      prevBtn.compareDocumentPosition(nextBtn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();

    expect(nextBtn).toBeDisabled();
    expect(screen.getByText('היום')).toBeInTheDocument();

    fireEvent.click(prevBtn);
    fireEvent.click(goalsBtn);
    expect(goBack).toHaveBeenCalledTimes(1);
    expect(onEditGoals).toHaveBeenCalledTimes(1);
  });

  it('renders a 44px back-to-today button on past dates when onGoToToday is supplied', () => {
    const goForward = vi.fn();
    const onGoToToday = vi.fn();

    render(
      <DateNavigator
        isToday={false}
        selectedDate="2026-05-08"
        goBack={vi.fn()}
        goForward={goForward}
        onGoToToday={onGoToToday}
      />
    );

    const nextBtn = screen.getByRole('button', { name: 'יום הבא' });
    expect(nextBtn).not.toBeDisabled();

    const todayBtn = screen.getByRole('button', { name: 'חזרה להיום' });
    expect(todayBtn.style.minWidth).toBe('44px');
    expect(todayBtn.style.minHeight).toBe('44px');

    fireEvent.click(nextBtn);
    fireEvent.click(todayBtn);
    expect(goForward).toHaveBeenCalledTimes(1);
    expect(onGoToToday).toHaveBeenCalledTimes(1);
  });
});
