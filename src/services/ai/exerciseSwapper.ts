// ============================================================================
// AI Injury-Safe & Equipment-Aware Exercise Swapper
// ============================================================================
// Recommends up to 3 real-catalog replacement exercises during an active
// workout based on why the trainee needs a swap (machine busy, joint pain,
// no equipment, lighter load).
// Guarantees:
//   - Zero hallucinated exercises: every catalogIndex maps back to a real
//     PersonalExercise from getPersonalExercises().
//   - Active exercise is strictly excluded from candidates and outputs.
//   - Conservative medical safety flag whenever joint pain is selected.
//   - Deterministic offline/guest fallback matching primaryMuscle, different
//     equipment, and joint-friendlier mechanics.
// ============================================================================

import { translateEquipment } from '../../constants/equipmentNames';
import {
  levelRank,
  muscleGroupOfPrimary,
  translatePrimaryMuscle,
} from '../../constants/exerciseClassification';
import {
  matchesMuscleFilter,
  resolveMuscleKey,
  translateMuscle,
} from '../../constants/muscleNames';
import type { ExerciseForce, ExerciseMechanic, PersonalExercise, RpeTag } from '../../types';
import { isCardioExercise } from '../../utils/cardio/session';
import { getPersonalExercises } from '../exerciseDb';
import { AIError, type ChatMessage, LocalFallbackProvider, getAIProvider } from './core';

// ----------------------------------------------------------------------------
// Public Types & Constants
// ----------------------------------------------------------------------------

export type SwapReason = 'machine_busy' | 'joint_pain' | 'no_equipment' | 'lighter_load';

export type PainJoint = 'shoulder' | 'elbow' | 'wrist' | 'lower_back' | 'knee' | 'hip';

export interface ExerciseSwapInput {
  exerciseName: string;
  exerciseId?: string;
  muscleGroup?: string;
  targetMuscle?: string;
  primaryMuscle?: string;
  equipment?: string;
  mechanic?: ExerciseMechanic;
  force?: ExerciseForce;
  reason: SwapReason;
  painJoint?: PainJoint;
  rpeTag?: RpeTag | null;
  tightAreas?: string[];
}

export interface SmartSwapSuggestion {
  /** Real catalog entry (never hallucinated). */
  exercise: PersonalExercise;
  /** Index inside the pre-filtered candidate catalog. */
  catalogIndex: number;
  /** 1-line Hebrew biomechanical rationale. */
  rationale: string;
  /** Optional Hebrew load adjustment hint (e.g. '-15% עומס במעבר ליד אחת'). */
  loadHint?: string;
}

export interface SmartSwapResult {
  suggestions: SmartSwapSuggestion[];
  source: 'ai' | 'offline';
  /** True when joint pain was reported or the server emitted a conservative safety notice. */
  safetyNoticeRequired: boolean;
  /** Optional server-generated or conservative Hebrew safety notice to surface in UI. */
  safetyNotice?: string;
  /** Raw model text passed to AiAnswerFooter for reporting. */
  rawAnswer?: string;
  /** Compact prompt summary passed to AiAnswerFooter. */
  promptSummary?: string;
}

export interface FilteredSwapCandidates {
  candidates: PersonalExercise[];
  catalogText: string;
  resolvedActive: ResolvedActiveExercise;
}

export interface ResolvedActiveExercise {
  id?: string;
  name: string;
  muscleGroup: string;
  primaryMuscle: string;
  equipment: string;
  mechanic?: ExerciseMechanic;
  force?: ExerciseForce;
}

export const MAX_SWAP_CANDIDATES = 25;
export const MAX_SWAP_SUGGESTIONS = 3;
const MAX_SWAP_CATALOG_CHARS = 1500;
const MAX_SWAP_PROMPT_CHARS = 3500;

export const SWAP_REASON_LABELS: Readonly<Record<SwapReason, string>> = {
  machine_busy: 'המכשיר תפוס',
  joint_pain: 'אי נוחות במפרק',
  no_equipment: 'אין ציוד',
  lighter_load: 'עומס קל יותר',
};

export const PAIN_JOINT_LABELS: Readonly<Record<PainJoint, string>> = {
  shoulder: 'כתף',
  elbow: 'מרפק',
  wrist: 'פרק יד',
  lower_back: 'גב תחתון',
  knee: 'ברך',
  hip: 'ירך',
};

