// ============================================================================
// ProgramCard — trainee Dashboard card for the built-in 12-week program
// Fresh Steel / Obsidian design system
// ============================================================================
// Surfaces the self-guided "Bodybuilding Transformation System" on the home
// screen so the program is discoverable from the Dashboard, not only from the
// /program route. Three states:
//   • not started  → an invitation to begin the 12-week program
//   • active       → current week/day + block + progress, "המשך לתוכנית" CTA
//   • completed    → a quiet celebration line
// Reads localStorage progress synchronously WITHOUT mutating it (getProgress,
// never startProgram), eliminating any mount skeleton flash/CLS. Tokens only;
// numerals are bidi-isolated for the RTL layout.

import { ChevronLeft, Sparkles, Trophy } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BBT_PROGRAM_METADATA,
  getBlockForWeek,
  getProgramDayMetadata,
} from '../../data/bbtProgramMetadata';
import { onProgramProgressUpdated } from '../../services/dataEvents';
import { TRAINING_DAYS, getProgress } from '../../services/programProgressService';
import { DASHBOARD_SURFACE_CARD, TACTILE_PRESS } from './surfaceStyles';

type ProgramView =
  | { kind: 'not-started'; totalWeeks: number; titleHe: string }
  | {
      kind: 'active';
      week: number;
      dayHe: string;
      blockHe: string;
      exerciseCount: number;
      completedCount: number;
      totalDays: number;
      pct: number;
    }
  | { kind: 'completed'; totalWeeks: number };

// Resolves synchronously from small, eagerly available metadata plus local progress.
// Eliminates mount skeleton flash while keeping the full exercise catalog lazy.
function computeProgramView(progress: ReturnType<typeof getProgress>): ProgramView {
  const totalDays = BBT_PROGRAM_METADATA.totalWeeks * TRAINING_DAYS.length;
  if (!progress) {
    return {
      kind: 'not-started',
      totalWeeks: BBT_PROGRAM_METADATA.totalWeeks,
      titleHe: BBT_PROGRAM_METADATA.titleHe,
    };
  }
  if (progress.status === 'completed') {
    return { kind: 'completed', totalWeeks: BBT_PROGRAM_METADATA.totalWeeks };
  }

  const dayType = TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper';
  const day = getProgramDayMetadata(progress.currentWeek, dayType);
  const block = getBlockForWeek(progress.currentWeek);
  const completedCount = progress.completed.length;

  return {
    kind: 'active',
    week: progress.currentWeek,
    dayHe: day?.dayHe ?? dayType,
    blockHe: block.nameHe,
    exerciseCount: day?.exerciseCount ?? 0,
    completedCount,
    totalDays,
    pct: Math.round((completedCount / totalDays) * 100),
  };
}

// Re-read on return-to-tab or program progress event: finishing a program
// day advances the pointer via the save-flow reconcile.
function subscribeProgramProgress(onStoreChange: () => void): () => void {
  const unsubscribe = onProgramProgressUpdated(onStoreChange);
  window.addEventListener('focus', onStoreChange);
  document.addEventListener('visibilitychange', onStoreChange);
  return () => {
    unsubscribe();
    window.removeEventListener('focus', onStoreChange);
    document.removeEventListener('visibilitychange', onStoreChange);
  };
}

let cachedProgressKey: string | null = null;
let cachedProgramView: ProgramView | null = null;

function getProgramViewSnapshot(): ProgramView {
  const progress = getProgress();
  const key = progress
    ? `${progress.status}|${progress.currentWeek}|${progress.currentDayIndex}|${progress.completed.length}`
    : 'none';
  if (cachedProgramView !== null && cachedProgressKey === key) {
    return cachedProgramView;
  }
  cachedProgressKey = key;
  cachedProgramView = computeProgramView(progress);
  return cachedProgramView;
}

