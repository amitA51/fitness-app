import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AIContext } from '../../../services/ai/contextBuilder';
import { FORM_CHECK_HISTORY_KEY, type FormCheckEntry } from '../../../services/formCheck/history';
import { QuickPromptBar } from '../QuickPromptBar';
import { buildQuickPrompts } from '../quickPrompts';

const NOW = new Date('2026-06-15T12:00:00.000Z');

const makeFormCheck = (overrides: Partial<FormCheckEntry> = {}): FormCheckEntry => ({
  at: '2026-06-14T10:00:00.000Z',
  exercise: 'סקוואט | Squat',
  source: 'live',
  reps: 4,
  result: '4 חזרות',
  faults: [],
  repFaults: [[], [], [], []],
  judged: true,
  ...overrides,
});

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
  beforeEach(() => {
    localStorage.clear();
  });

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

  it('personalizes form-check chip into a priority coaching prompt on a recent faulted check', () => {
    // 2 of 4 reps have rank-2 'depth' fault (-38 each) -> avg (100 + 62 + 62 + 100) / 4 = 81%
    const faulted = makeFormCheck({
      exercise: 'סקוואט | Squat',
      faults: ['depth'],
      repFaults: [[], ['depth'], ['depth'], []],
      reps: 4,
    });

    const prompts = buildQuickPrompts(makeContext(), null, [faulted], NOW);
    const chip = prompts.find((p) => p.id === 'form-check-analysis');
    expect(chip).toEqual({
      id: 'form-check-analysis',
      label: 'שיפור סקוואט (81%)',
      prompt:
        'בבדיקת המצלמה האחרונה ב-סקוואט (ציון 81%) חזרה ההערה "ירידה לא מספיק עמוקה". אילו תיקונים ותרגילי עזר מומלצים?',
      icon: 'form-check',
      priority: true,
    });

    // Multi-fault picks highest-priority rule (rank 1 'valgus' over rank 3 'lean')
    const multiFault = makeFormCheck({
      exercise: 'סקוואט',
      faults: ['lean', 'valgus'],
      repFaults: undefined,
      reps: 6,
    });
    const multiChip = buildQuickPrompts(null, null, [multiFault], NOW).find(
      (p) => p.id === 'form-check-analysis'
    );
    expect(multiChip?.priority).toBe(true);
    expect(multiChip?.prompt).toContain('"ברכיים קורסות פנימה"');

    // QuickPromptBar renders priority chip styling and passes prompt on click
    const liveFaulted = makeFormCheck({
      at: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      exercise: 'סקוואט | Squat',
      faults: ['depth'],
      repFaults: [[], ['depth'], ['depth'], []],
      reps: 4,
    });
    const onSelect = vi.fn();
    render(
      <QuickPromptBar
        context={makeContext()}
        recentFormChecks={[liveFaulted]}
        onSelect={onSelect}
      />
    );
    const chipBtn = screen.getByRole('button', { name: 'שיפור סקוואט (81%)' });
    expect(chipBtn).toHaveClass('ai-prompt-chip--priority');
    fireEvent.click(chipBtn);
    expect(onSelect).toHaveBeenCalledWith(chip?.prompt);
  });

  it('shows a clean progression prompt when the recent camera check scored >= 85% with no faults', () => {
    const clean = makeFormCheck({
      exercise: 'דדליפט רומני | Romanian Deadlift',
      faults: [],
      repFaults: [[], [], [], [], []],
      reps: 5,
    });

    const prompts = buildQuickPrompts(makeContext(), null, [clean], NOW);
    const chip = prompts.find((p) => p.id === 'form-check-analysis');
    expect(chip?.label).toBe('ניתוח דדליפט רומני (100%)');
    expect(chip?.icon).toBe('form-check');
    expect(chip?.priority).toBeUndefined();
    expect(chip?.prompt).toContain('בבדיקת המצלמה האחרונה ב-דדליפט רומני התקבל ציון 100%');
  });

  it('falls back to generic camera check prompt when checks are stale (>14d), unjudged, warmup, or empty', () => {
    const stale = makeFormCheck({
      at: '2026-05-30T10:00:00.000Z', // 16 days before NOW
      faults: ['depth'],
      repFaults: [['depth'], ['depth']],
      reps: 2,
    });
    const unjudged = makeFormCheck({
      at: '2026-06-14T10:00:00.000Z',
      judged: false,
      faults: ['valgus'],
    });
    const warmup = makeFormCheck({
      at: '2026-06-14T11:00:00.000Z',
      warmup: true,
      faults: ['valgus'],
    });

    for (const fixture of [[], [stale], [unjudged], [warmup], [stale, unjudged, warmup]]) {
      const chip = buildQuickPrompts(null, null, fixture, NOW).find(
        (p) => p.id === 'form-check-analysis'
      );
      expect(chip).toEqual({
        id: 'form-check-analysis',
        label: 'ניתוח בדיקות טכניקה מהמצלמה',
        prompt: 'נתח את בדיקות הטכניקה האחרונות שלי מהמצלמה',
        icon: 'form-check',
      });
    }
  });

  it('reads recent checks from localStorage by default when recentFormChecks is omitted', () => {
    const recentStored = makeFormCheck({
      at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      exercise: 'שכיבות סמיכה',
      faults: ['sag'],
      repFaults: [['sag'], ['sag'], [], []],
      reps: 4,
    });
    localStorage.setItem(FORM_CHECK_HISTORY_KEY, JSON.stringify([recentStored]));

    const prompts = buildQuickPrompts(null);
    const chip = prompts.find((p) => p.id === 'form-check-analysis');
    expect(chip?.priority).toBe(true);
    expect(chip?.label).toBe('שיפור שכיבות סמיכה (70%)');
    expect(chip?.prompt).toContain('"גב תחתון שוקע"');
  });
});
