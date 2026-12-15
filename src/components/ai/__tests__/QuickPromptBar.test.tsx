import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { AIContext } from '../../../services/ai/contextBuilder';
import { QuickPromptBar } from '../QuickPromptBar';
import { buildQuickPrompts } from '../quickPrompts';

const makeContext = (overrides: Partial<AIContext> = {}): AIContext =>
  ({
    fatigueScore: 35,
    recoveryScore: 78,
    trainingLoadRecommendation: 'maintain',
    neglectedMuscles: [],
    weakMuscles: [],
    topExercises: [],
    muscleRecovery: [],
    streakDays: 3,
    ...overrides,
  }) as unknown as AIContext;

describe('buildQuickPrompts & QuickPromptBar', () => {
  it('returns practical athletic prompts including camera form check when context is null', () => {
    const prompts = buildQuickPrompts(null);
    expect(prompts.map((p) => p.id)).toEqual([
      'today-workout',
      'form-check-analysis',
      'weekly-summary',
      'weekly-fatigue-recovery',
      'progressive-overload',
      'exercise-swap',
    ]);
    const formCheck = prompts.find((p) => p.id === 'form-check-analysis');
    expect(formCheck?.prompt).toBe('נתח את בדיקות הטכניקה האחרונות שלי מהמצלמה');
  });

  it('adds priority prompts for deload, stalled lift (stripping English suffix), and neglected muscle', () => {
    const ctx = makeContext({
      fatigueScore: 76,
      trainingLoadRecommendation: 'deload',
      neglectedMuscles: ['Hamstrings'],
      topExercises: [
        {
          exerciseName: 'לחיצת חזה במוט | Barbell Bench Press',
          currentEst1RM: 100,
          lastWeight: 85,
          lastReps: 6,
          progressPercent: -2,
        },
      ] as AIContext['topExercises'],
    });

    const prompts = buildQuickPrompts(ctx);
    expect(prompts.map((p) => p.id)).toEqual([
      'today-workout',
      'deload-check',
      'plateau-lift',
      'neglected-muscle',
      'form-check-analysis',
      'weekly-summary',
    ]);
    const plateau = prompts.find((p) => p.id === 'plateau-lift');
    expect(plateau?.label).toBe('נתקעתי ב-לחיצת חזה במוט — מה לשנות?');
    expect(plateau?.priority).toBe(true);
  });

  it('adds recovery-boost when recoveryScore < 55 and hybrid-balance when cardio is present', () => {
    const lowRecovery = buildQuickPrompts(makeContext({ recoveryScore: 42 }));
    expect(lowRecovery.some((p) => p.id === 'recovery-boost')).toBe(true);

    const withCardio = buildQuickPrompts(
      makeContext({
        cardio: { disciplines: [{ kind: 'run' }] } as unknown as AIContext['cardio'],
      })
    );
    expect(withCardio.some((p) => p.id === 'hybrid-balance')).toBe(true);
  });

  it('renders chips, handles clicks, and respects disabled & scroll layout props', () => {
    const onSelect = vi.fn();
    const { rerender } = render(
      <QuickPromptBar context={makeContext()} stalledExercise="סקוואט" onSelect={onSelect} />
    );

    const group = screen.getByRole('group', { name: 'שאלות מהירות למאמן' });
    expect(group).toBeInTheDocument();

    const stallBtn = screen.getByRole('button', { name: /נתקעתי ב-סקוואט/ });
    fireEvent.click(stallBtn);
    expect(onSelect).toHaveBeenCalledWith('נתקעתי ב-סקוואט — מה לשנות?');

    rerender(
      <QuickPromptBar
        context={null}
        onSelect={onSelect}
        disabled
        layout="scroll"
        ariaLabel="שאלות מותאמות"
      />
    );
    expect(screen.getByRole('group', { name: 'שאלות מותאמות' })).toHaveClass('scroll-snap');
    for (const btn of screen.getAllByRole('button')) {
      expect(btn).toBeDisabled();
    }
  });
});