export const JOINT_PAIN_SAFETY_NOTICE =
  'אם מופיע כאב חד, דוקר או מחמיר במפרק — עצרו את התרגיל ואל תמשיכו דרך כאב. התייעצו עם פיזיותרפיסט או רופא לפני העמסה מחדש.';

// ----------------------------------------------------------------------------
// Active Exercise Resolution & Normalization
// ----------------------------------------------------------------------------

function normalizeText(value: string | undefined): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function splitNameParts(name: string | undefined): string[] {
  if (!name) return [];
  return name
    .split('|')
    .map((p) => normalizeText(p))
    .filter(Boolean);
}

function isSameExercise(
  candidate: PersonalExercise,
  activeName: string,
  activeId?: string
): boolean {
  if (activeId && candidate.id === activeId) return true;
  const candNorm = normalizeText(candidate.name);
  const activeNorm = normalizeText(activeName);
  if (!candNorm || !activeNorm) return false;
  if (candNorm === activeNorm) return true;

  const candParts = splitNameParts(candidate.name);
  const activeParts = splitNameParts(activeName);
  return candParts.some((cp) => activeParts.includes(cp));
}

function inferMuscleGroupFromName(name: string): string {
  const lower = normalizeText(name);
  if (/(חזה|bench|chest|fly|פרפר|push.?up|שכיבות|מקבילים|dip)/.test(lower)) return 'Chest';
  if (/(גב|מתח|חתירה|דדליפט|פולי|pull.?up|chin.?up|row|lat|deadlift)/.test(lower)) return 'Back';
  if (
    /(סקוואט|רגל|מכרע|ישבן|תאומים|ברך|squat|lunge|leg|calf|glute|hamstring|rdl|hip thrust)/.test(
      lower
    )
  ) {
    return 'Legs';
  }
  if (/(כתף|כתפיים|הרחקה|shoulder|overhead|lateral raise|arnold|delt)/.test(lower)) {
    return 'Shoulders';
  }
  if (/(יד קדמית|ביצפס|כפיפת מרפק|bicep|curl)/.test(lower)) return 'Biceps';
  if (/(יד אחורית|טריצפס|פשיטת מרפק|tricep|pushdown|skullcrusher)/.test(lower)) return 'Triceps';
  if (/(בטן|פלאנק|ליבה|plank|crunch|ab|core)/.test(lower)) return 'Core';
  return '';
}

function resolveActiveExercise(
  input: ExerciseSwapInput,
  catalog: readonly PersonalExercise[]
): ResolvedActiveExercise {
  const match = catalog.find((ex) => isSameExercise(ex, input.exerciseName, input.exerciseId));

  const primaryMuscle = normalizeText(input.primaryMuscle || match?.primaryMuscle);
  const rawGroup =
    input.muscleGroup?.trim() ||
    input.targetMuscle?.trim() ||
    match?.muscleGroup?.trim() ||
    match?.targetMuscle?.trim() ||
    muscleGroupOfPrimary(primaryMuscle) ||
    inferMuscleGroupFromName(input.exerciseName);

  const resolvedId = input.exerciseId ?? match?.id;
  const resolvedMechanic = input.mechanic ?? match?.mechanic;
  const resolvedForce = input.force ?? match?.force;
  return {
    ...(resolvedId !== undefined ? { id: resolvedId } : {}),
    name: input.exerciseName.trim(),
    muscleGroup: rawGroup,
    primaryMuscle,
    equipment: normalizeText(input.equipment || match?.equipment),
    ...(resolvedMechanic !== undefined ? { mechanic: resolvedMechanic } : {}),
    ...(resolvedForce !== undefined ? { force: resolvedForce } : {}),
  };
}

// ----------------------------------------------------------------------------
// Joint-Friendly & Reason-Aware Scoring
// ----------------------------------------------------------------------------

const JOINT_AVOID_PATTERNS: Readonly<Record<PainJoint, RegExp>> = {
  shoulder:
    /(overhead|behind the neck|upright row|guillotine|dip|arnold|מאחורי העורף|אנכית|גיליוטינה|מקבילים|מעל הראש)/i,
  elbow: /(skullcrusher|french press|dip|chin-up|מקבילים|פשיטת מרפקים בשכיבה|מאחורי הראש)/i,
  wrist: /(front squat|barbell curl|push.?up|שכיבות סמיכה|סקוואט קדמי|מוט ישר)/i,
  lower_back:
    /(deadlift|back squat|front squat|barbell row|good morning|rack pull|t-bar|overhead press|דדליפט|חתירה במוט|בוקר טוב|ראק-פולס)/i,
  knee: /(sissy|lunge|hack squat|front squat|bulgarian|pistol|jump|leg extension|סיסי|מכרע|האק|בולגרי|קפיצ|פשיטת ברכיים)/i,
  hip: /(sumo|pistol|bulgarian|lunge|good morning|סומו|בולגרי|מכרע|בוקר טוב)/i,
};

