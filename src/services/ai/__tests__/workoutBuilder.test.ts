import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersonalExercise } from '../../../types';
import { clearDatabase } from '../../indexedDBCore';
import { getWorkoutTemplate } from '../../templateDb';
import type { TrainingLoadResult } from '../../trainingLoadService';
import { AIError, type AIProvider, resetAIProvider, setAIProvider } from '../core';
import {
  MAX_CATALOG_CANDIDATES,
  MAX_CATALOG_CHARS,
  type WorkoutBuilderInput,
  buildOfflineSmartWorkout,
  buildSmartWorkout,
  filterWorkoutCatalog,
  isAiWorkoutBuilderAvailable,
  parseWorkoutBuilderResponse,
  saveGeneratedWorkoutAsTemplate,
} from '../workoutBuilder';

const makeExercise = (
  id: string,
  name: string,
  muscleGroup: string,
  equipment: string,
  mechanic: 'compound' | 'isolation' = 'compound',
  extra: Partial<PersonalExercise> = {}
): PersonalExercise => ({
  id,
  name,
  muscleGroup,
  targetMuscle: muscleGroup,
  equipment,
  mechanic,
  force: muscleGroup === 'Back' || muscleGroup === 'Biceps' ? 'pull' : 'push',
  level: 'beginner',
  category: 'strength',
  ...extra,
});

const SAMPLE_CATALOG: PersonalExercise[] = [
  makeExercise('ex-bench', 'לחיצת חזה | Bench Press', 'Chest', 'barbell', 'compound'),
  makeExercise(
    'ex-db-press',
    'לחיצת חזה עם משקולות | Dumbbell Press',
    'Chest',
    'dumbbell',
    'compound'
  ),
  makeExercise('ex-pushup', 'שכיבות סמיכה | Push Up', 'Chest', 'bodyweight', 'compound'),
  makeExercise('ex-cable-fly', 'פרפר בכבלים | Cable Fly', 'Chest', 'cable', 'isolation'),
  makeExercise('ex-pullup', 'מתח | Pull Up', 'Back', 'bodyweight', 'compound'),
  makeExercise('ex-row', 'חתירה ביד אחת | Single Arm Dumbbell Row', 'Back', 'dumbbell', 'compound'),
  makeExercise('ex-lat', 'משיכת פולי עליון | Lat Pulldown', 'Back', 'cable', 'compound'),
  makeExercise('ex-superman', 'סופרמן | Superman', 'Back', 'bodyweight', 'isolation'),
  makeExercise('ex-squat', 'סקוואט | Back Squat', 'Legs', 'barbell', 'compound'),
  makeExercise(
    'ex-bw-squat',
    'סקוואט משקל גוף | Bodyweight Squat',
    'Legs',
    'bodyweight',
    'compound'
  ),
  makeExercise('ex-goblet', 'סקוואט גביע | Goblet Squat', 'Legs', 'dumbbell', 'compound'),
  makeExercise('ex-glute', 'גשר ישבן | Glute Bridge', 'Legs', 'bodyweight', 'isolation'),
  makeExercise('ex-ohp', 'לחיצת כתפיים | Overhead Press', 'Shoulders', 'barbell', 'compound'),
  makeExercise(
    'ex-lat-raise',
    'הרחקה לצדדים | Lateral Raise',
    'Shoulders',
    'dumbbell',
    'isolation'
  ),
  makeExercise('ex-bicep', 'כפיפת מרפקים | Dumbbell Curl', 'Biceps', 'dumbbell', 'isolation'),
  makeExercise('ex-tricep', 'פשיטת מרפקים בגומייה | Band Tricep', 'Triceps', 'band', 'isolation'),
  makeExercise('ex-plank', 'פלאנק | Plank', 'Core', 'bodyweight', 'isolation'),
  makeExercise('ex-cardio', 'ריצה על מסילה | Treadmill Run', 'Cardio', 'machine', 'compound', {
    category: 'cardio',
    trackingType: 'cardio',
  }),
];

const makeTrainingLoad = (
  recommendation: TrainingLoadResult['recommendation']
): TrainingLoadResult => ({
  acuteLoad: 12000,
  chronicLoad: 9000,
  acuteChronicRatio: 1.33,
  averageRPE: 8.5,
  fatigueScore: recommendation === 'deload' ? 75 : 30,
  muscles: [],
  previousWeeklyVolume: 10000,
  primaryConstraint: recommendation === 'deload' ? 'load_spike' : 'balanced',
  recoveryScore: recommendation === 'deload' ? 40 : 80,
  readinessLabel: recommendation === 'deload' ? 'low' : 'high',
  readinessScore: recommendation === 'deload' ? 25 : 70,
  recommendation,
  weeklySessionCount: 4,
  weeklyVolume: 12000,
  volumeChangePercent: 20,
  hasRpeData: true,
  hasRecoveryData: true,
  hasChronicBaseline: true,
});

