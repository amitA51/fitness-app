import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CalorieHero } from '../CalorieHero';

describe('CalorieHero', () => {
  it('renders zero interactive buttons inside role="img" and keeps all buttons >= 44px', () => {
    const onEditGoals = vi.fn();
    const onToggleDayType = vi.fn();

    const { container } = render(
      <CalorieHero
        calories={1450}
        goal={2200}
        coachTarget={false}
        isToday={true}
        onEditGoals={onEditGoals}
        cyclingEnabled={true}
        dayType="training"
        onToggleDayType={onToggleDayType}
        todayMacros={{ calories: 1450, protein: 120, carbs: 160, fat: 45 }}
        macroGoals={{ calories: 2200, protein: 160, carbs: 220, fat: 70 }}
        proteinPct={75}
        carbsPct={73}
        fatPct={64}
      />
    );

    const imgNodes = container.querySelectorAll('[role="img"]');
    expect(imgNodes.length).toBeGreaterThan(0);
    for (const img of imgNodes) {
      expect(img.querySelectorAll('button, a, input, [tabindex="0"]')).toHaveLength(0);
    }

    const editBtn = screen.getByRole('button', { name: 'עריכת יעדי תזונה' });
    expect(editBtn.style.minWidth).toBe('44px');
    expect(editBtn.style.minHeight).toBe('44px');
    expect(editBtn.className).toContain('active:scale-[0.98]');
    expect(editBtn.className).toContain('motion-reduce:active:scale-100');

    const cycleBtn = screen.getByRole('button', { name: /יום אימון פעיל/ });
    expect(cycleBtn.style.minHeight).toBe('44px');
    expect(cycleBtn.className).toContain('active:scale-[0.98]');
    expect(cycleBtn.className).toContain('motion-reduce:active:scale-100');

    fireEvent.click(editBtn);
    fireEvent.click(cycleBtn);
    expect(onEditGoals).toHaveBeenCalledTimes(1);
    expect(onToggleDayType).toHaveBeenCalledTimes(1);

    // Displays both consumed/goal and percentage cleanly
    expect(screen.getByText('1,450/2,200')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('66%')).toHaveAttribute('dir', 'ltr');
  });

  it('preserves the + overshoot prefix and uses AA-safe text tokens when over target', () => {
    render(
      <CalorieHero
        calories={2500}
        goal={2200}
        coachTarget={false}
        isToday={true}
        onEditGoals={vi.fn()}
        todayMacros={{ calories: 2500, protein: 190, carbs: 250, fat: 80 }}
        macroGoals={{ calories: 2200, protein: 160, carbs: 220, fat: 70 }}
        proteinPct={100}
        carbsPct={100}
        fatPct={100}
      />
    );

    expect(screen.getByText('מעל היעד')).toBeInTheDocument();
    expect(screen.getByText('+', { exact: false })).toBeInTheDocument();
    const overProtein = screen.getByText('190');
    expect(overProtein.style.color).toBe('var(--atmo-strength-text)');
  });

  it('locks the cycling toggle when a coach target is active', () => {
    render(
      <CalorieHero
        calories={1000}
        goal={2000}
        coachTarget={true}
        isToday={false}
        onEditGoals={vi.fn()}
        cyclingEnabled={true}
        dayType="rest"
        onToggleDayType={vi.fn()}
      />
    );

    expect(screen.getByText('נותרו ליום')).toBeInTheDocument();
    expect(screen.getByText('יעד מהמאמן')).toBeInTheDocument();
    const cycleBtn = screen.getByRole('button', { name: /נעול על ידי יעד המאמן/ });
    expect(cycleBtn).toBeDisabled();
  });
});