const JOINT_PREFER_PATTERNS: Readonly<Record<PainJoint, RegExp>> = {
  shoulder: /(floor press|landmine|cable|machine|face pull|band|רצפה|לנדמיין|כבל|מכונה|גומייה)/i,
  elbow: /(cable|band|machine|hammer|neutral|כבל|גומייה|מכונה|פטיש)/i,
  wrist: /(machine|cable|band|ez|מכונה|כבל|גומייה)/i,
  lower_back:
    /(machine|cable|seated|chest.?supported|glute bridge|hip thrust|leg press|single arm|בישיבה|מכונה|כבל|גשר|יד אחת|תמיכת חזה)/i,
  knee: /(glute bridge|hip thrust|romanian|rdl|hamstring|leg curl|pull-through|גשר|רומני|כפיפת ברכיים|ישבן)/i,
  hip: /(machine|cable|seated|isolation|מכונה|כבל|בישיבה)/i,
};

const JOINT_FRIENDLY_EQUIPMENT: Readonly<Record<PainJoint, ReadonlySet<string>>> = {
  shoulder: new Set(['cable', 'machine', 'band', 'landmine', 'dumbbell']),
  elbow: new Set(['cable', 'band', 'machine', 'dumbbell']),
  wrist: new Set(['machine', 'cable', 'band', 'ez_bar']),
  lower_back: new Set(['machine', 'cable', 'dumbbell', 'band', 'bodyweight']),
  knee: new Set(['cable', 'band', 'machine', 'dumbbell', 'bodyweight']),
  hip: new Set(['machine', 'cable', 'band', 'dumbbell']),
};

function scoreCandidate(
  candidate: PersonalExercise,
  active: ResolvedActiveExercise,
  input: ExerciseSwapInput
): number {
  let score = 0;
  const candPrimary = normalizeText(candidate.primaryMuscle);
  const candEquip = normalizeText(candidate.equipment);
  const candName = candidate.name ?? '';

  // Muscle match hierarchy
  if (active.primaryMuscle && candPrimary === active.primaryMuscle) {
    score += 45;
  }
  if (active.muscleGroup && matchesMuscleFilter(active.muscleGroup, candidate)) {
    score += 25;
  }
  if (active.force && candidate.force === active.force) {
    score += 14;
  }
  if (active.mechanic && candidate.mechanic === active.mechanic) {
    score += 10;
  }

  // Reason-specific scoring
  switch (input.reason) {
    case 'machine_busy': {
      if (active.equipment && candEquip && candEquip !== active.equipment) {
        score += 34;
      }
      // Prefer free weights / cables / bodyweight when a machine is occupied
      if (candEquip === 'dumbbell' || candEquip === 'cable' || candEquip === 'bodyweight') {
        score += 12;
      }
      if (candEquip === 'machine' && active.equipment === 'machine') {
        score -= 18;
      }
      break;
    }
    case 'no_equipment': {
      if (candEquip === 'bodyweight') score += 50;
      else if (candEquip === 'band') score += 32;
      else if (candEquip === 'suspension' || candEquip === 'ball') score += 10;
      else score -= 45;
      break;
    }
    case 'lighter_load': {
      if (candidate.level === 'beginner') score += 26;
      else if (candidate.level === 'intermediate') score += 10;
      else if (candidate.level === 'expert') score -= 35;

      if (candidate.mechanic === 'isolation') score += 18;
      if (
        candEquip === 'dumbbell' ||
        candEquip === 'cable' ||
        candEquip === 'machine' ||
        candEquip === 'band' ||
        candEquip === 'bodyweight'
      ) {
        score += 16;
      }
      if (candEquip === 'barbell') score -= 18;
      break;
    }
    case 'joint_pain': {
      // Favor beginner/intermediate, controlled stability, and penalize expert lifts
      if (candidate.level === 'beginner') score += 24;
      else if (candidate.level === 'intermediate') score += 8;
      else if (candidate.level === 'expert') score -= 40;

      if (candidate.mechanic === 'isolation') score += 10;
      if (active.equipment && candEquip && candEquip !== active.equipment) {
        score += 10;
      }

      if (input.painJoint) {
        if (JOINT_AVOID_PATTERNS[input.painJoint].test(candName)) {
          score -= 55;
        }
        if (JOINT_PREFER_PATTERNS[input.painJoint].test(candName)) {
          score += 24;
        }
        if (candEquip && JOINT_FRIENDLY_EQUIPMENT[input.painJoint].has(candEquip)) {
          score += 16;
        }
        if (
          (input.painJoint === 'wrist' || input.painJoint === 'lower_back') &&
          candEquip === 'barbell'
        ) {
          score -= 22;
        }
      }
      break;
    }
  }

  // Gentle preference for simpler skill tier as tie-breaker
  score += Math.max(0, 3 - levelRank(candidate.level)) * 3;
  return score;
}

