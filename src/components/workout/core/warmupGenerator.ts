// Pure evidence-based Smart Warm-Up Set Generator for Active Workouts.
// Supports 3 schemes (standard / heavy / quick), equipment-aware rounding
// (barbell 2.5 kg w/ 20 kg floor, dumbbell 2 kg, machine/cable 2.5 kg,
// bodyweight prep sets), and per-side plate hints via plateCalculatorLogic.

import {
  DEFAULT_BAR_WEIGHT_KG,
  calculateBarbellPlateLoad,
  isBarbellExercise,
} from '../../../utils/plateCalculator';
import {
  PLATES_KG,
  type PlateRow,
  formatWeightNumber,
  groupPlates,
} from '../overlays/plateCalculatorLogic';
import { isBodyweightExercise } from './exerciseModes';

export type WarmupSchemeId = 'standard' | 'heavy' | 'quick';

export type WarmupEquipmentKind = 'barbell' | 'dumbbell' | 'machine' | 'cable' | 'bodyweight';

export interface WarmupSchemeMeta {
  id: WarmupSchemeId;
  label: string;
  subtitle: string;
}

export const WARMUP_SCHEMES: readonly WarmupSchemeMeta[] = [
  {
    id: 'standard',
    label: 'סטנדרטי',
    subtitle: 'הדרגה מאוזנת לרוב התרגילים',
  },
  {
    id: 'heavy',
    label: 'כוח כבד',
    subtitle: '5 מדרגות מדויקות לעומס גבוה',
  },
  {
    id: 'quick',
    label: 'מהיר',
    subtitle: '2 סטים קצרים לפני העבודה',
  },
] as const;

export const EQUIPMENT_ROUNDING_KG: Record<WarmupEquipmentKind, number> = {
  barbell: 2.5,
  dumbbell: 2,
  machine: 2.5,
  cable: 2.5,
  bodyweight: 0,
};

export interface WarmupPlanInput {
  workingWeight: number;
  scheme: WarmupSchemeId;
  equipment?: string | null | undefined;
  exerciseName?: string | null | undefined;
  barWeight?: number | undefined;
  targetReps?: number | undefined;
}

export interface WarmupPlateHint {
  perSideKg: number;
  plateRows: PlateRow[];
  /** Hebrew per-side label, e.g. "15 ק״ג לכל צד" or "מוט ריק". */
  label: string;
  /** Compact plate stack per side, e.g. "10 + 5", or null for empty bar. */
  platesSummary: string | null;
}

export interface WarmupGeneratedSet {
  setNumber: number;
  weight: number;
  reps: number;
  percent: number;
  isEmptyBar: boolean;
  isBodyweight: boolean;
  cue: string | null;
  plateHint: WarmupPlateHint | null;
}

export interface WarmupPlanResult {
  scheme: WarmupSchemeId;
  equipmentKind: WarmupEquipmentKind;
  roundingStepKg: number;
  barWeightKg: number;
  workingWeightKg: number;
  sets: WarmupGeneratedSet[];
}

interface RawPercentStage {
  ratio: number;
  reps: number;
}

const SCHEME_STAGES: Record<WarmupSchemeId, readonly RawPercentStage[]> = {
  standard: [
    { ratio: 0.5, reps: 6 },
    { ratio: 0.7, reps: 4 },
    { ratio: 0.85, reps: 2 },
  ],
  heavy: [
    { ratio: 0.4, reps: 6 },
    { ratio: 0.6, reps: 4 },
    { ratio: 0.75, reps: 3 },
    { ratio: 0.85, reps: 2 },
    { ratio: 0.925, reps: 1 },
  ],
  quick: [
    { ratio: 0.55, reps: 6 },
    { ratio: 0.8, reps: 3 },
  ],
};

interface BodyweightStage {
  defaultReps: number;
  repRatio: number;
  cue: string;
}

const BODYWEIGHT_STAGES: Record<WarmupSchemeId, readonly BodyweightStage[]> = {
  standard: [
    { defaultReps: 8, repRatio: 0.5, cue: 'חימום מפרקים ותנועה קלה' },
    { defaultReps: 6, repRatio: 0.65, cue: 'טווח תנועה מלא בקצב מבוקר' },
    { defaultReps: 4, repRatio: 0.4, cue: 'חזרות חדות כהכנה לסט העבודה' },
  ],
  heavy: [
    { defaultReps: 10, repRatio: 0.6, cue: 'חימום מפרקים וזרימת דם' },
    { defaultReps: 8, repRatio: 0.7, cue: 'שליטה מלאה בירידה ובעלייה' },
    { defaultReps: 5, repRatio: 0.5, cue: 'הפעלת שריר בקצב איטי' },
    { defaultReps: 3, repRatio: 0.35, cue: 'חזרות מתפרצות להכנה עצבית' },
  ],
  quick: [
    { defaultReps: 8, repRatio: 0.55, cue: 'חימום מפרקים וטווח תנועה מלא' },
    { defaultReps: 4, repRatio: 0.4, cue: 'חזרות חדות לפני הסט הראשון' },
  ],
};

