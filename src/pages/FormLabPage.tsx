// ============================================================================
// FormLabPage (/form-lab) — Standalone AI Form Coach Hub ("מעבדת טכניקה")
// ============================================================================
// Practice live camera or gallery-video form checks across all camera-supported
// exercises, study 60 fps kinematic guides, and review device-local form
// accuracy trends & recurring faults. Fresh Steel / Obsidian / HC tokens only.

import {
  Activity,
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Film,
  History,
  Minus,
  RotateCcw,
  Search,
  SearchX,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  type KeyboardEvent,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ExerciseFormGuide } from '../components/formCheck/ExerciseFormGuide';
import { getBUILT_IN_EXERCISES } from '../data/builtInExercises';
import { searchAliasesFor } from '../data/exercises/searchAliases';
import { useIsRTL } from '../hooks/useIsRTL';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { EXERCISE_GUIDES } from '../services/formCheck/exerciseGuides';
import {
  type ExerciseFormTrend,
  type FormTrendPoint,
  type TrendDirection,
  computeExerciseFormTrend,
} from '../services/formCheck/formScore';
import { type FormCheckEntry, readFormCheckHistory } from '../services/formCheck/history';
import {
  KIND_SETUP,
  SUPPORTED_EXERCISE_COUNT,
  formCheckKindFor,
} from '../services/formCheck/moves';
import { type CameraView, type MoveKind, RULE } from '../services/formCheck/rules';
import { triggerHapticEffect } from '../utils/haptics';

type OverlayTab = 'live' | 'video';

const LazyFormCheckOverlay = lazy(() => import('../components/formCheck/FormCheckOverlay'));

type LabTab = 'practice' | 'history';

type FilterCategoryId = 'all' | 'legs' | 'chest' | 'back' | 'shoulders' | 'arms' | 'core';

interface SupportedExerciseItem {
  readonly name: string;
  readonly hebrewName: string;
  readonly englishName: string;
  readonly muscleGroup: string;
  readonly category: Exclude<FilterCategoryId, 'all'> | 'other';
  readonly kind: MoveKind;
  readonly view: CameraView;
  readonly hold: boolean;
  readonly searchText: string;
}

interface ExerciseHistoryGroup {
  readonly key: string;
  readonly titleHe: string;
  readonly englishName: string;
  readonly catalogMatch: SupportedExerciseItem | null;
  readonly entries: readonly FormCheckEntry[];
  readonly trend: ExerciseFormTrend;
  readonly latestAt: string;
  readonly latestTimestamp: number;
}

const LAB_TABS: readonly { readonly id: LabTab; readonly label: string }[] = [
  { id: 'practice', label: 'תרגול ובדיקה' },
  { id: 'history', label: 'היסטוריית טכניקה' },
];

const FILTER_CATEGORIES: readonly { readonly id: FilterCategoryId; readonly label: string }[] = [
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

const VIEW_TAG_HE: Record<CameraView, string> = {
  side: 'צד',
  front: 'חזית',
  any: 'צד או חזית',
};

const TREND_META: Record<
  TrendDirection,
  { readonly label: string; readonly tone: 'good' | 'neutral' | 'attention' }
> = {
  improving: { label: 'במגמת שיפור', tone: 'good' },
  steady: { label: 'יציב', tone: 'neutral' },
  declining: { label: 'דורש תשומת לב', tone: 'attention' },
  insufficient: { label: 'בדיקה ראשונה', tone: 'neutral' },
};

const noop = () => {};

function hebrewOf(name: string): string {
  const idx = name.indexOf('|');
  return (idx >= 0 ? name.slice(0, idx) : name).trim();
}

function englishOf(name: string): string {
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
    const hebrewName = hebrewOf(rawName);
    const englishName = englishOf(rawName);
    const category = categoryOfMuscleGroup(muscleGroup);
    const setup = KIND_SETUP[kind];
    const guide = EXERCISE_GUIDES[kind];
    const aliases = searchAliasesFor(rawName);

    const searchText = [
      rawName,
      hebrewName,
      englishName,
      ...aliases,
      ...guide.primaryMuscles,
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
      searchText,
    });
  }
  return items;
}

const SUPPORTED_EXERCISES: readonly SupportedExerciseItem[] = buildSupportedCatalog();

const DEFAULT_EXERCISE: SupportedExerciseItem =
  SUPPORTED_EXERCISES.find((ex) => ex.englishName.toLowerCase() === 'back squat') ??
  SUPPORTED_EXERCISES[0]!;

function findCatalogExercise(raw: string | null | undefined): SupportedExerciseItem | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  const rawHebrew = hebrewOf(trimmed).toLowerCase();
  const rawEnglish = englishOf(trimmed).toLowerCase();

  // 1. Exact full catalog name match
  const exactFull = SUPPORTED_EXERCISES.find((ex) => ex.name.toLowerCase() === lower);
  if (exactFull) return exactFull;

  // 2. Exact English half match (covers "Back Squat" or "סקוואט חופשי | Back Squat")
  const englishTarget = rawEnglish || lower;
  const exactEnglish = SUPPORTED_EXERCISES.find(
    (ex) => ex.englishName.toLowerCase() === englishTarget
  );
  if (exactEnglish) return exactEnglish;

  // 3. Exact Hebrew half match
  const exactHebrew = SUPPORTED_EXERCISES.find((ex) => ex.hebrewName.toLowerCase() === rawHebrew);
  if (exactHebrew) return exactHebrew;

  // 4. Fallback via MoveKind resolution (e.g., custom Hebrew alias)
  const kind = formCheckKindFor(trimmed);
  if (kind) {
    return SUPPORTED_EXERCISES.find((ex) => ex.kind === kind) ?? null;
  }

  return null;
}