const BASE_INPUT: WorkoutBuilderInput = {
  goal: 'hypertrophy',
  targetMuscles: ['Chest', 'Back', 'Legs'],
  durationMinutes: 45,
  equipment: 'gym',
};

describe('workoutBuilder — filterWorkoutCatalog', () => {
  it('filters strictly by equipment and excludes cardio exercises', () => {
    const bw = filterWorkoutCatalog(SAMPLE_CATALOG, {
      targetMuscles: ['Chest', 'Back', 'Legs'],
      equipment: 'bodyweight',
    });
    expect(bw.candidates.length).toBeGreaterThan(0);
    expect(bw.candidates.every((ex) => ex.equipment === 'bodyweight')).toBe(true);
    expect(bw.candidates.some((ex) => ex.id === 'ex-cardio')).toBe(false);

    const minimal = filterWorkoutCatalog(SAMPLE_CATALOG, {
      targetMuscles: ['Chest', 'Back', 'Arms'],
      equipment: 'home_minimal',
    });
    expect(
      minimal.candidates.every(
        (ex) =>
          ex.equipment === 'dumbbell' || ex.equipment === 'bodyweight' || ex.equipment === 'band'
      )
    ).toBe(true);
    // Arms filter must match both Biceps and Triceps from catalog
    expect(minimal.candidates.some((ex) => ex.id === 'ex-bicep')).toBe(true);
    expect(minimal.candidates.some((ex) => ex.id === 'ex-tricep')).toBe(true);
  });

  it('caps candidates at <= 42 items and <= 1,800 chars with compact indexed lines', () => {
    const hugeCatalog: PersonalExercise[] = Array.from({ length: 90 }, (_, i) =>
      makeExercise(
        `ex-huge-${i}`,
        `תרגיל כוח מתקדם מספר ${i} | Advanced Strength Movement ${i}`,
        i % 3 === 0 ? 'Chest' : i % 3 === 1 ? 'Back' : 'Legs',
        'dumbbell',
        i % 2 === 0 ? 'compound' : 'isolation'
      )
    );

    const filtered = filterWorkoutCatalog(hugeCatalog, {
      targetMuscles: ['Chest', 'Back', 'Legs'],
      equipment: 'gym',
    });

    expect(filtered.candidates.length).toBeLessThanOrEqual(MAX_CATALOG_CANDIDATES);
    expect(filtered.catalogText.length).toBeLessThanOrEqual(MAX_CATALOG_CHARS);
    const lines = filtered.catalogText.split('\n');
    expect(lines).toHaveLength(filtered.candidates.length);
    expect(lines[0]).toMatch(/^0\|.+\|(Chest|Back|Legs)\|(compound|isolation)\|dumbbell$/);
  });
});

