import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WorkoutSession, WorkoutSet, WorkoutTemplate } from '../../../types';
import type { PlateauAlert } from '../../intelligence/plateauDetector';
import * as templateDb from '../../templateDb';
import type { TrainingLoadResult } from '../../trainingLoadService';
import * as core from '../core';
import {
  buildDeloadTemplateInput,
  buildPlateauBrief,
  createDeloadTemplateFromRecent,
  findStalledExerciseForAlert,
  streamPlateauAdvice,
} from '../plateauAnalyzer';

const makeTrainingLoad = (overrides: Partial<TrainingLoadResult> = {}): TrainingLoadResult => ({
  acuteLoad: 1500,
  chronicLoad: 950,
  acuteChronicRatio: 1.58,
  averageRPE: 9.1,
  fatigueScore: 78,
  muscles: [
    {
      muscle: 'Chest',
      daysSinceLastTrained: 1,
      recoveryScore: 35,
      status: 'fatigued',
      weeklyVolume: 6000,
      previousWeeklyVolume: 4800,
      volumeChangePercent: 25,
      isTight: true,
    },
  ],
  previousWeeklyVolume: 9000,
  primaryConstraint: 'load_spike',
  recoveryScore: 48,
  readinessLabel: 'low',
  readinessScore: 41,
  recommendation: 'deload',
  weeklySessionCount: 4,
  weeklyVolume: 12000,
  volumeChangePercent: 33,
  hasRpeData: true,
  hasRecoveryData: true,
  hasChronicBaseline: true,
  ...overrides,
});

const makeSet = (overrides: Partial<WorkoutSet> = {}): WorkoutSet => ({
  id: 's-default',
  setNumber: 1,
  weight: 100,
  reps: 6,
  rpe: null,
  isWarmup: false,
  isCompleted: true,
  notes: '',
  completedAt: null,
  ...overrides,
});

const makeBenchSession = (id: string, date: string, weight: number, rpe = 8.5): WorkoutSession => ({
  id,
  date,
  startTime: `${date}T10:00:00.000Z`,
  endTime: `${date}T11:00:00.000Z`,
  duration: 3600,
  status: 'completed',
  templateId: null,
  notes: '',
  rating: null,
  totalVolume: weight * 24,
  caloriesBurned: null,
  createdAt: `${date}T10:00:00.000Z`,
  updatedAt: `${date}T11:00:00.000Z`,
  exercises: [
    {
      id: `${id}-bench`,
      exerciseId: 'bench-press',
      exerciseName: 'לחיצת חזה במוט',
      muscleGroup: 'Chest',
      targetMuscle: 'Chest',
      notes: '',
      isCompleted: true,
      order: 0,
      restSeconds: 120,
      sets: [
        makeSet({ id: `${id}-w`, setNumber: 1, weight: 40, reps: 10, isWarmup: true }),
        makeSet({ id: `${id}-1`, setNumber: 2, weight, reps: 6, rpe }),
        makeSet({ id: `${id}-2`, setNumber: 3, weight, reps: 6, rpe }),
        makeSet({ id: `${id}-3`, setNumber: 4, weight, reps: 6, rpe: 9, rpeTag: 'pain' }),
        makeSet({ id: `${id}-4`, setNumber: 5, weight, reps: 6, rpe: 9 }),
      ],
    },
    {
      id: `${id}-lat`,
      exerciseId: 'lat-raise',
      exerciseName: 'הרחקת כתפיים',
      muscleGroup: 'Shoulders',
      targetMuscle: 'Shoulders',
      notes: '',
      restSeconds: 60,
      isCompleted: true,
      order: 1,
      sets: [makeSet({ id: `${id}-l1`, setNumber: 1, weight: 4, reps: 15 })],
    },
  ],
});

