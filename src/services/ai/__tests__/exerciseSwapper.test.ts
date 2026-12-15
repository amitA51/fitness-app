import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PersonalExercise } from '../../../types';
import { AIError, type AIProvider, resetAIProvider, setAIProvider } from '../core';
import {
  type ExerciseSwapInput,
  MAX_SWAP_CANDIDATES,
  filterSwapCandidates,
  isAiSwapAvailable,
  parseSwapResponse,
  suggestOfflineSwaps,
  suggestSmartSwaps,
} from '../exerciseSwapper';

const makeExercise = (
  id: string,
  name: string,
  muscleGroup: string,
  primaryMuscle: string,
  equipment: string,
  mechanic: 'compound' | 'isolation' = 'compound',
  extra: Partial<PersonalExercise> = {}
): PersonalExercise => ({
  id,
  name,
  muscleGroup,
  targetMuscle: muscleGroup,
  primaryMuscle,
  equipment,
  mechanic,
  force: muscleGroup === 'Back' ? 'pull' : 'push',
  level: 'beginner',
  category: 'strength',
  ...extra,
});

const SWAP_CATALOG: PersonalExercise[] = [
  // Chest
  makeExercise('ch-bench', 'לחיצת חזה | Bench Press', 'Chest', 'chest', 'barbell', 'compound'),
  makeExercise(
    'ch-machine',
    'לחיצת חזה במכונת האמר | Hammer Strength Chest Press',
    'Chest',
    'chest',
    'machine',
    'compound'
  ),
  makeExercise(
    'ch-db',
    'לחיצת חזה עם משקולות | Dumbbell Press',
    'Chest',
    'chest',
    'dumbbell',
    'compound'
  ),
  makeExercise(
    'ch-floor',
    'לחיצת רצפה עם משקולות | Dumbbell Floor Press',
    'Chest',
    'chest',
    'dumbbell',
    'compound'
  ),
  makeExercise('ch-cable', 'פרפר בכבלים | Cable Fly', 'Chest', 'chest', 'cable', 'isolation'),
  makeExercise('ch-pushup', 'שכיבות סמיכה | Push Up', 'Chest', 'chest', 'bodyweight', 'compound'),
  makeExercise(
    'ch-band',
    'שכיבות סמיכה עם גומייה | Banded Push-Up',
    'Chest',
    'chest',
    'band',
    'compound',
    {
      level: 'intermediate',
    }
  ),
  makeExercise(
    'ch-guillotine',
    'לחיצת גיליוטינה | Guillotine Press',
    'Chest',
    'chest',
    'barbell',
    'compound',
    {
      level: 'expert',
    }
  ),
  // Legs
  makeExercise('lg-squat', 'סקוואט | Back Squat', 'Legs', 'quadriceps', 'barbell', 'compound', {
    level: 'intermediate',
  }),
  makeExercise(
    'lg-goblet',
    'סקוואט גביע | Goblet Squat',
    'Legs',
    'quadriceps',
    'dumbbell',
    'compound'
  ),
  makeExercise(
    'lg-legpress',
    'לחיצת רגליים במכונה | Leg Press',
    'Legs',
    'quadriceps',
    'machine',
    'compound'
  ),
  makeExercise(
    'lg-bw-squat',
    'סקוואט משקל גוף | Bodyweight Squat',
    'Legs',
    'quadriceps',
    'bodyweight',
    'compound'
  ),
  makeExercise('lg-bridge', 'גשר ישבן | Glute Bridge', 'Legs', 'glutes', 'bodyweight', 'isolation'),
  makeExercise('lg-deadlift', 'דדליפט | Deadlift', 'Legs', 'hamstrings', 'barbell', 'compound', {
    force: 'pull',
    level: 'intermediate',
  }),
  makeExercise(
    'lg-sissy',
    'סיסי סקוואט | Sissy Squat',
    'Legs',
    'quadriceps',
    'bodyweight',
    'isolation',
    {
      level: 'expert',
    }
  ),
  // Back
  makeExercise(
    'bk-pulldown',
    'משיכת פולי עליון | Lat Pulldown',
    'Back',
    'lats',
    'cable',
    'compound'
  ),
  makeExercise(
    'bk-db-row',
    'חתירה ביד אחת | Single Arm Dumbbell Row',
    'Back',
    'middle back',
    'dumbbell',
    'compound'
  ),
  makeExercise(
    'bk-table-row',
    'חתירה מתחת לשולחן | Table Row',
    'Back',
    'middle back',
    'bodyweight',
    'compound'
  ),
  // Cardio (must be excluded for strength swaps)
  makeExercise(
    'cd-run',
    'ריצה על מסילה | Treadmill Run',
    'Cardio',
    'cardio',
    'machine',
    'compound',
    {
      category: 'cardio',
      trackingType: 'cardio',
    }
  ),
];

