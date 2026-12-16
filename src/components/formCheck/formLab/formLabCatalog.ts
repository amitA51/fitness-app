// Pure catalog, search, history aggregation, and state reducer for FormLabPage.
import { getBUILT_IN_EXERCISES } from '../../../data/builtInExercises';
import { searchAliasesFor } from '../../../data/exercises/searchAliases';
import type { SetBarPathSummary } from '../../../services/formCheck/barPath';
import {
  MODIFIER_LABEL_HE,
  type VariationModifier,
  classifyExercise,
  extractVariationModifiers,
} from '../../../services/formCheck/exerciseClassifier';
import { EXERCISE_GUIDES, type ExerciseGuide } from '../../../services/formCheck/exerciseGuides';
import type { FormReportCardData } from '../../../services/formCheck/formReportCard';
import {
  type ExerciseFormTrend,
  type TrendDirection,
  computeExerciseFormTrend,
} from '../../../services/formCheck/formScore';
import { type FormCheckEntry, readFormCheckHistory } from '../../../services/formCheck/history';
import { KIND_SETUP, formCheckKindFor } from '../../../services/formCheck/moves';
import {
  TEMPO_MIN_REPS,
  estimateRirFromSlowdown,
  slowdownOf,
} from '../../../services/formCheck/report';
import { type CameraView, type MoveKind, RULE } from '../../../services/formCheck/rules';
import type { PartialBodyPreference } from '../../../services/formCheck/visibilityScope';

export type OverlayTab = 'live' | 'video';
export type LabTab = 'practice' | 'history';
export type FilterCategoryId = 'all' | 'legs' | 'chest' | 'back' | 'shoulders' | 'arms' | 'core';

export interface SupportedExerciseItem {
  readonly name: string;
  readonly hebrewName: string;
  readonly englishName: string;
  readonly muscleGroup: string;
  readonly category: Exclude<FilterCategoryId, 'all'> | 'other';
  readonly kind: MoveKind;
  readonly view: CameraView;
  readonly hold: boolean;
  readonly partialBody: PartialBodyPreference;
  readonly modifiers: readonly VariationModifier[];
  readonly customCueHe?: string | null;
  readonly isCustom?: boolean;
  readonly searchText: string;
}

export interface ExerciseHistoryGroup {
  readonly key: string;
  readonly titleHe: string;
  readonly englishName: string;
  readonly catalogMatch: SupportedExerciseItem | null;
  readonly entries: readonly FormCheckEntry[];
  readonly trend: ExerciseFormTrend;
  readonly latestAt: string;
  readonly latestTimestamp: number;
}

export interface OverallLabStats {
  readonly totalSets: number;
  readonly averageScore: number | null;
  readonly cleanRepRatePct: number | null;
}

export const LAB_TABS: readonly { readonly id: LabTab; readonly label: string }[] = [
  { id: 'practice', label: 'תרגול ובדיקה' },
  { id: 'history', label: 'היסטוריית טכניקה' },
];

export const FILTER_CATEGORIES: readonly {
  readonly id: FilterCategoryId;
  readonly label: string;
}[] = [
  { id: 'all', label: 'הכל' },
  { id: 'legs', label: 'רגליים' },
  { id: 'chest', label: 'דחיפה וחזה' },
  { id: 'back', label: 'משיכה וגב' },
  { id: 'shoulders', label: 'כתפיים' },
  { id: 'arms', label: 'ידיים' },
  { id: 'core', label: 'ליבה' },
];

const CATEGORY_LABEL_HE: Record<Exclude<FilterCategoryId, 'all'> | 'other', string> = {
  legs: 'רגליים',
  chest: 'דחיפה וחזה',
  back: 'משיכה וגב',
  shoulders: 'כתפיים',
  arms: 'ידיים',
  core: 'ליבה',
  other: 'כללי',
};

export const VIEW_TAG_HE: Record<CameraView, string> = {
  side: 'צד',
  front: 'חזית',
  any: 'צד או חזית',
};

export const PARTIAL_BODY_BADGE_HE: Readonly<Record<PartialBodyPreference, string>> = {
  upper: 'פלג עליון',
  lower: 'פלג תחתון',
  full: 'גוף מלא / 3D',
};

const FALLBACK_KIND_TITLE_HE: Partial<Record<MoveKind, string>> = {
  pulldown: 'משיכת פולי עליון',
  cablerow: 'חתירה בכבל בישיבה',
  pushdown: 'פשיטת מרפקים בכבל',
  facepull: 'פייס פול',
  chestfly: 'פרפר לחזה',
  legpress: 'לחיצת רגליים',
  legext: 'פשיטת ברכיים במכונה',
  legcurl: 'כפיפת ברכיים במכונה',
  crunch: 'כפיפות בטן',
  wallsit: 'סקוואט קיר',
  hollowhold: 'החזקת סירה',
};

