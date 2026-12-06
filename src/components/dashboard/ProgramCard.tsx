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
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BBT_PROGRAM_METADATA,
  getBlockForWeek,
  getProgramDayMetadata,
} from '../../data/bbtProgramMetadata';
import { onProgramProgressUpdated } from '../../services/dataEvents';
import { TRAINING_DAYS, getProgress } from '../../services/programProgressService';
import { Card } from '../ui/Card';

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
function computeProgramView(): ProgramView {
  const totalDays = BBT_PROGRAM_METADATA.totalWeeks * TRAINING_DAYS.length;
  const progress = getProgress();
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

const kicker = (text: string) => (
  <span
    style={{
      fontFamily: 'var(--font-body)',
      fontSize: 12,
      fontWeight: 600,
      color: 'var(--fs-accent-text)',
    }}
  >
    {text}
  </span>
);

export function ProgramCard() {
  const navigate = useNavigate();
  const [view, setView] = useState<ProgramView>(() => computeProgramView());

  useEffect(() => {
    // Re-read on return-to-tab or program progress event: finishing a program
    // day advances the pointer via the save-flow reconcile.
    const refresh = () => setView(computeProgramView());
    const unsubscribe = onProgramProgressUpdated(refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      unsubscribe();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);

  const goToProgram = () => navigate('/program');

  // ── Completed ─────────────────────────────────────────────────────────────
  if (view.kind === 'completed') {
    return (
      <Card
        asymmetric
        role="region"
        aria-label="תוכנית האימון"
        style={{ marginTop: 16, padding: 18 }}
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
              borderRadius: 12,
              background: 'var(--fs-signal)',
              color: 'var(--color-ink-on-accent)',
              flexShrink: 0,
            }}
          >
            <Trophy size={22} />
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            {kicker('הושלם')}
            <div
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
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
            className="focus-ring active:scale-[0.98]"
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
              color: 'var(--fs-accent-text)',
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
      </Card>
    );
  }

  // ── Not started ───────────────────────────────────────────────────────────
  if (view.kind === 'not-started') {
    return (
      <Card asymmetric noPadding style={{ marginTop: 16 }}>
        <button
          type="button"
          onClick={goToProgram}
          className="focus-ring active:scale-[0.99]"
          aria-label="התחלת תוכנית האימון בת 12 השבועות"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            width: '100%',
            padding: '18px 20px',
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
              width: 48,
              height: 48,
              borderRadius: 14,
              background: 'var(--fs-accent)',
              color: 'var(--color-ink-on-accent)',
              flexShrink: 0,
            }}
          >
            <Sparkles size={24} />
          </span>
          <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
            {kicker(`${view.totalWeeks} שבועות · 5 אימונים בשבוע`)}
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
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
              התקדמות מודרכת לפי RPE — התחילו את {view.titleHe}.
            </span>
          </span>
          <ChevronLeft
            size={20}
            aria-hidden="true"
            className="ltr:rotate-180"
            style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
          />
        </button>
      </Card>
    );
  }

  // ── Active ────────────────────────────────────────────────────────────────
  const progressRatio = Math.max(0, Math.min(1, view.pct / 100));

  return (
    <Card
      asymmetric
      role="region"
      aria-label="תוכנית האימון"
      style={{ marginTop: 16, padding: 18 }}
    >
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
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              fontWeight: 700,
              color: 'var(--fs-muted)',
            }}
          >
            <bdi dir="ltr">
              {view.completedCount}/{view.totalDays}
            </bdi>{' '}
            · <span dir="ltr">{view.pct}%</span>
          </span>
        </div>

        <div>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 600,
              fontSize: 18,
              color: 'var(--fs-ink)',
              lineHeight: 1.2,
            }}
          >
            שבוע {view.week} · {view.dayHe}
          </div>
          <div style={{ color: 'var(--fs-muted)', fontSize: 13, marginTop: 2 }}>
            {view.exerciseCount} תרגילים · {view.blockHe}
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
          className="focus-ring active:scale-[0.98]"
          aria-label="המשך לתוכנית האימון"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            width: '100%',
            minHeight: 46,
            padding: '12px 16px',
            background: 'var(--fs-accent)',
            border: '2px solid var(--fs-accent)',
            borderRadius: 'var(--radius-md)',
            cursor: 'pointer',
            color: 'var(--color-ink-on-accent)',
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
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
    </Card>
  );
}

export default ProgramCard;