describe('exerciseSwapper — filterSwapCandidates', () => {
  it('auto-resolves active exercise from catalog, matches muscle, and excludes active exercise', () => {
    const filtered = filterSwapCandidates(
      {
        exerciseName: 'לחיצת חזה במכונת האמר | Hammer Strength Chest Press',
        reason: 'machine_busy',
      },
      SWAP_CATALOG
    );

    expect(filtered.resolvedActive.primaryMuscle).toBe('chest');
    expect(filtered.resolvedActive.equipment).toBe('machine');
    expect(filtered.candidates.length).toBeGreaterThan(0);
    expect(filtered.candidates.some((c) => c.id === 'ch-machine')).toBe(false);
    expect(filtered.candidates.every((c) => c.muscleGroup === 'Chest')).toBe(true);
    expect(filtered.candidates.some((c) => c.id === 'cd-run')).toBe(false);
  });

  it('caps pre-filtered candidates at <= 25 items', () => {
    const bigCatalog: PersonalExercise[] = Array.from({ length: 50 }, (_, i) =>
      makeExercise(
        `ch-extra-${i}`,
        `תרגיל חזה ${i} | Chest Move ${i}`,
        'Chest',
        'chest',
        'dumbbell'
      )
    );

    const filtered = filterSwapCandidates(
      { exerciseName: 'תרגיל חזה 0 | Chest Move 0', reason: 'machine_busy' },
      bigCatalog
    );

    expect(filtered.candidates.length).toBeLessThanOrEqual(MAX_SWAP_CANDIDATES);
    expect(filtered.candidates.some((c) => c.id === 'ch-extra-0')).toBe(false);
  });
});