const EMPTY_BAR_REPS = 10;
const EMPTY_BAR_THRESHOLD_KG = 60;

const roundToTwo = (value: number): number => Math.round(value * 100) / 100;

const roundToStep = (value: number, step: number): number => {
  if (!Number.isFinite(step) || step <= 0) return roundToTwo(value);
  return roundToTwo(Math.round(value / step) * step);
};

/**
 * Resolve the equipment category used for warm-up rounding and plate hints.
 */
export function resolveWarmupEquipment(
  equipment?: string | null,
  exerciseName?: string | null,
  workingWeight = 0
): WarmupEquipmentKind {
  const eq = (equipment ?? '').trim().toLowerCase();
  const name = (exerciseName ?? '').trim().toLowerCase();

  if (isBodyweightExercise({ equipment: eq })) {
    return 'bodyweight';
  }

  if (isBarbellExercise(eq ? { equipment: eq, name } : { name })) {
    return 'barbell';
  }

  if (
    eq.includes('dumbbell') ||
    eq.includes('משקולת') ||
    eq.includes('משקולות') ||
    /\b(dumbbell|db)\b/.test(name) ||
    name.includes('דאמבל') ||
    name.includes('משקולות יד') ||
    name.includes('משקולת יד')
  ) {
    return 'dumbbell';
  }

  if (
    eq.includes('cable') ||
    eq.includes('כבל') ||
    eq.includes('פולי') ||
    /\bcable\b/.test(name) ||
    name.includes('כבל') ||
    name.includes('פולי')
  ) {
    return 'cable';
  }

  if (
    eq.includes('machine') ||
    eq.includes('smith') ||
    eq.includes('מכונה') ||
    /\bmachine\b/.test(name) ||
    name.includes('מכונה')
  ) {
    return 'machine';
  }

  if (
    !eq &&
    workingWeight <= 0 &&
    (/\b(pull-?up|chin-?up|push-?up|dip|bodyweight)\b/.test(name) ||
      name.includes('משקל גוף') ||
      name.includes('שכיבות סמיכה') ||
      name.includes('מתח') ||
      name.includes('מקבילים'))
  ) {
    return 'bodyweight';
  }

  return 'machine';
}

/**
 * Compute per-side plate breakdown hint for a barbell warm-up weight
 * using the canonical plateCalculatorLogic & plateCalculator utilities.
 */
export function buildWarmupPlateHint(
  weightKg: number,
  barWeightKg: number = DEFAULT_BAR_WEIGHT_KG
): WarmupPlateHint {
  if (!Number.isFinite(weightKg) || weightKg <= barWeightKg) {
    return {
      perSideKg: 0,
      plateRows: [],
      label: 'מוט ריק',
      platesSummary: null,
    };
  }

  const load = calculateBarbellPlateLoad(weightKg, {
    barWeight: barWeightKg,
    availablePlates: PLATES_KG,
  });

  if (!load || load.platesPerSide.length === 0) {
    return {
      perSideKg: 0,
      plateRows: [],
      label: 'מוט ריק',
      platesSummary: null,
    };
  }

  const perSideKg = roundToTwo(load.platesPerSide.reduce((sum, plate) => sum + plate, 0));
  const plateRows = groupPlates(load.platesPerSide);
  const platesSummary = plateRows
    .map((row) =>
      row.count > 1
        ? `${row.count}×${formatWeightNumber(row.weight)}`
        : formatWeightNumber(row.weight)
    )
    .join(' + ');

  return {
    perSideKg,
    plateRows,
    label: `${formatWeightNumber(perSideKg)} ק״ג לכל צד`,
    platesSummary,
  };
}

/**
 * Generate a complete, strictly increasing, equipment-aware warm-up plan.
 */