/** Safe Hebrew template title for any MoveKind, falling back cleanly if a guide is pending. */
export function guideTitleForKind(kind: MoveKind): string {
  const guide = EXERCISE_GUIDES[kind] as ExerciseGuide | undefined;
  return guide?.titleHe ?? FALLBACK_KIND_TITLE_HE[kind] ?? kind;
}

function categoryOfKind(kind: MoveKind): Exclude<FilterCategoryId, 'all'> | 'other' {
  switch (kind) {
    case 'squat':
    case 'jumpsquat':
    case 'rdl':
    case 'deadlift':
    case 'goodmorning':
    case 'split':
    case 'bridge':
    case 'calf':
    case 'lateral':
    case 'kb':
    case 'slrdl':
    case 'legpress':
    case 'legext':
    case 'legcurl':
    case 'wallsit':
      return 'legs';
    case 'pushup':
    case 'kneepush':
    case 'bench':
    case 'dip':
    case 'chestfly':
      return 'chest';
    case 'pullup':
    case 'row':
    case 'bentrow':
    case 'pulldown':
    case 'cablerow':
      return 'back';
    case 'press':
    case 'raise':
    case 'shrugs':
    case 'upright':
    case 'fly':
    case 'facepull':
      return 'shoulders';
    case 'curl':
    case 'overhead':
    case 'kickback':
    case 'skull':
    case 'pushdown':
      return 'arms';
    case 'plank':
    case 'sideplank':
    case 'legraise':
    case 'hangraise':
    case 'crunch':
    case 'hollowhold':
      return 'core';
    default:
      return 'other';
  }
}

export const TREND_META: Record<
  TrendDirection,
  { readonly label: string; readonly tone: 'good' | 'neutral' | 'attention' }
> = {
  improving: { label: 'במגמת שיפור', tone: 'good' },
  steady: { label: 'יציב', tone: 'neutral' },
  declining: { label: 'דורש תשומת לב', tone: 'attention' },
  insufficient: { label: 'בדיקה ראשונה', tone: 'neutral' },
};

function hebrewPart(name: string): string {
  const idx = name.indexOf('|');
  return (idx >= 0 ? name.slice(0, idx) : name).trim();
}

function englishPart(name: string): string {
  const idx = name.indexOf('|');
  return idx >= 0 ? name.slice(idx + 1).trim() : '';
}

function categoryOfMuscleGroup(muscleGroup: string): Exclude<FilterCategoryId, 'all'> | 'other' {
  switch (muscleGroup) {
    case 'Legs':
      return 'legs';
    case 'Chest':
      return 'chest';
    case 'Back':
      return 'back';
    case 'Shoulders':
      return 'shoulders';
    case 'Biceps':
    case 'Triceps':
      return 'arms';
    case 'Core':
      return 'core';
    default:
      return 'other';
  }
}

const FLAGSHIP_ENGLISH_ORDER: Readonly<Record<string, number>> = Object.fromEntries(
  [
    'back squat',
    'bench press',
    'deadlift',
    'lat pulldown',
    'pull-up',
    'overhead press',
    'seated cable row',
    'romanian deadlift',
    'push-up',
    'plank',
    'dumbbell bicep curl',
    'tricep pushdown',
    'leg press',
    'bulgarian split squat',
    'barbell row',
    'face pull',
    'cable fly',
    'lateral raise',
    'hip thrust',
    'dips',
    'leg extension',
    'lying leg curl',
    'wall sit',
    'hollow body hold',
    'crunch',
  ].map((name, idx) => [name, idx])
);