describe('exerciseSwapper — parseSwapResponse & suggestSmartSwaps', () => {
  afterEach(() => {
    resetAIProvider();
  });

  it('maps server swaps/loadAdjustment schema and rejects hallucinated indices', () => {
    const input: ExerciseSwapInput = {
      exerciseName: 'לחיצת חזה | Bench Press',
      reason: 'machine_busy',
    };
    const { candidates, resolvedActive } = filterSwapCandidates(input, SWAP_CATALOG);

    const raw = JSON.stringify({
      safetyNotice: null,
      swaps: [
        {
          catalogIndex: 0,
          rationale: 'שומר על דפוס לחיצה אופקי עם חופש תנועה לכתפיים.',
          loadAdjustment: '-15% עומס במעבר למשקולות יד',
        },
        // Out-of-range hallucination
        { catalogIndex: 99, rationale: 'מומצא' },
        // Negative index
        { catalogIndex: -2, rationale: 'שלילי' },
        // Duplicate index
        { catalogIndex: 0, rationale: 'כפול' },
        // Valid second option
        { catalogIndex: 1, rationale: 'מתח רציף על החזה ללא תור לספסל.' },
      ],
    });

    const result = parseSwapResponse(raw, candidates, resolvedActive, input);
    expect(result.source).toBe('ai');
    expect(result.safetyNoticeRequired).toBe(false);
    expect(result.suggestions).toHaveLength(2);
    expect(result.suggestions[0]?.exercise.id).toBe(candidates[0]?.id);
    expect(result.suggestions[0]?.loadHint).toBe('-15% עומס במעבר למשקולות יד');
    expect(result.suggestions[1]?.exercise.id).toBe(candidates[1]?.id);
  });

  it('accepts acute-pain safetyNotice with empty swaps without throwing bad_response', () => {
    const input: ExerciseSwapInput = {
      exerciseName: 'לחיצת חזה | Bench Press',
      reason: 'joint_pain',
      painJoint: 'shoulder',
    };
    const { candidates, resolvedActive } = filterSwapCandidates(input, SWAP_CATALOG);

    const raw = JSON.stringify({
      safetyNotice: 'במקרה של כאב חד בכתף מומלץ לעצור ולפנות לפיזיותרפיסט.',
      swaps: [],
    });

    const result = parseSwapResponse(raw, candidates, resolvedActive, input);
    expect(result.safetyNoticeRequired).toBe(true);
    expect(result.safetyNotice).toContain('פיזיותרפיסט');
    expect(result.suggestions).toHaveLength(0);
  });

  it('throws bad_response on invalid JSON or when all returned indices are invalid', () => {
    const input: ExerciseSwapInput = {
      exerciseName: 'לחיצת חזה | Bench Press',
      reason: 'machine_busy',
    };
    const { candidates, resolvedActive } = filterSwapCandidates(input, SWAP_CATALOG);

    expect(() => parseSwapResponse('not json', candidates, resolvedActive, input)).toThrow(AIError);
    expect(() =>
      parseSwapResponse(
        JSON.stringify({ suggestions: [{ catalogIndex: 404, rationale: 'invalid' }] }),
        candidates,
        resolvedActive,
        input
      )
    ).toThrow(AIError);
  });

  it('extracts fenced JSON with surrounding prose, skips array items, and does not mutate catalog', () => {
    const snapshot = SWAP_CATALOG.map((e) => e.id);
    const input: ExerciseSwapInput = {
      exerciseName: 'לחיצת חזה | Bench Press',
      reason: 'machine_busy',
    };
    const { candidates, resolvedActive } = filterSwapCandidates(input, SWAP_CATALOG);
    expect(SWAP_CATALOG.map((e) => e.id)).toEqual(snapshot);

    const raw =
      'המלצה:\n```json\n{"safetyNotice":null,"swaps":[["noise"],{"catalogIndex":0,"rationale":"חלופה טובה"}]}\n```\nסיום.';
    const res = parseSwapResponse(raw, candidates, resolvedActive, input);
    expect(res.suggestions).toHaveLength(1);
    expect(res.suggestions[0]?.exercise.id).toBe(candidates[0]?.id);
  });

  it('calls provider.chat with mode exercise_swap, temperature 0.15, and sets safetyNoticeRequired for joint_pain', async () => {
    const chatMock = vi.fn().mockResolvedValue(
      JSON.stringify({
        safetyNotice: null,
        swaps: [
          {
            catalogIndex: 0,
            rationale: 'מגביל את ירידת המרפק ומפחית עומס מהכתף הקדמית.',
            loadAdjustment: 'התחילו בעומס קל ובדקו נוחות',
          },
        ],
      })
    );
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: chatMock,
    };
    setAIProvider(mockProvider);
    expect(isAiSwapAvailable()).toBe(true);

    const controller = new AbortController();
    const res = await suggestSmartSwaps(
      {
        exerciseName: 'לחיצת חזה | Bench Press',
        reason: 'joint_pain',
        painJoint: 'shoulder',
      },
      SWAP_CATALOG,
      controller.signal
    );

    expect(res.source).toBe('ai');
    expect(res.safetyNoticeRequired).toBe(true);
    expect(res.suggestions).toHaveLength(1);
    expect(res.suggestions[0]?.exercise.id).not.toBe('ch-bench');
    expect(chatMock).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({
        mode: 'exercise_swap',
        temperature: 0.15,
        signal: controller.signal,
      })
    );
  });

  it('rejects with config_error when only LocalFallbackProvider is active', async () => {
    resetAIProvider();
    expect(isAiSwapAvailable()).toBe(false);
    await expect(
      suggestSmartSwaps(
        { exerciseName: 'לחיצת חזה | Bench Press', reason: 'machine_busy' },
        SWAP_CATALOG
      )
    ).rejects.toMatchObject({ code: 'config_error' });
  });

  it('rejects with cancelled immediately when signal is already aborted', async () => {
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: vi.fn().mockResolvedValue('{}'),
    };
    setAIProvider(mockProvider);
    const controller = new AbortController();
    controller.abort();

    await expect(
      suggestSmartSwaps(
        { exerciseName: 'לחיצת חזה | Bench Press', reason: 'machine_busy' },
        SWAP_CATALOG,
        controller.signal
      )
    ).rejects.toMatchObject({ code: 'cancelled' });
    expect(mockProvider.chat).not.toHaveBeenCalled();
  });
});