function formatSwapCatalogName(name: string): string {
  const parts = name
    .split('|')
    .map((p) => p.trim())
    .filter(Boolean);
  const compact = parts[0] ?? name.trim();
  return compact.replace(/[|\r\n]+/g, ' ').slice(0, 30);
}

function formatSwapLine(idx: number, ex: PersonalExercise): string {
  const name = formatSwapCatalogName(ex.name ?? 'תרגיל');
  const primary = (ex.primaryMuscle || ex.muscleGroup || ex.targetMuscle || 'other')
    .replace(/[|\r\n]+/g, ' ')
    .trim();
  const mechanic = ex.mechanic ?? 'compound';
  const equipment = (ex.equipment ?? 'bodyweight').replace(/[|\r\n]+/g, ' ').trim();
  const level = ex.level ?? 'beginner';
  return `${idx}|${name}|${primary}|${mechanic}|${equipment}|${level}`;
}

/**
 * Pre-filter the personal exercise catalog to <= 25 relevant replacement
 * candidates sharing the same primaryMuscle or muscleGroup while excluding
 * the active exercise.
 */
export function filterSwapCandidates(
  input: ExerciseSwapInput,
  catalog: readonly PersonalExercise[]
): FilteredSwapCandidates {
  const active = resolveActiveExercise(input, catalog);
  const activeIsCardio = active.muscleGroup.toLowerCase() === 'cardio';
  const activeGroupNorm = normalizeText(active.muscleGroup);

  const eligible: PersonalExercise[] = [];
  const sameMuscle: PersonalExercise[] = [];

  for (const ex of catalog) {
    if (!ex.name?.trim()) continue;
    if (isSameExercise(ex, active.name, active.id)) continue;
    if (!activeIsCardio && isCardioExercise(ex)) continue;
    const cat = normalizeText(ex.category);
    if (!activeIsCardio && (cat === 'cardio' || cat === 'stretching' || cat === 'mobility')) {
      continue;
    }
    eligible.push(ex);

    if (
      (active.primaryMuscle && normalizeText(ex.primaryMuscle) === active.primaryMuscle) ||
      (active.muscleGroup &&
        (matchesMuscleFilter(active.muscleGroup, ex) ||
          normalizeText(resolveMuscleKey(ex)) === activeGroupNorm))
    ) {
      sameMuscle.push(ex);
    }
  }

  // Only widen to full eligible pool if we could not determine or match the muscle group.
  const pool = sameMuscle.length > 0 ? sameMuscle : eligible;

  const ranked = pool
    .map((ex) => ({ ex, score: scoreCandidate(ex, active, input) }))
    .sort((a, b) => b.score - a.score || (a.ex.name ?? '').localeCompare(b.ex.name ?? ''))
    .slice(0, MAX_SWAP_CANDIDATES)
    .map((entry) => entry.ex);

  const candidates: PersonalExercise[] = [];
  const lines: string[] = [];
  let charCount = 0;

  for (const ex of ranked) {
    const line = formatSwapLine(candidates.length, ex);
    const addedLen = lines.length === 0 ? line.length : line.length + 1;
    if (charCount + addedLen > MAX_SWAP_CATALOG_CHARS) break;
    candidates.push(ex);
    lines.push(line);
    charCount += addedLen;
  }

  return {
    candidates,
    catalogText: lines.join('\n'),
    resolvedActive: active,
  };
}