function buildSupportedCatalog(): readonly SupportedExerciseItem[] {
  const seen = new Set<string>();
  const items: SupportedExerciseItem[] = [];
  for (const ex of getBUILT_IN_EXERCISES('')) {
    const rawName = ex.name?.trim();
    if (!rawName) continue;
    const kind = formCheckKindFor(rawName);
    if (!kind) continue;
    const dedupeKey = rawName.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const muscleGroup = ex.muscleGroup ?? '';
    const hebrewName = hebrewPart(rawName);
    const englishName = englishPart(rawName);
    const category = categoryOfMuscleGroup(muscleGroup);
    const setup = KIND_SETUP[kind];
    const guide = EXERCISE_GUIDES[kind] as ExerciseGuide | undefined;
    const aliases = searchAliasesFor(rawName);
    const modifiers = extractVariationModifiers(rawName);

    const searchText = [
      rawName,
      hebrewName,
      englishName,
      ...aliases,
      ...(guide?.primaryMuscles ?? []),
      ...modifiers.map((m) => MODIFIER_LABEL_HE[m]),
      CATEGORY_LABEL_HE[category],
      VIEW_TAG_HE[setup.view],
    ]
      .join(' ')
      .toLowerCase();

    items.push({
      name: rawName,
      hebrewName,
      englishName,
      muscleGroup,
      category,
      kind,
      view: setup.view,
      hold: setup.hold,
      partialBody: setup.partialBody,
      modifiers,
      searchText,
    });
  }
  const DEFAULT_RANK = 10_000;
  return [...items].sort((a, b) => {
    const ra = FLAGSHIP_ENGLISH_ORDER[a.englishName.toLowerCase()] ?? DEFAULT_RANK;
    const rb = FLAGSHIP_ENGLISH_ORDER[b.englishName.toLowerCase()] ?? DEFAULT_RANK;
    return ra - rb;
  });
}

export const SUPPORTED_EXERCISES: readonly SupportedExerciseItem[] = buildSupportedCatalog();

export const DEFAULT_EXERCISE: SupportedExerciseItem =
  SUPPORTED_EXERCISES.find((ex) => ex.englishName.toLowerCase() === 'back squat') ??
  (SUPPORTED_EXERCISES[0] as SupportedExerciseItem);

/** Build a synthetic camera-ready item from any custom Hebrew/English exercise query. */
export function createCustomSupportedItem(rawQuery: string): SupportedExerciseItem | null {
  const trimmed = rawQuery.trim();
  if (trimmed.length < 2) return null;
  const cls = classifyExercise(trimmed);
  if (!cls) return null;
  const setup = KIND_SETUP[cls.kind];
  return {
    name: trimmed,
    hebrewName: trimmed,
    englishName: '',
    muscleGroup: '',
    category: categoryOfKind(cls.kind),
    kind: cls.kind,
    view: setup.view,
    hold: setup.hold,
    partialBody: setup.partialBody,
    modifiers: cls.modifiers,
    customCueHe: cls.customCueHe,
    isCustom: true,
    searchText: trimmed.toLowerCase(),
  };
}

export function findCatalogExercise(raw: string | null | undefined): SupportedExerciseItem | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const rawHebrew = hebrewPart(trimmed).toLowerCase();
  const rawEnglish = englishPart(trimmed).toLowerCase();

  const exactFull = SUPPORTED_EXERCISES.find((ex) => ex.name.toLowerCase() === lower);
  if (exactFull) return exactFull;

  const englishTarget = rawEnglish || lower;
  const exactEnglish = SUPPORTED_EXERCISES.find(
    (ex) => ex.englishName.toLowerCase() === englishTarget
  );
  if (exactEnglish) return exactEnglish;

  const exactHebrew = SUPPORTED_EXERCISES.find((ex) => ex.hebrewName.toLowerCase() === rawHebrew);
  if (exactHebrew) return exactHebrew;

  const kind = formCheckKindFor(trimmed);
  if (kind) {
    return SUPPORTED_EXERCISES.find((ex) => ex.kind === kind) ?? null;
  }

  return null;
}

export function resolveInitialExercise(param: string | null): SupportedExerciseItem {
  return findCatalogExercise(param) ?? DEFAULT_EXERCISE;
}

export function formatCheckDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

export function buildCoachQuestion(group: ExerciseHistoryGroup): string {
  const { titleHe, trend } = group;
  const scorePart = trend.latestScore !== null ? ` (ציון אחרון ${trend.latestScore}%)` : '';
  if (trend.topFault) {
    const fault = RULE[trend.topFault.id];
    return `בדקתי את הטכניקה שלי ב${titleHe} במעבדת הטכניקה${scorePart}. התקלה החוזרת העיקרית היא "${fault.name}". אילו תיקונים ותרגילי עזר יעזרו לשפר את הביצוע?`;
  }
  if (trend.latestScore !== null) {
    return `בדקתי את הטכניקה שלי ב${titleHe} במעבדת הטכניקה${scorePart}. איך להמשיך לשפר יציבות וטווח תנועה בתרגיל הזה?`;
  }
  return `בדקתי את הביצוע שלי ב${titleHe} במעבדת הטכניקה. אילו דגשי טכניקה חשובים כדאי לבדוק בסט הבא?`;
}