describe('workoutBuilder — parseWorkoutBuilderResponse', () => {
  it('grounds every exercise strictly to catalogIndex and rejects hallucinated indices', () => {
    const { candidates } = filterWorkoutCatalog(SAMPLE_CATALOG, BASE_INPUT);
    const raw = JSON.stringify({
      name: 'אימון כוח עליון ותחתון',
      description: 'אימון מאוזן מהספרייה',
      rationale: 'שילוב תרגילים מורכבים לכיסוי מלא.',
      exercises: [
        {
          catalogIndex: 0,
          exerciseName: 'שם מומצא שצריך להתעלם ממנו',
          targetSets: 4,
          targetReps: 10,
          restSeconds: 90,
          targetWeight: 60,
          note: 'שמרו על גב יציב',
        },
        // Out of range (hallucinated)
        { catalogIndex: 999, targetSets: 3, targetReps: 10, restSeconds: 60 },
        // Negative index
        { catalogIndex: -1, targetSets: 3, targetReps: 10, restSeconds: 60 },
        // Non-integer index
        { catalogIndex: 1.5, targetSets: 3, targetReps: 10, restSeconds: 60 },
        // Duplicate of index 0
        { catalogIndex: 0, targetSets: 3, targetReps: 12, restSeconds: 60 },
        // Valid second exercise
        { catalogIndex: 1, targetSets: 3, targetReps: 12, restSeconds: 75 },
      ],
    });

    const plan = parseWorkoutBuilderResponse(raw, candidates, BASE_INPUT);
    expect(plan.exercises).toHaveLength(2);
    expect(plan.exercises[0]?.exerciseId).toBe(candidates[0]?.id);
    expect(plan.exercises[0]?.exerciseName).toBe(candidates[0]?.name);
    expect(plan.exercises[1]?.exerciseId).toBe(candidates[1]?.id);
    expect(plan.deloadApplied).toBe(false);
    expect(plan.source).toBe('ai');
  });

  it('clamps sets (1-6), reps (1-30), rest (30-240), and applies -20% deload automatically', () => {
    const { candidates } = filterWorkoutCatalog(SAMPLE_CATALOG, BASE_INPUT);
    const raw = `\`\`\`json
    {
      "name": "אימון דלואד",
      "rationale": "שמירה על טכניקה.",
      "exercises": [
        { "catalogIndex": 0, "targetSets": 12, "targetReps": 99, "restSeconds": 500, "targetWeight": 900 },
        { "catalogIndex": 1, "targetSets": 0, "targetReps": -5, "restSeconds": 5, "targetWeight": -10 }
      ]
    }
    \`\`\``;

    const deloadPlan = parseWorkoutBuilderResponse(
      raw,
      candidates,
      BASE_INPUT,
      makeTrainingLoad('deload')
    );

    expect(deloadPlan.deloadApplied).toBe(true);
    // Clamped 12 -> 6, then -20% deload -> Math.round(6 * 0.8) = 5
    expect(deloadPlan.exercises[0]?.targetSets).toBe(5);
    expect(deloadPlan.exercises[0]?.targetReps).toBe(30);
    expect(deloadPlan.exercises[0]?.restSeconds).toBe(240);
    expect(deloadPlan.exercises[0]?.targetWeight).toBe(500);

    // Clamped 0 -> 1, -20% stays floored at 1
    expect(deloadPlan.exercises[1]?.targetSets).toBe(1);
    expect(deloadPlan.exercises[1]?.targetReps).toBe(1);
    expect(deloadPlan.exercises[1]?.restSeconds).toBe(30);
    expect(deloadPlan.exercises[1]?.targetWeight).toBeNull();
  });

  it('throws bad_response when JSON is invalid or all indices are hallucinated', () => {
    const { candidates } = filterWorkoutCatalog(SAMPLE_CATALOG, BASE_INPUT);
    expect(() => parseWorkoutBuilderResponse('not json at all', candidates, BASE_INPUT)).toThrow(
      AIError
    );

    const allBad = JSON.stringify({
      name: 'Hallucinated',
      exercises: [{ catalogIndex: 500, targetSets: 3, targetReps: 10, restSeconds: 60 }],
    });
    expect(() => parseWorkoutBuilderResponse(allBad, candidates, BASE_INPUT)).toThrow(AIError);
  });

  it('handles fenced JSON with trailing prose, boolean noise, and preserves caller catalog order', () => {
    const snapshot = SAMPLE_CATALOG.map((e) => e.id);
    const { candidates } = filterWorkoutCatalog(SAMPLE_CATALOG, BASE_INPUT);
    expect(SAMPLE_CATALOG.map((e) => e.id)).toEqual(snapshot);

    const raw =
      'תוכנית מוצעת:\n```json\n{"name":"בדיקה","exercises":[["noise"],{"catalogIndex":0,"targetSets":true,"targetReps":false,"restSeconds":"Infinity","targetWeight":true}]}\n```\nבהצלחה!';
    const plan = parseWorkoutBuilderResponse(raw, candidates, BASE_INPUT);
    expect(plan.exercises).toHaveLength(1);
    expect(plan.exercises[0]?.targetWeight).toBeNull();
    expect(plan.exercises[0]?.targetSets).toBeGreaterThanOrEqual(1);
    expect(plan.exercises[0]?.targetReps).toBeGreaterThanOrEqual(1);
  });
});