function resolveInitialExercise(param: string | null): SupportedExerciseItem {
  return findCatalogExercise(param) ?? DEFAULT_EXERCISE;
}

function formatCheckDate(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

function buildCoachQuestion(group: ExerciseHistoryGroup): string {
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

function arrowTabIndex(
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

function readHistorySafe(): { entries: FormCheckEntry[]; error: boolean } {
  try {
    return { entries: readFormCheckHistory(), error: false };
  } catch {
    return { entries: [], error: true };
  }
}

/** Compact chronological score sparkline for History trend cards (LTR time axis). */
function TrendSparkline({
  points,
  isAttention,
}: {
  points: readonly FormTrendPoint[];
  isAttention: boolean;
}) {
  const gradId = useId().replace(/:/g, '');
  if (points.length < 2) return null;

  const w = 160;
  const h = 36;
  const padX = 5;
  const padY = 5;
  const spanX = w - padX * 2;
  const spanY = h - padY * 2;
  const recent = points.slice(-10);
  const coords = recent.map((p, idx) => {
    const x = padX + (recent.length > 1 ? (idx / (recent.length - 1)) * spanX : spanX / 2);
    const y = padY + (1 - Math.min(100, Math.max(0, p.score)) / 100) * spanY;
    return { x, y };
  });
  const lineD = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const first = coords[0]!;
  const last = coords[coords.length - 1]!;
  const areaD = `${lineD} L ${last.x.toFixed(1)} ${h} L ${first.x.toFixed(1)} ${h} Z`;
  const strokeColor = isAttention ? 'var(--fs-warn)' : 'var(--fs-accent)';

  return (
    <div dir="ltr" aria-hidden="true" style={{ width: '100%', height: h }}>
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio="none"
        width="100%"
        height={h}
        style={{ display: 'block', overflow: 'visible' }}
      >
        <defs>
          <linearGradient id={`spark-${gradId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={strokeColor} stopOpacity="0.24" />
            <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaD} fill={`url(#spark-${gradId})`} />
        <path
          d={lineD}
          fill="none"
          stroke={strokeColor}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
        <circle cx={last.x} cy={last.y} r={3.2} fill={strokeColor} />
      </svg>
    </div>
  );
}

export function FormLabPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isRTL = useIsRTL();
  const reducedMotion = useReducedMotion();
  const searchInputId = useId();
  const stageRef = useRef<HTMLElement | null>(null);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const exerciseParam = searchParams.get('exercise');
  const [activeTab, setActiveTab] = useState<LabTab>('practice');
  const [selectedExercise, setSelectedExercise] = useState<SupportedExerciseItem>(() =>
    resolveInitialExercise(exerciseParam)
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<FilterCategoryId>('all');

  const [overlayOpen, setOverlayOpen] = useState(false);
  const [overlayTab, setOverlayTab] = useState<OverlayTab>('live');

  const [historyState, setHistoryState] = useState<{
    entries: FormCheckEntry[];
    error: boolean;
  }>(() => readHistorySafe());

  const refreshHistory = useCallback(() => {
    setHistoryState(readHistorySafe());
  }, []);

  // Sync deep-link ?exercise= updates whenever the query parameter changes.
  const prevParamRef = useRef<string | null>(exerciseParam);
  useEffect(() => {
    if (prevParamRef.current === exerciseParam) return;
    prevParamRef.current = exerciseParam;
    if (exerciseParam) {
      setSelectedExercise(resolveInitialExercise(exerciseParam));
      setActiveTab('practice');
    }
  }, [exerciseParam]);

  const scrollStageIntoView = useCallback(() => {
    const el = stageRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }, [reducedMotion]);

  // Group device-local history entries by exercise and compute deterministic trends.
  const historyGroups = useMemo<readonly ExerciseHistoryGroup[]>(() => {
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

    for (const entry of historyState.entries) {
      const catalogMatch = findCatalogExercise(entry.exercise);
      const key = catalogMatch ? catalogMatch.name : hebrewOf(entry.exercise);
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
          titleHe: catalogMatch ? catalogMatch.hebrewName : hebrewOf(entry.exercise),
          englishName: catalogMatch ? catalogMatch.englishName : englishOf(entry.exercise),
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
  }, [historyState.entries]);

  // Fast lookup for latest form score badge on exercise browser cards & hero stage.
  const latestScoreByCatalogName = useMemo(() => {
    const scores = new Map<string, number>();
    for (const group of historyGroups) {
      if (group.trend.latestScore !== null) {
        scores.set(group.key, group.trend.latestScore);
      }
    }
    return scores;
  }, [historyGroups]);

  // Aggregate summary metrics across all recorded checks.
  const overallStats = useMemo(() => {
    const totalSets = historyState.entries.length;
    const allPoints = historyGroups.flatMap((g) => g.trend.points);
    const averageScore =
      allPoints.length > 0
        ? Math.round(allPoints.reduce((sum, p) => sum + p.score, 0) / allPoints.length)
        : null;

    let judgedReps = 0;
    let cleanReps = 0;
    for (const g of historyGroups) {
      if (g.trend.judgedReps > 0 && g.trend.cleanRepRate !== null) {
        judgedReps += g.trend.judgedReps;
        cleanReps += Math.round(g.trend.cleanRepRate * g.trend.judgedReps);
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
  }, [historyGroups, historyState.entries.length]);

  // Filter supported exercises by category & instant search tokens.
  const filteredExercises = useMemo(() => {
    const tokens = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);

    return SUPPORTED_EXERCISES.filter((ex) => {
      if (activeCategory !== 'all' && ex.category !== activeCategory) return false;
      if (tokens.length === 0) return true;
      return tokens.every((tok) => ex.searchText.includes(tok));
    });
  }, [activeCategory, searchQuery]);

  const selectedGuide = EXERCISE_GUIDES[selectedExercise.kind];
  const selectedLatestScore = latestScoreByCatalogName.get(selectedExercise.name) ?? null;

  const handleSelectTab = useCallback(
    (nextTab: LabTab) => {
      if (nextTab === activeTab) return;
      triggerHapticEffect('selection', 'light');
      setActiveTab(nextTab);
      if (nextTab === 'history') {
        refreshHistory();
      }
    },
    [activeTab, refreshHistory]
  );

  const handleTabKeyDown = useCallback(
    (e: KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
      const nextIdx = arrowTabIndex(e.key, isRTL, currentIdx, LAB_TABS.length);
      if (nextIdx === null) return;
      e.preventDefault();
      const target = LAB_TABS[nextIdx];
      if (!target) return;
      handleSelectTab(target.id);
      tabRefs.current[nextIdx]?.focus();
    },
    [handleSelectTab, isRTL]
  );

  const handleSelectExercise = useCallback(
    (item: SupportedExerciseItem) => {
      triggerHapticEffect('selection', 'light');
      setSelectedExercise(item);
      scrollStageIntoView();
    },
    [scrollStageIntoView]
  );

  const openOverlay = useCallback((mode: OverlayTab) => {
    triggerHapticEffect('impact', 'medium');
    setOverlayTab(mode);
    setOverlayOpen(true);
  }, []);

  const closeOverlay = useCallback(() => {
    setOverlayOpen(false);
    refreshHistory();
  }, [refreshHistory]);

  const handlePracticeAgain = useCallback(
    (group: ExerciseHistoryGroup) => {
      triggerHapticEffect('selection', 'light');
      const target = group.catalogMatch ?? resolveInitialExercise(group.titleHe);
      setSelectedExercise(target);
      setActiveTab('practice');
      setTimeout(() => {
        scrollStageIntoView();
      }, 0);
    },
    [scrollStageIntoView]
  );

  const handleAskCoach = useCallback(
    (group: ExerciseHistoryGroup) => {
      triggerHapticEffect('selection', 'light');
      navigate('/ai-coach', {
        state: { prefill: buildCoachQuestion(group) },
      });
    },
    [navigate]
  );

  const handleStartFirstCheck = useCallback(() => {
    triggerHapticEffect('selection', 'light');
    setActiveTab('practice');
    setTimeout(() => {
      scrollStageIntoView();
    }, 0);
  }, [scrollStageIntoView]);

  const handleResetFilters = useCallback(() => {
    setSearchQuery('');
    setActiveCategory('all');
  }, []);

  const historyCount = historyState.entries.length;

  return (
    <div
      dir="rtl"
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)', color: 'var(--fs-ink)' }}
    >
      <div className="page-shell page-shell--wide pt-3">
        <div className="page-stack" style={{ gap: 14 }}>
          {/* Atmospheric Deep-Teal Hero Header */}
          <header
            className="atmo-hero-card"
            data-atmo="readiness"
            aria-label="מעבדת טכניקה"
            style={{ padding: '14px 16px' }}
          >
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="atmo-pill">
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>
                    <span dir="ltr" className="kinetic-number">
                      {SUPPORTED_EXERCISE_COUNT}
                    </span>{' '}
                    תרגילים נתמכים
                  </span>
                </span>

                {overallStats.averageScore !== null && (
                  <span
                    className="atmo-pill"
                    aria-label={`דיוק טכניקה ממוצע: ${overallStats.averageScore} אחוז`}
                  >
                    <Activity size={14} aria-hidden="true" />
                    <span>
                      דיוק ממוצע{' '}
                      <span dir="ltr" className="kinetic-number">
                        {overallStats.averageScore}%
                      </span>
                    </span>
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-0.5 text-start">
                <h1
                  style={{
                    margin: 0,
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 'clamp(1.5rem, 5vw, 1.875rem)',
                    lineHeight: 1.15,
                    letterSpacing: '-0.02em',
                    textWrap: 'balance',
                    color: 'var(--fs-ink)',
                  }}
                >
                  מעבדת טכניקה
                </h1>
                <p
                  style={{
                    margin: 0,
                    fontSize: '0.875rem',
                    lineHeight: 1.45,
                    textWrap: 'pretty',
                    color: 'var(--fs-muted)',
                  }}
                >
                  צילום חי או ניתוח סרטון מהגלריה ·{' '}
                  <span dir="ltr" className="kinetic-number">
                    100%
                  </span>{' '}
                  פרטי במכשיר
                </p>
              </div>
            </div>
          </header>

          {/* RTL Segmented Tab Bar (>= 44px touch targets, roving tabindex) */}
          <div
            role="tablist"
            aria-label="תצוגות מעבדת טכניקה"
            className="grid grid-cols-2 gap-1 p-1 rounded-full"
            style={{
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
            }}
          >
            {LAB_TABS.map((tab, idx) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[idx] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`form-lab-tab-${tab.id}`}
                  aria-selected={isActive}
                  aria-controls={`form-lab-panel-${tab.id}`}
                  tabIndex={isActive ? 0 : -1}
                  onClick={() => handleSelectTab(tab.id)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className="inline-flex items-center justify-center gap-2 rounded-full whitespace-nowrap transition-transform active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-bg)]"
                  style={{
                    minHeight: 44,
                    paddingInline: 14,
                    fontFamily: 'var(--font-body)',
                    fontSize: '0.9375rem',
                    fontWeight: isActive ? 700 : 600,
                    background: isActive ? 'var(--btn-primary-bg)' : 'transparent',
                    color: isActive ? 'var(--btn-primary-text)' : 'var(--fs-ink)',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  {tab.id === 'practice' ? (
                    <Camera size={16} aria-hidden="true" />
                  ) : (
                    <History size={16} aria-hidden="true" />
                  )}
                  <span>{tab.label}</span>
                  {tab.id === 'history' && historyCount > 0 && (
                    <span
                      dir="ltr"
                      className="kinetic-number inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold"
                      style={{
                        background: isActive
                          ? 'color-mix(in srgb, var(--btn-primary-text) 18%, transparent)'
                          : 'var(--fs-surface)',
                        color: isActive ? 'var(--btn-primary-text)' : 'var(--fs-ink)',
                      }}
                    >
                      {historyCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* ============================================================== */}
          {/* TAB 1: PRACTICE & LIVE FORM CHECK ("תרגול ובדיקה")             */}
          {/* ============================================================== */}
          {activeTab === 'practice' && (
            <div
              role="tabpanel"
              id="form-lab-panel-practice"
              aria-labelledby="form-lab-tab-practice"
              className="page-stack"
            >
              {/* Selected Exercise Stage (flat container hierarchy <= 2 levels) */}
              <section
                ref={stageRef}
                aria-label="תרגיל נבחר לתרגול"
                className="flex flex-col gap-2.5 scroll-mt-4"
              >
                <div className="card p-3.5 sm:p-4 flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-col gap-0.5 min-w-0 text-start">
                      <h2
                        style={{
                          margin: 0,
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: '1.3125rem',
                          lineHeight: 1.2,
                          textWrap: 'balance',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {selectedExercise.hebrewName}
                      </h2>
                      {selectedExercise.englishName && (
                        <span
                          dir="ltr"
                          className="text-xs sm:text-sm font-medium truncate"
                          style={{ color: 'var(--fs-muted)' }}
                        >
                          {selectedExercise.englishName}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
                        style={{
                          background: 'var(--fs-surface-2)',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        <Camera
                          size={13}
                          aria-hidden="true"
                          style={{ color: 'var(--fs-accent-text)' }}
                        />
                        <span>{VIEW_TAG_HE[selectedExercise.view]}</span>
                      </span>

                      {selectedLatestScore !== null && (
                        <span
                          aria-label={`ציון טכניקה אחרון: ${selectedLatestScore} אחוז`}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap"
                          style={{
                            background:
                              selectedLatestScore < 70
                                ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                                : 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                            border: `1px solid ${
                              selectedLatestScore < 70
                                ? 'color-mix(in srgb, var(--fs-warn) 34%, transparent)'
                                : 'color-mix(in srgb, var(--fs-accent) 34%, transparent)'
                            }`,
                            color:
                              selectedLatestScore < 70
                                ? 'var(--atmo-strength-text)'
                                : 'var(--fs-accent-text)',
                          }}
                        >
                          <span>ציון אחרון</span>
                          <span dir="ltr" className="kinetic-number">
                            {selectedLatestScore}%
                          </span>
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Primary muscles chips (rendered once — omitted inside ExerciseFormGuide via hideHeader) */}
                  <div className="flex flex-wrap items-center gap-1.5" aria-label="שרירים עיקריים">
                    {selectedGuide.primaryMuscles.map((muscle) => (
                      <span
                        key={muscle}
                        className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                        style={{
                          background: 'var(--fs-surface-2)',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {muscle}
                      </span>
                    ))}
                    {selectedExercise.hold && (
                      <span
                        className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                        style={{
                          background:
                            'color-mix(in srgb, var(--atmo-readiness-accent) 14%, transparent)',
                          color: 'var(--atmo-readiness-text)',
                        }}
                      >
                        מדידת החזקה בשניות
                      </span>
                    )}
                  </div>

                  {/* Two prominent single-line >= 48px pill CTAs (distinct intents) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => openOverlay('live')}
                      className="btn btn-primary w-full whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)]"
                      style={{ minHeight: 48, fontSize: '0.9375rem', fontWeight: 700 }}
                    >
                      <Camera size={18} aria-hidden="true" />
                      <span>הפעלת מצלמה חיה</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openOverlay('video')}
                      className="btn btn-secondary w-full whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--fs-surface)]"
                      style={{ minHeight: 48, fontSize: '0.9375rem', fontWeight: 700 }}
                    >
                      <Film size={18} aria-hidden="true" />
                      <span>ניתוח סרטון מהגלריה</span>
                    </button>
                  </div>
                </div>

                {/* Interactive 60 fps Biomechanical Guide Card — yielded while fullscreen camera is open */}
                {overlayOpen ? (
                  <div aria-hidden="true" style={{ minHeight: 540 }} />
                ) : (
                  <ExerciseFormGuide
                    kind={selectedExercise.kind}
                    hideHeader
                    mode="full"
                    surface="card"
                  />
                )}
              </section>

              {/* Searchable Camera-Supported Exercise Browser */}
              <section aria-label="דפדפן תרגילים נתמכי מצלמה" className="section-block">
                <div className="section-heading">
                  <h2
                    className="section-heading-title"
                    style={{
                      margin: 0,
                      fontFamily: 'var(--font-display)',
                      fontWeight: 700,
                      fontSize: '1.1875rem',
                      color: 'var(--fs-ink)',
                    }}
                  >
                    בחירת תרגיל לבדיקה
                  </h2>
                  <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                    <span dir="ltr" className="kinetic-number">
                      {filteredExercises.length}
                    </span>{' '}
                    מתוך{' '}
                    <span dir="ltr" className="kinetic-number">
                      {SUPPORTED_EXERCISES.length}
                    </span>
                  </span>
                </div>

                {/* Search Field — visible label above input per ui-preflight.md */}
                <div className="flex flex-col gap-1.5 text-start">
                  <label
                    htmlFor={searchInputId}
                    className="text-sm font-semibold"
                    style={{ color: 'var(--fs-ink)' }}
                  >
                    חיפוש תרגיל
                  </label>
                  <div className="relative flex items-center">
                    <Search
                      size={18}
                      aria-hidden="true"
                      className="pointer-events-none absolute start-3.5"
                      style={{ color: 'var(--fs-muted)' }}
                    />
                    <input
                      id={searchInputId}
                      type="search"
                      dir="auto"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="לדוגמה: סקוואט, לחיצת חזה, דדליפט..."
                      className="w-full rounded-full ps-10 pe-12 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                      style={{
                        minHeight: 46,
                        background: 'var(--color-surface-input)',
                        border: '1px solid var(--color-border-strong)',
                        color: 'var(--fs-ink)',
                        fontSize: '0.9375rem',
                      }}
                    />
                    {searchQuery.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="ניקוי החיפוש"
                        className="absolute end-0.5 inline-flex items-center justify-center rounded-full active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                        style={{
                          width: 44,
                          height: 44,
                          background: 'transparent',
                          border: 'none',
                          color: 'var(--fs-muted)',
                          cursor: 'pointer',
                        }}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Muscle Category Filter Chips */}
                <div
                  role="group"
                  aria-label="סינון תרגילים לפי קבוצת שרירים"
                  className="flex gap-2 overflow-x-auto pb-1 pe-5"
                  style={{
                    scrollbarWidth: 'none',
                    maskImage: 'linear-gradient(to right, transparent 0px, black 22px, black 100%)',
                    WebkitMaskImage:
                      'linear-gradient(to right, transparent 0px, black 22px, black 100%)',
                  }}
                >
                  {FILTER_CATEGORIES.map((cat) => {
                    const isActive = activeCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => {
                          if (!isActive) triggerHapticEffect('selection', 'light');
                          setActiveCategory(cat.id);
                        }}
                        className="inline-flex items-center justify-center rounded-full whitespace-nowrap shrink-0 transition-transform active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                        style={{
                          minHeight: 44,
                          paddingInline: 16,
                          fontSize: '0.875rem',
                          fontWeight: isActive ? 700 : 600,
                          background: isActive ? 'var(--btn-primary-bg)' : 'var(--fs-surface)',
                          color: isActive ? 'var(--btn-primary-text)' : 'var(--fs-ink)',
                          border: isActive
                            ? '1px solid transparent'
                            : '1px solid var(--color-border-strong)',
                          cursor: 'pointer',
                        }}
                      >
                        {cat.label}
                      </button>
                    );
                  })}
                </div>

                {/* Responsive Exercise Card Grid (or composed empty search state) */}
                {filteredExercises.length === 0 ? (
                  <div className="card flex flex-col items-center text-center gap-3 py-8">
                    <div
                      className="inline-flex items-center justify-center rounded-full"
                      style={{
                        width: 48,
                        height: 48,
                        background: 'var(--fs-surface-2)',
                        color: 'var(--fs-muted)',
                      }}
                    >
                      <SearchX size={22} aria-hidden="true" />
                    </div>
                    <div className="flex flex-col gap-1">
                      <h3
                        style={{
                          margin: 0,
                          fontFamily: 'var(--font-display)',
                          fontWeight: 700,
                          fontSize: '1.0625rem',
                          color: 'var(--fs-ink)',
                        }}
                      >
                        לא נמצאו תרגילים תואמים
                      </h3>
                      <p style={{ margin: 0, fontSize: '0.875rem', color: 'var(--fs-muted)' }}>
                        ניתן לנסות מילת חיפוש אחרת או לאפס את הסינון.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleResetFilters}
                      className="btn btn-secondary btn-sm whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                    >
                      איפוס חיפוש וסינון
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredExercises.map((ex) => {
                      const isSelected = ex.name === selectedExercise.name;
                      const score = latestScoreByCatalogName.get(ex.name) ?? null;
                      const isScoreAttention = score !== null && score < 70;

                      return (
                        <button
                          key={ex.name}
                          type="button"
                          aria-pressed={isSelected}
                          onClick={() => handleSelectExercise(ex)}
                          className="flex flex-col justify-between gap-2.5 text-start rounded-[20px] p-4 transition-transform duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                          style={{
                            minHeight: 108,
                            background: isSelected
                              ? 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))'
                              : 'var(--fs-surface)',
                            border: isSelected
                              ? '2px solid var(--fs-accent)'
                              : '1px solid var(--color-border)',
                            boxShadow: isSelected ? 'none' : 'var(--elevation-1)',
                            cursor: 'pointer',
                          }}
                        >
                          <div className="flex items-start justify-between gap-2 w-full">
                            <div className="flex flex-col gap-0.5 min-w-0">
                              <span
                                className="font-bold leading-snug"
                                style={{ fontSize: '0.9375rem', color: 'var(--fs-ink)' }}
                              >
                                {ex.hebrewName}
                              </span>
                              {ex.englishName && (
                                <span
                                  dir="ltr"
                                  className="text-xs font-medium truncate max-w-full"
                                  style={{ color: 'var(--fs-muted)' }}
                                >
                                  {ex.englishName}
                                </span>
                              )}
                            </div>

                            {score !== null ? (
                              <span
                                dir="ltr"
                                className="kinetic-number shrink-0 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold"
                                aria-label={`ציון טכניקה אחרון: ${score} אחוז`}
                                style={{
                                  background: isScoreAttention
                                    ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                                    : 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                                  color: isScoreAttention
                                    ? 'var(--atmo-strength-text)'
                                    : 'var(--fs-accent-text)',
                                }}
                              >
                                {score}%
                              </span>
                            ) : isSelected ? (
                              <span
                                aria-hidden="true"
                                className="shrink-0 inline-flex items-center justify-center rounded-full"
                                style={{
                                  width: 22,
                                  height: 22,
                                  background: 'var(--fs-accent)',
                                  color: 'var(--color-ink-on-accent)',
                                }}
                              >
                                <Check size={13} strokeWidth={2.8} />
                              </span>
                            ) : null}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                              style={{
                                background: 'var(--fs-surface-2)',
                                color: 'var(--fs-ink)',
                              }}
                            >
                              <Camera
                                size={11}
                                aria-hidden="true"
                                style={{ color: 'var(--fs-accent-text)' }}
                              />
                              <span>{VIEW_TAG_HE[ex.view]}</span>
                            </span>
                            {ex.hold && (
                              <span
                                className="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap"
                                style={{
                                  background: 'var(--fs-surface-2)',
                                  color: 'var(--fs-muted)',
                                }}
                              >
                                החזקה
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: FORM ACCURACY HISTORY & TRENDS ("היסטוריית טכניקה")    */}
          {/* ============================================================== */}
          {activeTab === 'history' && (
            <div
              role="tabpanel"
              id="form-lab-panel-history"
              aria-labelledby="form-lab-tab-history"
              className="page-stack"
            >
              {historyState.error ? (
                <div className="card flex flex-col items-center text-center gap-3 py-8">
                  <AlertTriangle size={28} aria-hidden="true" style={{ color: 'var(--fs-warn)' }} />
                  <p style={{ margin: 0, fontSize: '0.9375rem', color: 'var(--fs-ink)' }}>
                    לא ניתן היה לטעון את היסטוריית הטכניקה
                  </p>
                  <button
                    type="button"
                    onClick={refreshHistory}
                    className="btn btn-primary btn-sm whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100"
                  >
                    ניסיון חוזר
                  </button>
                </div>
              ) : historyGroups.length === 0 ? (
                <section
                  aria-label="היסטוריית טכניקה ריקה"
                  className="card flex flex-col items-center text-center gap-4 py-10 px-6"
                >
                  <div
                    className="inline-flex items-center justify-center rounded-full"
                    style={{
                      width: 56,
                      height: 56,
                      background:
                        'color-mix(in srgb, var(--atmo-readiness-accent) 14%, transparent)',
                      border:
                        '1px solid color-mix(in srgb, var(--atmo-readiness-accent) 32%, transparent)',
                      color: 'var(--atmo-readiness-text)',
                    }}
                  >
                    <Camera size={26} aria-hidden="true" />
                  </div>
                  <div className="flex flex-col gap-1.5 max-w-sm">
                    <h2
                      style={{
                        margin: 0,
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: '1.25rem',
                        color: 'var(--fs-ink)',
                      }}
                    >
                      עדיין אין בדיקות טכניקה שמורות
                    </h2>
                    <p
                      style={{
                        margin: 0,
                        fontSize: '0.9375rem',
                        lineHeight: 1.5,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      צילום סט חי או ניתוח סרטון מהגלריה ישמרו כאן ציוני דיוק, מגמות שיפור ותקלות
                      חוזרות — הכול נשמר מקומית במכשיר.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleStartFirstCheck}
                    className="btn btn-primary whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={{ minHeight: 48, fontSize: '0.9375rem', fontWeight: 700 }}
                  >
                    <Camera size={18} aria-hidden="true" />
                    <span>התחלת בדיקת טכניקה ראשונה</span>
                  </button>
                </section>
              ) : (
                <>
                  {/* Overall Summary Metrics Tray */}
                  <section aria-label="סיכום בדיקות טכניקה" className="atmo-kpi-tray">
                    <div className="atmo-kpi-cell text-start">
                      <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                        סטים שצולמו
                      </span>
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.5rem',
                          fontWeight: 700,
                          lineHeight: 1.1,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {overallStats.totalSets}
                      </span>
                    </div>

                    <div className="atmo-kpi-cell text-start">
                      <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                        דיוק ממוצע
                      </span>
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.5rem',
                          fontWeight: 700,
                          lineHeight: 1.1,
                          color:
                            overallStats.averageScore !== null && overallStats.averageScore < 70
                              ? 'var(--atmo-strength-text)'
                              : 'var(--fs-accent-text)',
                        }}
                      >
                        {overallStats.averageScore !== null ? `${overallStats.averageScore}%` : '—'}
                      </span>
                    </div>

                    <div className="atmo-kpi-cell text-start">
                      <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                        חזרות נקיות
                      </span>
                      <span
                        dir="ltr"
                        className="kinetic-number"
                        style={{
                          fontFamily: 'var(--font-display)',
                          fontSize: '1.5rem',
                          fontWeight: 700,
                          lineHeight: 1.1,
                          color: 'var(--fs-ink)',
                        }}
                      >
                        {overallStats.cleanRepRatePct !== null
                          ? `${overallStats.cleanRepRatePct}%`
                          : '—'}
                      </span>
                    </div>
                  </section>

                  {/* Per-Exercise Form Accuracy Trend Cards */}
                  <section
                    aria-label="מגמות דיוק לפי תרגיל"
                    className="grid grid-cols-1 md:grid-cols-2 gap-4"
                  >
                    {historyGroups.map((group) => {
                      const { trend } = group;
                      const score = trend.latestScore;
                      const isAttention = score !== null && score < 70;
                      const trendMeta = TREND_META[trend.direction];
                      const topFaultRule = trend.topFault ? RULE[trend.topFault.id] : null;
                      const dateLabel = formatCheckDate(group.latestAt);
                      const cleanPct =
                        trend.cleanRepRate !== null ? Math.round(trend.cleanRepRate * 100) : null;

                      return (
                        <article
                          key={group.key}
                          className="card flex flex-col justify-between gap-4"
                        >
                          <div className="flex flex-col gap-3">
                            {/* Exercise Header + Score Badge */}
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex flex-col gap-0.5 min-w-0 text-start">
                                <h3
                                  style={{
                                    margin: 0,
                                    fontFamily: 'var(--font-display)',
                                    fontWeight: 700,
                                    fontSize: '1.125rem',
                                    lineHeight: 1.25,
                                    color: 'var(--fs-ink)',
                                  }}
                                >
                                  {group.titleHe}
                                </h3>
                                <div
                                  className="flex flex-wrap items-center gap-1.5 text-xs"
                                  style={{ color: 'var(--fs-muted)' }}
                                >
                                  <span>
                                    {group.entries.length === 1
                                      ? 'סט אחד'
                                      : `${group.entries.length} סטים`}
                                  </span>
                                  {dateLabel && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span dir="ltr" className="kinetic-number">
                                        {dateLabel}
                                      </span>
                                    </>
                                  )}
                                </div>
                              </div>

                              {score !== null ? (
                                <span
                                  dir="ltr"
                                  className="kinetic-number shrink-0 inline-flex items-center rounded-full px-3 py-1 font-bold"
                                  aria-label={`דיוק טכניקה אחרון ב${group.titleHe}: ${score} אחוז`}
                                  style={{
                                    fontFamily: 'var(--font-display)',
                                    fontSize: '1rem',
                                    background: isAttention
                                      ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                                      : 'color-mix(in srgb, var(--fs-accent) 14%, transparent)',
                                    border: `1px solid ${
                                      isAttention
                                        ? 'color-mix(in srgb, var(--fs-warn) 34%, transparent)'
                                        : 'color-mix(in srgb, var(--fs-accent) 34%, transparent)'
                                    }`,
                                    color: isAttention
                                      ? 'var(--atmo-strength-text)'
                                      : 'var(--fs-accent-text)',
                                  }}
                                >
                                  {score}%
                                </span>
                              ) : (
                                <span
                                  className="shrink-0 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold"
                                  style={{
                                    background: 'var(--fs-surface-2)',
                                    color: 'var(--fs-muted)',
                                  }}
                                >
                                  ספירה בלבד
                                </span>
                              )}
                            </div>

                            {/* Trend Pill + Clean Rep Rate */}
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span
                                className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap"
                                style={{
                                  background:
                                    trendMeta.tone === 'good'
                                      ? 'color-mix(in srgb, var(--fs-accent) 14%, transparent)'
                                      : trendMeta.tone === 'attention'
                                        ? 'color-mix(in srgb, var(--fs-warn) 14%, transparent)'
                                        : 'var(--fs-surface-2)',
                                  color:
                                    trendMeta.tone === 'good'
                                      ? 'var(--fs-accent-text)'
                                      : trendMeta.tone === 'attention'
                                        ? 'var(--atmo-strength-text)'
                                        : 'var(--fs-muted)',
                                }}
                              >
                                {trend.direction === 'improving' && (
                                  <TrendingUp size={13} aria-hidden="true" />
                                )}
                                {trend.direction === 'declining' && (
                                  <TrendingDown size={13} aria-hidden="true" />
                                )}
                                {(trend.direction === 'steady' ||
                                  trend.direction === 'insufficient') && (
                                  <Minus size={13} aria-hidden="true" />
                                )}
                                <span>{trendMeta.label}</span>
                                {trend.deltaScore !== null && trend.deltaScore !== 0 && (
                                  <span dir="ltr" className="kinetic-number">
                                    {trend.deltaScore > 0
                                      ? `+${trend.deltaScore}%`
                                      : `${trend.deltaScore}%`}
                                  </span>
                                )}
                              </span>

                              {cleanPct !== null && (
                                <span
                                  className="text-xs font-semibold"
                                  style={{ color: 'var(--fs-muted)' }}
                                >
                                  חזרות נקיות:{' '}
                                  <span
                                    dir="ltr"
                                    className="kinetic-number"
                                    style={{ color: 'var(--fs-ink)' }}
                                  >
                                    {cleanPct}%
                                  </span>
                                </span>
                              )}
                            </div>

                            {/* Chronological Accuracy Sparkline (when >= 2 scored sets) */}
                            {trend.points.length >= 2 && (
                              <TrendSparkline points={trend.points} isAttention={isAttention} />
                            )}

                            {/* GPU-Scaled RTL Form Accuracy Progress Bar */}
                            {score !== null && (
                              <div>
                                <progress
                                  className="sr-only"
                                  aria-label={`דיוק טכניקה ב${group.titleHe}`}
                                  max={100}
                                  value={score}
                                />
                                <div
                                  aria-hidden="true"
                                  style={{
                                    width: '100%',
                                    height: 8,
                                    borderRadius: 'var(--radius-full)',
                                    background: 'var(--fs-surface-2)',
                                    overflow: 'hidden',
                                  }}
                                >
                                  <div
                                    data-testid={`trend-bar-${group.titleHe}`}
                                    style={{
                                      width: '100%',
                                      height: '100%',
                                      borderRadius: 'inherit',
                                      background: isAttention
                                        ? 'var(--fs-warn)'
                                        : 'var(--fs-accent)',
                                      transform: `scaleX(${Math.min(1, Math.max(0, score / 100))})`,
                                      transformOrigin: 'var(--progress-fill-origin-inline-start)',
                                      transition: reducedMotion
                                        ? 'none'
                                        : 'transform 360ms var(--ease-out)',
                                    }}
                                  />
                                </div>
                              </div>
                            )}

                            {/* Top Recurring Fault + Actionable Tip */}
                            {topFaultRule && trend.topFault ? (
                              <div
                                className="flex flex-col gap-1.5 rounded-[14px] p-3 text-start"
                                style={{
                                  background:
                                    'color-mix(in srgb, var(--fs-warn) 10%, var(--fs-surface-2))',
                                  border:
                                    '1px solid color-mix(in srgb, var(--fs-warn) 28%, transparent)',
                                }}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className="inline-flex items-center gap-1.5 text-sm font-bold"
                                    style={{ color: 'var(--fs-ink)' }}
                                  >
                                    <AlertTriangle
                                      size={15}
                                      aria-hidden="true"
                                      style={{ color: 'var(--fs-warn)', flexShrink: 0 }}
                                    />
                                    <span>{topFaultRule.name}</span>
                                  </span>
                                  <span
                                    className="text-xs font-semibold whitespace-nowrap"
                                    style={{ color: 'var(--atmo-strength-text)' }}
                                  >
                                    {trend.topFault.count === 1 ? (
                                      'פעם אחת'
                                    ) : (
                                      <>
                                        <span dir="ltr" className="kinetic-number">
                                          {trend.topFault.count}
                                        </span>{' '}
                                        פעמים
                                      </>
                                    )}
                                  </span>
                                </div>
                                <p
                                  style={{
                                    margin: 0,
                                    fontSize: '0.8125rem',
                                    lineHeight: 1.45,
                                    color: 'var(--fs-muted)',
                                  }}
                                >
                                  {topFaultRule.why}
                                </p>
                              </div>
                            ) : score !== null ? (
                              <div
                                className="inline-flex items-center gap-2 text-xs font-semibold"
                                style={{ color: 'var(--fs-accent-text)' }}
                              >
                                <CheckCircle2 size={15} aria-hidden="true" />
                                <span>לא זוהו תקלות חוזרות בבדיקות האחרונות</span>
                              </div>
                            ) : null}
                          </div>

                          {/* Card Actions: Practice Again + Ask AI Coach */}
                          <div className="flex flex-wrap gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handlePracticeAgain(group)}
                              className="btn btn-primary btn-sm flex-1 min-w-[148px] whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                              style={{ minHeight: 44, fontSize: '0.875rem', paddingInline: 12 }}
                            >
                              <RotateCcw size={15} aria-hidden="true" />
                              <span>תרגול חוזר</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleAskCoach(group)}
                              className="btn btn-secondary btn-sm flex-1 min-w-[148px] whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                              style={{ minHeight: 44, fontSize: '0.875rem', paddingInline: 12 }}
                            >
                              <Sparkles size={15} aria-hidden="true" />
                              <span>שאלו את מאמן ה־AI</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </section>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Lazy Full-Screen FormCheckOverlay (mounted only when open) */}
      {overlayOpen && (
        <Suspense
          fallback={
            <div
              role="status"
              aria-live="polite"
              className="fixed inset-0 z-50 flex items-center justify-center"
              style={{ background: 'var(--fs-rubber)', color: 'var(--color-ink-on-dark)' }}
            >
              <span className="text-sm font-semibold">טוען את מאמן הטכניקה...</span>
            </div>
          }
        >
          <LazyFormCheckOverlay
            key={`${selectedExercise.name}-${overlayTab}`}
            isOpen={overlayOpen}
            initialTab={overlayTab}
            exerciseName={selectedExercise.name}
            exerciseId={selectedExercise.name}
            kind={selectedExercise.kind}
            canLog={false}
            onCount={noop}
            onCompleteSet={noop}
            onClose={closeOverlay}
          />
        </Suspense>
      )}
    </div>
  );
}

export default FormLabPage;