/** Latest bar-path trajectory summary stored across an exercise's history group, or null. */
export function latestGroupBarPath(group: ExerciseHistoryGroup): SetBarPathSummary | null {
  let best: { readonly ts: number; readonly bp: SetBarPathSummary } | null = null;
  for (const e of group.entries) {
    if (!e.barPath || e.barPath.firstRep.points.length < 2) continue;
    const ts = Date.parse(e.at);
    const safeTs = Number.isFinite(ts) ? ts : 0;
    if (!best || safeTs >= best.ts) {
      best = { ts: safeTs, bp: e.barPath };
    }
  }
  return best?.bp ?? null;
}

/** Build shareable 4:5 Obsidian Form Report Card payload for an exercise history card. */
export function buildHistoryReportCardData(group: ExerciseHistoryGroup): FormReportCardData {
  const { titleHe, englishName, trend, entries, latestAt } = group;
  const latestEntry = [...entries].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  const repS = latestEntry?.repS?.filter((s) => Number.isFinite(s) && s > 0) ?? [];
  const tempoAvgS =
    repS.length > 0
      ? Math.round((repS.reduce((a, b) => a + b, 0) / repS.length) * 100) / 100
      : null;
  const rir =
    repS.length >= TEMPO_MIN_REPS
      ? estimateRirFromSlowdown(Math.max(0, Math.round(slowdownOf(repS) * 100)))
      : null;

  const cleanReps =
    trend.judgedReps > 0 && trend.cleanRepRate !== null
      ? Math.round(trend.cleanRepRate * trend.judgedReps)
      : undefined;

  let takeawayHe: string;
  if (trend.topFault) {
    const rule = RULE[trend.topFault.id];
    takeawayHe = `${rule.name} — ${rule.cue}`;
  } else if (trend.latestScore !== null && trend.latestScore >= 90) {
    takeawayHe = 'טכניקה נקייה ויציבה — המשיכו כך גם במשקלי העבודה הבאים';
  } else if (trend.latestScore !== null) {
    takeawayHe = 'שמרו על קצב אחיד ושליטה מלאה לאורך כל טווח התנועה';
  } else {
    takeawayHe = 'נספר מהזווית שצולמה — צלמו מהצד או מלפנים לקבלת ציון טכניקה';
  }

  return {
    exerciseName: englishName ? `${titleHe} | ${englishName}` : titleHe,
    score: trend.latestScore,
    ...(cleanReps !== undefined && trend.judgedReps > 0
      ? { cleanReps, judgedReps: trend.judgedReps }
      : {}),
    ...(latestEntry && !latestEntry.reps && (latestEntry.seconds ?? 0) > 0
      ? { holdSeconds: latestEntry.seconds }
      : {}),
    ...(latestEntry && latestEntry.reps > 0 ? { totalReps: latestEntry.reps } : {}),
    tempoAvgS,
    rirEstimateHe: rir?.rirEstimateHe ?? null,
    rirZone: rir?.zone ?? null,
    barPath: latestGroupBarPath(group),
    takeawayHe,
    date: latestAt,
  };
}

export function arrowTabIndex(
  key: string,
  isRTL: boolean,
  currentIndex: number,
  count: number
): number | null {
  if (count <= 0) return null;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key !== 'ArrowRight' && key !== 'ArrowLeft') return null;
  const forward = isRTL ? key === 'ArrowLeft' : key === 'ArrowRight';
  return (currentIndex + (forward ? 1 : -1) + count) % count;
}

export function readHistorySafe(): { entries: FormCheckEntry[]; error: boolean } {
  try {
    return { entries: readFormCheckHistory(), error: false };
  } catch {
    return { entries: [], error: true };
  }
}

export function groupFormHistory(entries: readonly FormCheckEntry[]): ExerciseHistoryGroup[] {
  const map = new Map<
    string,
    {
      titleHe: string;
      englishName: string;
      catalogMatch: SupportedExerciseItem | null;
      entries: FormCheckEntry[];
      latestAt: string;
      latestTimestamp: number;
    }
  >();

  for (const entry of entries) {
    const catalogMatch = findCatalogExercise(entry.exercise);
    const key = catalogMatch ? catalogMatch.name : hebrewPart(entry.exercise);
    const ts = Date.parse(entry.at);
    const safeTs = Number.isFinite(ts) ? ts : 0;

    const existing = map.get(key);
    if (existing) {
      existing.entries.push(entry);
      if (safeTs >= existing.latestTimestamp) {
        existing.latestTimestamp = safeTs;
        existing.latestAt = entry.at;
      }
    } else {
      map.set(key, {
        titleHe: catalogMatch ? catalogMatch.hebrewName : hebrewPart(entry.exercise),
        englishName: catalogMatch ? catalogMatch.englishName : englishPart(entry.exercise),
        catalogMatch,
        entries: [entry],
        latestAt: entry.at,
        latestTimestamp: safeTs,
      });
    }
  }

  return [...map.entries()]
    .map(([key, item]) => ({
      key,
      titleHe: item.titleHe,
      englishName: item.englishName,
      catalogMatch: item.catalogMatch,
      entries: item.entries,
      trend: computeExerciseFormTrend(item.entries),
      latestAt: item.latestAt,
      latestTimestamp: item.latestTimestamp,
    }))
    .sort((a, b) => b.latestTimestamp - a.latestTimestamp);
}