describe('exerciseSwapper — suggestOfflineSwaps', () => {
  it('prioritizes different equipment when machine is busy and excludes active exercise', () => {
    const result = suggestOfflineSwaps(
      {
        exerciseName: 'לחיצת חזה במכונת האמר | Hammer Strength Chest Press',
        reason: 'machine_busy',
      },
      SWAP_CATALOG
    );

    expect(result.source).toBe('offline');
    expect(result.safetyNoticeRequired).toBe(false);
    expect(result.suggestions.length).toBeGreaterThan(0);
    expect(result.suggestions.length).toBeLessThanOrEqual(3);
    expect(result.suggestions.every((s) => s.exercise.id !== 'ch-machine')).toBe(true);
    expect(result.suggestions[0]?.exercise.equipment).not.toBe('machine');
    expect(result.suggestions[0]?.rationale.length).toBeGreaterThan(0);
  });

  it('prioritizes bodyweight and band options when no_equipment is selected', () => {
    const result = suggestOfflineSwaps(
      {
        exerciseName: 'לחיצת חזה | Bench Press',
        reason: 'no_equipment',
      },
      SWAP_CATALOG
    );

    expect(result.suggestions.length).toBeGreaterThan(0);
    expect(result.suggestions[0]?.exercise.equipment).toBe('bodyweight');
  });

  it('prioritizes joint-friendlier lifts and flags safetyNoticeRequired on joint_pain', () => {
    const kneeResult = suggestOfflineSwaps(
      {
        exerciseName: 'סקוואט | Back Squat',
        reason: 'joint_pain',
        painJoint: 'lower_back',
      },
      SWAP_CATALOG
    );

    expect(kneeResult.safetyNoticeRequired).toBe(true);
    expect(kneeResult.suggestions.length).toBeGreaterThan(0);
    // Must not rank deadlift or expert sissy squat #1 for lower_back pain
    expect(kneeResult.suggestions[0]?.exercise.id).not.toBe('lg-deadlift');
    expect(kneeResult.suggestions[0]?.exercise.id).not.toBe('lg-sissy');
    expect(kneeResult.suggestions[0]?.loadHint).toBeTruthy();

    const shoulderResult = suggestOfflineSwaps(
      {
        exerciseName: 'לחיצת חזה | Bench Press',
        reason: 'joint_pain',
        painJoint: 'shoulder',
      },
      SWAP_CATALOG
    );
    expect(shoulderResult.safetyNoticeRequired).toBe(true);
    // Must never rank expert Guillotine Press #1 for shoulder discomfort
    expect(shoulderResult.suggestions[0]?.exercise.id).not.toBe('ch-guillotine');
  });
});