describe('workoutBuilder — buildSmartWorkout', () => {
  afterEach(() => {
    resetAIProvider();
  });

  it('rejects with config_error when only LocalFallbackProvider is active', async () => {
    resetAIProvider();
    expect(isAiWorkoutBuilderAvailable()).toBe(false);
    await expect(buildSmartWorkout(BASE_INPUT, { catalog: SAMPLE_CATALOG })).rejects.toMatchObject({
      code: 'config_error',
    });
  });

  it('passes mode workout_builder, temperature 0.2, and AbortSignal to provider.chat', async () => {
    const chatMock = vi.fn().mockResolvedValue(
      JSON.stringify({
        name: 'אימון היפרטרופיה חכם',
        description: 'מותאם לזמן ולציוד',
        rationale: 'שילוב תרגילים מורכבים.',
        exercises: [
          { catalogIndex: 0, targetSets: 4, targetReps: 10, restSeconds: 90 },
          { catalogIndex: 1, targetSets: 3, targetReps: 12, restSeconds: 60 },
        ],
      })
    );
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: chatMock,
    };
    setAIProvider(mockProvider);
    expect(isAiWorkoutBuilderAvailable()).toBe(true);

    const controller = new AbortController();
    const plan = await buildSmartWorkout(BASE_INPUT, {
      catalog: SAMPLE_CATALOG,
      signal: controller.signal,
    });

    expect(plan.exercises).toHaveLength(2);
    expect(plan.source).toBe('ai');
    expect(chatMock).toHaveBeenCalledTimes(1);
    expect(chatMock).toHaveBeenCalledWith(
      expect.any(Array),
      expect.objectContaining({
        mode: 'workout_builder',
        temperature: 0.2,
        signal: controller.signal,
      })
    );
  });

  it('aborts immediately when signal is already aborted', async () => {
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: vi.fn().mockResolvedValue('{}'),
    };
    setAIProvider(mockProvider);
    const controller = new AbortController();
    controller.abort();

    await expect(
      buildSmartWorkout(BASE_INPUT, { catalog: SAMPLE_CATALOG, signal: controller.signal })
    ).rejects.toMatchObject({ code: 'cancelled' });
    expect(mockProvider.chat).not.toHaveBeenCalled();
  });
});

describe('workoutBuilder — buildOfflineSmartWorkout & persistence', () => {
  beforeEach(async () => {
    localStorage.clear();
    await clearDatabase();
  });

  it('builds a balanced real-catalog offline workout matching equipment and duration', () => {
    const shortPlan = buildOfflineSmartWorkout(
      {
        goal: 'quick_pump',
        targetMuscles: ['Chest', 'Back', 'Legs'],
        durationMinutes: 20,
        equipment: 'bodyweight',
      },
      SAMPLE_CATALOG
    );

    expect(shortPlan.source).toBe('offline');
    expect(shortPlan.exercises.length).toBeGreaterThanOrEqual(3);
    expect(shortPlan.exercises.length).toBeLessThanOrEqual(4);
    expect(shortPlan.exercises.every((ex) => ex.exercise.equipment === 'bodyweight')).toBe(true);
    // Compounds ordered before isolations
    const firstIsoIdx = shortPlan.exercises.findIndex((ex) => ex.exercise.mechanic === 'isolation');
    const lastCompIdx = shortPlan.exercises
      .map((ex) => ex.exercise.mechanic)
      .lastIndexOf('compound');
    if (firstIsoIdx !== -1 && lastCompIdx !== -1) {
      expect(lastCompIdx).toBeLessThan(firstIsoIdx);
    }

    const longPlan = buildOfflineSmartWorkout(
      {
        goal: 'strength',
        targetMuscles: ['Chest', 'Back', 'Legs', 'Shoulders'],
        durationMinutes: 60,
        equipment: 'gym',
      },
      SAMPLE_CATALOG
    );
    expect(longPlan.exercises.length).toBeGreaterThan(shortPlan.exercises.length);
  });

  it('applies -20% deload volume in offline mode when trainingLoad recommends deload', () => {
    const normal = buildOfflineSmartWorkout(
      BASE_INPUT,
      SAMPLE_CATALOG,
      makeTrainingLoad('maintain')
    );
    const deload = buildOfflineSmartWorkout(BASE_INPUT, SAMPLE_CATALOG, makeTrainingLoad('deload'));

    expect(normal.deloadApplied).toBe(false);
    expect(deload.deloadApplied).toBe(true);
    const normalTotalSets = normal.exercises.reduce((sum, ex) => sum + ex.targetSets, 0);
    const deloadTotalSets = deload.exercises.reduce((sum, ex) => sum + ex.targetSets, 0);
    expect(deloadTotalSets).toBeLessThan(normalTotalSets);
  });

  it('persists generated workout plan via createWorkoutTemplate()', async () => {
    const plan = buildOfflineSmartWorkout(BASE_INPUT, SAMPLE_CATALOG);
    const saved = await saveGeneratedWorkoutAsTemplate(plan);

    expect(saved.id).toBeTruthy();
    expect(saved.name).toBe(plan.name);
    expect(saved.exercises).toHaveLength(plan.exercises.length);
    expect(saved.exercises[0]?.exerciseId).toBe(plan.exercises[0]?.exerciseId);
    expect(saved.exercises[0]?.sets).toHaveLength(plan.exercises[0]?.targetSets ?? 0);

    const fetched = await getWorkoutTemplate(saved.id);
    expect(fetched?.id).toBe(saved.id);
    expect(fetched?.exercises).toHaveLength(plan.exercises.length);
  });
});