// ----------------------------------------------------------------------------
// Deterministic Rationale & Load Hint Generators
// ----------------------------------------------------------------------------

function buildOfflineRationale(
  candidate: PersonalExercise,
  active: ResolvedActiveExercise,
  input: ExerciseSwapInput
): string {
  const muscleHe =
    translatePrimaryMuscle(candidate.primaryMuscle) ||
    translateMuscle(candidate.muscleGroup || candidate.targetMuscle);
  const equipHe = translateEquipment(candidate.equipment);
  const equipPhrase = equipHe ? ` עם ${equipHe}` : '';

  switch (input.reason) {
    case 'machine_busy':
      return `עובד על ${muscleHe}${equipPhrase} — חלופה זמינה בלי לחכות למכשיר.`;
    case 'no_equipment':
      return `שומר על עבודת ${muscleHe}${equipPhrase}, בלי צורך בציוד חדר כושר.`;
    case 'lighter_load':
      return `גרסה מבוקרת יותר ל${muscleHe}${equipPhrase} המאפשרת עומס קל וטכניקה נקייה.`;
    case 'joint_pain': {
      const jointHe = input.painJoint ? PAIN_JOINT_LABELS[input.painJoint] : 'המפרק';
      if (candidate.mechanic === 'isolation') {
        return `מבודד את ${muscleHe}${equipPhrase} תוך הפחתת עומס מיותר על ${jointHe}.`;
      }
      if (active.equipment && normalizeText(candidate.equipment) !== active.equipment) {
        return `מעבר${equipPhrase} מאפשר זווית טבעית וידידותית יותר ל${jointHe} תוך שמירה על ${muscleHe}.`;
      }
      return `תנועה מבוקרת ל${muscleHe} עם פחות לחץ על ${jointHe}.`;
    }
  }
}

function buildOfflineLoadHint(
  candidate: PersonalExercise,
  active: ResolvedActiveExercise,
  input: ExerciseSwapInput
): string | undefined {
  const candEquip = normalizeText(candidate.equipment);
  const candName = normalizeText(candidate.name);

  if (input.reason === 'joint_pain') {
    return 'התחילו בעומס קל ובדקו טווח תנועה ללא כאב';
  }
  if (input.reason === 'lighter_load') {
    return '-20% עומס עם דגש על שליטה מלאה';
  }
  if (/(single|unilateral|יד אחת|רגל אחת)/.test(candName)) {
    return '-15% עומס במעבר לעבודה על צד אחד';
  }
  if (active.equipment === 'barbell' && candEquip === 'dumbbell') {
    return '-15% עד -20% עומס במעבר למשקולות יד';
  }
  if (active.equipment === 'machine' && (candEquip === 'dumbbell' || candEquip === 'barbell')) {
    return '-15% עומס במעבר למשקל חופשי';
  }
  if (candEquip === 'bodyweight') {
    return 'עבודה במשקל גוף בקצב מבוקר';
  }
  return undefined;
}

// ----------------------------------------------------------------------------
// Deterministic Offline Fallback
// ----------------------------------------------------------------------------

/**
 * Pure deterministic exercise swap fallback when offline or in guest mode.
 * Prioritizes matching primaryMuscle, different equipment, and joint-friendlier
 * mechanics/levels while strictly excluding the active exercise.
 */
export function suggestOfflineSwaps(
  input: ExerciseSwapInput,
  catalog: readonly PersonalExercise[]
): SmartSwapResult {
  const { candidates, resolvedActive } = filterSwapCandidates(input, catalog);
  const selected: Array<{ exercise: PersonalExercise; catalogIndex: number }> = [];
  const selectedIds = new Set<string>();
  const usedEquipment = new Set<string>();

  // Pass 1: pick top candidates with equipment variety when possible.
  for (let i = 0; i < candidates.length && selected.length < MAX_SWAP_SUGGESTIONS; i++) {
    const ex = candidates[i];
    if (!ex) continue;
    const eq = normalizeText(ex.equipment);
    if (selected.length === 0 || !eq || !usedEquipment.has(eq)) {
      selected.push({ exercise: ex, catalogIndex: i });
      selectedIds.add(ex.id);
      if (eq) usedEquipment.add(eq);
    }
  }

  // Pass 2: fill remaining slots up to 3 if equipment variety skipped high scorers.
  for (let i = 0; i < candidates.length && selected.length < MAX_SWAP_SUGGESTIONS; i++) {
    const ex = candidates[i];
    if (!ex || selectedIds.has(ex.id)) continue;
    selected.push({ exercise: ex, catalogIndex: i });
    selectedIds.add(ex.id);
  }

  const suggestions: SmartSwapSuggestion[] = selected.map(({ exercise, catalogIndex }) => {
    const loadHint = buildOfflineLoadHint(exercise, resolvedActive, input);
    return {
      exercise,
      catalogIndex,
      rationale: buildOfflineRationale(exercise, resolvedActive, input),
      ...(loadHint ? { loadHint } : {}),
    };
  });

  return {
    suggestions,
    source: 'offline',
    safetyNoticeRequired: input.reason === 'joint_pain',
    ...(input.reason === 'joint_pain' ? { safetyNotice: JOINT_PAIN_SAFETY_NOTICE } : {}),
  };
}