describe('plateauAnalyzer', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds plateau and deload briefs including fatigued muscles and exercise history', () => {
    const sessions = [
      makeBenchSession('s1', '2026-11-01', 100, 8),
      makeBenchSession('s2', '2026-11-10', 100, 8.5),
      makeBenchSession('s3', '2026-11-20', 100, 9),
      makeBenchSession('s4', '2026-12-01', 97.5, 9.5),
    ];
    const load = makeTrainingLoad();

    const plateauAlert: PlateauAlert = {
      kind: 'plateau',
      severity: 'high',
      title: 'עצירה בלחיצת חזה',
      summary: 'אין התקדמות ב-4 אימונים',
      exerciseName: 'לחיצת חזה במוט',
      reasons: ['1RM יציב/בירידה', 'עלייה ב-RPE'],
    };

    const brief = buildPlateauBrief(plateauAlert, sessions, load);
    expect(brief).toContain('התראת פלאטו בכוח');
    expect(brief).toContain('שרירים עייפים/תפוסים');
    expect(brief).toContain('היסטוריה אחרונה של התרגיל');
    expect(brief).toContain('דווח כאב');

    const deloadAlert: PlateauAlert = {
      kind: 'deload',
      severity: 'high',
      title: 'המלצה לדלואד',
      summary: 'עומס חד גבוה',
      reasons: ['ACWR > 1.45'],
    };
    const deloadBrief = buildPlateauBrief(deloadAlert, sessions, load);
    expect(deloadBrief).toContain('התראת עומס ודלואד');
    expect(findStalledExerciseForAlert(deloadAlert, sessions, load)).toBeNull();
  });

  it('streams plateau advice through streamAiChat in debrief mode', async () => {
    const spy = vi.spyOn(core, 'streamAiChat').mockImplementation(async (_msgs, onDelta) => {
      onDelta('ניתוח');
      return '  ניתוח גורם סביר\nתוכנית פעולה  ';
    });

    const alert: PlateauAlert = {
      kind: 'deload',
      severity: 'high',
      title: 'דלואד',
      summary: 'עומס גבוה',
      reasons: ['עייפות גבוהה'],
    };

    const chunks: string[] = [];
    const res = await streamPlateauAdvice(alert, [], makeTrainingLoad(), (c) => chunks.push(c));
    expect(chunks).toEqual(['ניתוח']);
    expect(res.text).toBe('ניתוח גורם סביר\nתוכנית פעולה');
    expect(res.prompt).toContain('התראת עומס ודלואד');
    expect(spy).toHaveBeenCalledWith(expect.any(Array), expect.any(Function), {
      mode: 'debrief',
      signal: undefined,
    });
  });

  it('builds a -30% sets / -15% weight deload template input and persists it', async () => {
    expect(buildDeloadTemplateInput([])).toBeNull();
    expect(
      buildDeloadTemplateInput(
        [makeBenchSession('active-1', '2026-12-05', 100, 8)].map((s) => ({
          ...s,
          status: 'active' as const,
        }))
      )
    ).toBeNull();

    const sessions = [
      makeBenchSession('older', '2026-11-28', 90),
      makeBenchSession('latest', '2026-12-05', 100),
    ];

    const input = buildDeloadTemplateInput(sessions, new Date('2026-12-06T10:00:00Z'));
    expect(input).not.toBeNull();
    expect(input?.name).toContain('אימון דלואד');
    expect(input?.exercises).toHaveLength(2);
    // 4 working sets * 0.7 = 2.8 -> 3 sets; 100 * 0.85 = 85 kg snapped to 2.5kg
    expect(input?.exercises[0]?.targetSets).toBe(3);
    expect(input?.exercises[0]?.targetWeight).toBe(85);
    // Light dumbbell (<5kg): 4 * 0.85 = 3.4 -> snapped to 0.5kg = 3.5kg
    expect(input?.exercises[1]?.targetWeight).toBe(3.5);

    await expect(createDeloadTemplateFromRecent([])).rejects.toThrow('אין אימון כוח אחרון');

    const saved = { id: 'tpl-1', createdAt: '2026-12-06', ...input! } as WorkoutTemplate;
    const createSpy = vi.spyOn(templateDb, 'createWorkoutTemplate').mockResolvedValue(saved);
    const out = await createDeloadTemplateFromRecent(sessions);
    expect(out.id).toBe('tpl-1');
    expect(createSpy).toHaveBeenCalledTimes(1);
  });
});