export function generateWarmupPlan(input: WarmupPlanInput): WarmupPlanResult {
  const safeWorkingWeight =
    Number.isFinite(input.workingWeight) && input.workingWeight > 0
      ? roundToTwo(input.workingWeight)
      : 0;
  const barWeightKg =
    typeof input.barWeight === 'number' && Number.isFinite(input.barWeight) && input.barWeight > 0
      ? roundToTwo(input.barWeight)
      : DEFAULT_BAR_WEIGHT_KG;

  const equipmentKind = resolveWarmupEquipment(
    input.equipment,
    input.exerciseName,
    safeWorkingWeight
  );
  const roundingStepKg = EQUIPMENT_ROUNDING_KG[equipmentKind];

  // Bodyweight prep sets (sensible unweighted activation sets)
  if (equipmentKind === 'bodyweight') {
    const stages = BODYWEIGHT_STAGES[input.scheme];
    const hasTargetReps =
      typeof input.targetReps === 'number' &&
      Number.isFinite(input.targetReps) &&
      input.targetReps > 0;

    const sets: WarmupGeneratedSet[] = stages.map((stage, idx) => {
      const reps = hasTargetReps
        ? Math.max(2, Math.min(stage.defaultReps, Math.round(input.targetReps! * stage.repRatio)))
        : stage.defaultReps;
      return {
        setNumber: idx + 1,
        weight: 0,
        reps,
        percent: 0,
        isEmptyBar: false,
        isBodyweight: true,
        cue: stage.cue,
        plateHint: null,
      };
    });

    return {
      scheme: input.scheme,
      equipmentKind,
      roundingStepKg,
      barWeightKg,
      workingWeightKg: safeWorkingWeight,
      sets,
    };
  }

  if (safeWorkingWeight <= 0) {
    return {
      scheme: input.scheme,
      equipmentKind,
      roundingStepKg,
      barWeightKg,
      workingWeightKg: 0,
      sets: [],
    };
  }

  const isBarbell = equipmentKind === 'barbell';
  if (isBarbell && safeWorkingWeight <= barWeightKg) {
    return {
      scheme: input.scheme,
      equipmentKind,
      roundingStepKg,
      barWeightKg,
      workingWeightKg: safeWorkingWeight,
      sets: [],
    };
  }

  const floorKg = isBarbell ? barWeightKg : roundingStepKg;
  const sets: WarmupGeneratedSet[] = [];
  let prevWeight = 0;

  // Standard barbell scheme includes an empty Olympic bar set when working weight >= 60 kg.
  if (isBarbell && input.scheme === 'standard' && safeWorkingWeight >= EMPTY_BAR_THRESHOLD_KG) {
    sets.push({
      setNumber: 1,
      weight: barWeightKg,
      reps: EMPTY_BAR_REPS,
      percent: Math.round((barWeightKg / safeWorkingWeight) * 100),
      isEmptyBar: true,
      isBodyweight: false,
      cue: 'מוט ריק',
      plateHint: buildWarmupPlateHint(barWeightKg, barWeightKg),
    });
    prevWeight = barWeightKg;
  }

  const stages = SCHEME_STAGES[input.scheme];
  for (const stage of stages) {
    const raw = safeWorkingWeight * stage.ratio;
    const snapped = Math.max(floorKg, roundToStep(raw, roundingStepKg));

    // Must remain strictly lighter than working weight and strictly increasing.
    if (snapped >= safeWorkingWeight || snapped <= prevWeight) {
      continue;
    }

    const isEmptyBar = isBarbell && Math.abs(snapped - barWeightKg) < 0.001;
    sets.push({
      setNumber: sets.length + 1,
      weight: snapped,
      reps: stage.reps,
      percent: Math.round((snapped / safeWorkingWeight) * 100),
      isEmptyBar,
      isBodyweight: false,
      cue: isEmptyBar ? 'מוט ריק' : null,
      plateHint: isBarbell ? buildWarmupPlateHint(snapped, barWeightKg) : null,
    });
    prevWeight = snapped;
  }

  // Fallback for light barbell loads slightly above barWeight where every
  // percentage snapped to >= workingWeight: offer an empty bar warmup set.
  if (isBarbell && sets.length === 0 && safeWorkingWeight > barWeightKg) {
    sets.push({
      setNumber: 1,
      weight: barWeightKg,
      reps: EMPTY_BAR_REPS,
      percent: Math.round((barWeightKg / safeWorkingWeight) * 100),
      isEmptyBar: true,
      isBodyweight: false,
      cue: 'מוט ריק',
      plateHint: buildWarmupPlateHint(barWeightKg, barWeightKg),
    });
  }

  return {
    scheme: input.scheme,
    equipmentKind,
    roundingStepKg,
    barWeightKg,
    workingWeightKg: safeWorkingWeight,
    sets,
  };
}