// ----------------------------------------------------------------------------
// AI Swap Parsing & Execution
// ----------------------------------------------------------------------------
// The immutable exercise_swap system prompt & json_object mode live server-side
// in supabase/functions/ai-chat/index.ts (MODE_CONFIGS.exercise_swap), returning:
//   { safetyNotice: string | null, swaps: [{ catalogIndex, rationale, loadAdjustment }] }
// parseSwapResponse accepts both `swaps`/`loadAdjustment` (server schema) and
// `suggestions`/`loadHint` for full backward compatibility.

function callWithAbortGuard(promise: Promise<string>, signal?: AbortSignal): Promise<string> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new AIError('cancelled', 'Exercise swap cancelled'));
  }

  return new Promise<string>((resolve, reject) => {
    const onAbort = () => reject(new AIError('cancelled', 'Exercise swap cancelled'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const cleaned = fenced?.[1]
    ? fenced[1].trim()
    : trimmed
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim();

  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  const slice = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;

  try {
    return JSON.parse(slice);
  } catch {
    throw new AIError('bad_response', 'AI exercise swap response was not valid JSON');
  }
}

function cleanOneLine(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Strictly parse & validate a raw LLM swap JSON response against the real
 * candidate catalog. Rejects hallucinated, out-of-range, duplicate, or
 * active-exercise indices.
 */
export function parseSwapResponse(
  raw: string,
  candidates: readonly PersonalExercise[],
  resolvedActive: ResolvedActiveExercise,
  input: ExerciseSwapInput
): SmartSwapResult {
  const parsed = extractJsonObject(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AIError('bad_response', 'AI exercise swap response must be a JSON object');
  }

  const record = parsed as Record<string, unknown>;
  const rawList = Array.isArray(record.swaps)
    ? record.swaps
    : Array.isArray(record.suggestions)
      ? record.suggestions
      : [];
  const serverSafetyNotice = cleanOneLine(record.safetyNotice, 260) || undefined;

  const seenIds = new Set<string>();
  const suggestions: SmartSwapSuggestion[] = [];

  for (const entry of rawList) {
    if (suggestions.length >= MAX_SWAP_SUGGESTIONS) break;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const item = entry as Record<string, unknown>;

    const rawIndex = item.catalogIndex;
    const catalogIndex =
      typeof rawIndex === 'number'
        ? rawIndex
        : typeof rawIndex === 'string' && rawIndex.trim() !== ''
          ? Number(rawIndex)
          : Number.NaN;

    if (!Number.isInteger(catalogIndex) || catalogIndex < 0 || catalogIndex >= candidates.length) {
      continue;
    }

    const realExercise = candidates[catalogIndex];
    if (!realExercise) continue;
    if (seenIds.has(realExercise.id)) continue;
    if (isSameExercise(realExercise, resolvedActive.name, resolvedActive.id)) continue;

    seenIds.add(realExercise.id);
    const rationale =
      cleanOneLine(item.rationale, 140) ||
      buildOfflineRationale(realExercise, resolvedActive, input);
    const loadHint =
      cleanOneLine(item.loadAdjustment, 70) || cleanOneLine(item.loadHint, 70) || undefined;

    suggestions.push({
      exercise: realExercise,
      catalogIndex,
      rationale,
      ...(loadHint ? { loadHint } : {}),
    });
  }

  // Acute pain safety path: the server may intentionally return an empty swaps
  // array alongside a non-empty safetyNotice advising the lifter to stop.
  if (suggestions.length === 0 && !serverSafetyNotice) {
    throw new AIError('bad_response', 'No valid catalog exercises returned by AI exercise swapper');
  }

  const safetyNoticeRequired = input.reason === 'joint_pain' || Boolean(serverSafetyNotice);
  const safetyNotice =
    serverSafetyNotice ?? (input.reason === 'joint_pain' ? JOINT_PAIN_SAFETY_NOTICE : undefined);

  return {
    suggestions,
    source: 'ai',
    safetyNoticeRequired,
    ...(safetyNotice ? { safetyNotice } : {}),
    rawAnswer: raw,
  };
}

function buildSwapPrompt(
  input: ExerciseSwapInput,
  active: ResolvedActiveExercise,
  catalogText: string
): { userContent: string; promptSummary: string } {
  const reasonHe = SWAP_REASON_LABELS[input.reason];
  const jointHe = input.painJoint ? PAIN_JOINT_LABELS[input.painJoint] : '';
  const muscleHe =
    translatePrimaryMuscle(active.primaryMuscle) || translateMuscle(active.muscleGroup);
  const equipHe = translateEquipment(active.equipment);

  const lines: string[] = [
    `תרגיל נוכחי להחלפה: ${formatSwapCatalogName(active.name)}`,
    `שריר עיקרי: ${muscleHe || 'לא צוין'}`,
    ...(equipHe ? [`ציוד נוכחי: ${equipHe}`] : []),
    ...(active.mechanic ? [`סוג תנועה: ${active.mechanic}`] : []),
    `סיבת החלפה: ${reasonHe}${jointHe ? ` (${jointHe})` : ''}`,
  ];

  if (input.rpeTag === 'pain') {
    lines.push('דיווח מהסט האחרון: כאב / אי נוחות.');
  }
  if (input.tightAreas && input.tightAreas.length > 0) {
    lines.push(`אזורים תפוסים: ${input.tightAreas.slice(0, 4).join(', ')}`);
  }

  lines.push('מועמדים מהקטלוג (idx|name|primaryMuscle|mechanic|equipment|level):');
  const header = lines.join('\n');
  const remaining = Math.max(200, MAX_SWAP_PROMPT_CHARS - header.length - 1);
  const userContent = `${header}\n${catalogText.slice(0, remaining)}`;
  const promptSummary = `החלפה ל${formatSwapCatalogName(active.name)} — ${reasonHe}${jointHe ? ` (${jointHe})` : ''}`;

  return { userContent, promptSummary };
}

/** True when a real remote AI provider (not the local rule-based fallback) is active. */
export function isAiSwapAvailable(): boolean {
  const provider = getAIProvider();
  return !(provider instanceof LocalFallbackProvider) && provider.isAvailable();
}

/**
 * Ask the remote AI provider for up to 3 grounded replacement exercises from
 * the real catalog using mode 'exercise_swap' and temperature 0.15.
 */
export async function suggestSmartSwaps(
  input: ExerciseSwapInput,
  catalog?: readonly PersonalExercise[],
  signal?: AbortSignal
): Promise<SmartSwapResult> {
  if (signal?.aborted) {
    throw new AIError('cancelled', 'Exercise swap cancelled');
  }

  const provider = getAIProvider();
  if (provider instanceof LocalFallbackProvider || !provider.isAvailable()) {
    throw new AIError('config_error', 'Remote AI provider is not configured');
  }

  const resolvedCatalog = catalog ?? (await getPersonalExercises());
  if (signal?.aborted) {
    throw new AIError('cancelled', 'Exercise swap cancelled');
  }
  const { candidates, catalogText, resolvedActive } = filterSwapCandidates(input, resolvedCatalog);

  if (candidates.length === 0) {
    throw new AIError('bad_response', 'No candidate replacement exercises in catalog');
  }

  const { userContent, promptSummary } = buildSwapPrompt(input, resolvedActive, catalogText);
  const messages: ChatMessage[] = [{ role: 'user', content: userContent }];

  const rawAnswer = await callWithAbortGuard(
    provider.chat(messages, {
      mode: 'exercise_swap',
      temperature: 0.15,
      signal,
    }),
    signal
  );

  const parsed = parseSwapResponse(rawAnswer, candidates, resolvedActive, input);
  return {
    ...parsed,
    promptSummary,
  };
}