export function ProgramCard() {
  const navigate = useNavigate();
  const view = useSyncExternalStore(
    subscribeProgramProgress,
    getProgramViewSnapshot,
    getProgramViewSnapshot
  );

  const goToProgram = () => navigate('/program');

  // ── Completed ─────────────────────────────────────────────────────────────
  if (view.kind === 'completed') {
    return (
      <section
        className={DASHBOARD_SURFACE_CARD}
        aria-label="תוכנית האימון"
        style={{ padding: 18 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 44,
              height: 44,
              borderRadius: 9999,
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
              flexShrink: 0,
            }}
          >
            <Trophy size={20} strokeWidth={2} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--fs-accent-text)',
              }}
            >
              הושלם
            </span>
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 17,
                color: 'var(--fs-ink)',
                lineHeight: 1.2,
                marginTop: 2,
              }}
            >
              סיימתם את כל{' '}
              <span dir="ltr" className="kinetic-number">
                {view.totalWeeks}
              </span>{' '}
              השבועות
            </div>
          </div>
          <button
            type="button"
            onClick={goToProgram}
            className={`focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
            aria-label="פתיחת תוכנית האימון"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
              minHeight: 44,
              padding: '8px 10px',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 600,
              color: 'var(--fs-link)',
              flexShrink: 0,
            }}
          >
            פתיחה
            <ChevronLeft
              size={14}
              aria-hidden="true"
              className="ltr:rotate-180"
              style={{ flexShrink: 0 }}
            />
          </button>
        </div>
      </section>
    );
  }

  // ── Not started ───────────────────────────────────────────────────────────
  if (view.kind === 'not-started') {
    return (
      <section className={`${DASHBOARD_SURFACE_CARD} magnetic-card`} style={{ padding: 0 }}>
        <button
          type="button"
          onClick={goToProgram}
          className={`focus-ring w-full ${TACTILE_PRESS}`}
          aria-label="התחלת תוכנית האימון בת 12 השבועות"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 14,
            width: '100%',
            padding: '16px 18px',
            borderRadius: 'var(--radius-2xl)',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            textAlign: 'start',
            color: 'inherit',
          }}
        >
          <span
            aria-hidden="true"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 44,
              height: 44,
              borderRadius: 9999,
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
              flexShrink: 0,
            }}
          >
            <Sparkles size={20} strokeWidth={2} />
          </span>
          <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--fs-accent-text)',
              }}
            >
              <span dir="ltr" className="kinetic-number">
                {view.totalWeeks}
              </span>{' '}
              שבועות ·{' '}
              <span dir="ltr" className="kinetic-number">
                5
              </span>{' '}
              אימונים בשבוע
            </span>
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 17,
                color: 'var(--fs-ink)',
                lineHeight: 1.2,
              }}
            >
              תוכנית האימון
            </span>
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                lineHeight: 1.4,
              }}
            >
              התקדמות מודרכת לפי <bdi dir="ltr">RPE</bdi> — התחילו את {view.titleHe}.
            </span>
          </span>
          <ChevronLeft
            size={18}
            aria-hidden="true"
            className="ltr:rotate-180"
            style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
          />
        </button>
      </section>
    );
  }

  // ── Active ────────────────────────────────────────────────────────────────
  const progressRatio = Math.max(0, Math.min(1, view.pct / 100));

  return (
    <section className={DASHBOARD_SURFACE_CARD} aria-label="תוכנית האימון" style={{ padding: 18 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'baseline',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 700,
              color: 'var(--fs-accent-text)',
            }}
          >
            תוכנית{' '}
            <span dir="ltr" className="kinetic-number">
              12
            </span>{' '}
            השבועות
          </span>
          <span
            style={{
              fontFamily: 'var(--font-mono)',
              fontSize: 11.5,
              fontWeight: 700,
              color: 'var(--fs-muted)',
              whiteSpace: 'nowrap',
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {view.completedCount}/{view.totalDays}
            </span>{' '}
            ·{' '}
            <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
              {view.pct}%
            </span>
          </span>
        </div>

        <div>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 18,
              color: 'var(--fs-ink)',
              lineHeight: 1.2,
            }}
          >
            שבוע{' '}
            <span dir="ltr" className="kinetic-number">
              {view.week}
            </span>{' '}
            · {view.dayHe}
          </div>
          <div
            style={{
              fontFamily: 'var(--font-body)',
              color: 'var(--fs-muted)',
              fontSize: 13,
              lineHeight: 1.4,
              marginTop: 2,
            }}
          >
            <span dir="ltr" className="kinetic-number">
              {view.exerciseCount}
            </span>{' '}
            תרגילים · {view.blockHe}
          </div>
        </div>

        {/* RTL-native GPU scaleX progress bar: fills inline-start → inline-end (right → left in Hebrew). */}
        <div
          role="progressbar"
          tabIndex={-1}
          aria-valuenow={view.pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="התקדמות בתוכנית האימון"
          style={{
            height: 6,
            borderRadius: 999,
            background: 'var(--fs-surface-2)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              height: '100%',
              width: '100%',
              background: 'linear-gradient(90deg, var(--fs-accent), var(--fs-accent-2))',
              borderRadius: 999,
              transformOrigin: 'var(--progress-fill-origin-inline-start)',
              transform: `scaleX(${progressRatio})`,
              transition: 'transform 0.35s var(--ease-out)',
            }}
          />
        </div>

        <button
          type="button"
          onClick={goToProgram}
          className={`focus-ring whitespace-nowrap ${TACTILE_PRESS} [@media(hover:hover)]:hover:brightness-95`}
          aria-label="המשך לתוכנית האימון"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            width: '100%',
            minHeight: 48,
            padding: '12px 18px',
            background: 'var(--fs-accent)',
            border: 'none',
            borderRadius: 'var(--radius-full)',
            cursor: 'pointer',
            color: 'var(--color-ink-on-accent)',
            fontFamily: 'var(--font-body)',
            fontWeight: 700,
            fontSize: 15,
          }}
        >
          המשך לתוכנית
          <ChevronLeft
            size={16}
            aria-hidden="true"
            className="ltr:rotate-180"
            style={{ flexShrink: 0 }}
          />
        </button>
      </div>
    </section>
  );
}

export default ProgramCard;