export function computeOverallStats(
  historyGroups: readonly ExerciseHistoryGroup[],
  totalSets: number
): OverallLabStats {
  const allPoints = historyGroups.flatMap((g) => g.trend.points);
  const averageScore =
    allPoints.length > 0
      ? Math.round(allPoints.reduce((sum, p) => sum + p.score, 0) / allPoints.length)
      : null;

  let judgedReps = 0;
  let cleanReps = 0;
  for (const g of historyGroups) {
    const { judgedReps: groupJudged, cleanRepRate } = g.trend;
    if (groupJudged > 0 && cleanRepRate !== null) {
      judgedReps += groupJudged;
      cleanReps += Math.round(cleanRepRate * groupJudged);
    }
  }

  let cleanRepRatePct: number | null = null;
  if (judgedReps > 0) {
    cleanRepRatePct = Math.round((cleanReps / judgedReps) * 100);
  } else if (allPoints.length > 0) {
    cleanRepRatePct = Math.round(
      (allPoints.reduce((sum, p) => sum + p.cleanRatio, 0) / allPoints.length) * 100
    );
  }

  return { totalSets, averageScore, cleanRepRatePct };
}

export interface FormLabState {
  readonly activeTab: LabTab;
  readonly manualExercise: {
    readonly forParam: string | null;
    readonly item: SupportedExerciseItem;
  } | null;
  readonly searchQuery: string;
  readonly activeCategory: FilterCategoryId;
  readonly overlayOpen: boolean;
  readonly overlayTab: OverlayTab;
  readonly history: { readonly entries: FormCheckEntry[]; readonly error: boolean };
}

export type FormLabAction =
  | { type: 'SELECT_TAB'; tab: LabTab }
  | { type: 'SELECT_EXERCISE'; item: SupportedExerciseItem; forParam: string | null }
  | { type: 'PRACTICE_EXERCISE'; item: SupportedExerciseItem; forParam: string | null }
  | { type: 'SET_SEARCH'; query: string }
  | { type: 'SET_CATEGORY'; category: FilterCategoryId }
  | { type: 'RESET_FILTERS' }
  | { type: 'OPEN_OVERLAY'; tab: OverlayTab }
  | { type: 'CLOSE_OVERLAY' }
  | { type: 'REFRESH_HISTORY' };

export function createInitialFormLabState(): FormLabState {
  return {
    activeTab: 'practice',
    manualExercise: null,
    searchQuery: '',
    activeCategory: 'all',
    overlayOpen: false,
    overlayTab: 'live',
    history: readHistorySafe(),
  };
}

export function formLabReducer(state: FormLabState, action: FormLabAction): FormLabState {
  switch (action.type) {
    case 'SELECT_TAB':
      return {
        ...state,
        activeTab: action.tab,
        history: action.tab === 'history' ? readHistorySafe() : state.history,
      };
    case 'SELECT_EXERCISE':
      return {
        ...state,
        manualExercise: { forParam: action.forParam, item: action.item },
      };
    case 'PRACTICE_EXERCISE':
      return {
        ...state,
        activeTab: 'practice',
        manualExercise: { forParam: action.forParam, item: action.item },
      };
    case 'SET_SEARCH':
      return { ...state, searchQuery: action.query };
    case 'SET_CATEGORY':
      return { ...state, activeCategory: action.category };
    case 'RESET_FILTERS':
      return { ...state, searchQuery: '', activeCategory: 'all' };
    case 'OPEN_OVERLAY':
      return { ...state, overlayTab: action.tab, overlayOpen: true };
    case 'CLOSE_OVERLAY':
      return { ...state, overlayOpen: false, history: readHistorySafe() };
    case 'REFRESH_HISTORY':
      return { ...state, history: readHistorySafe() };
    default:
      return state;
  }
}
