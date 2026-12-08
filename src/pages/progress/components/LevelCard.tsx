// LevelCard — the always-visible home of the XP level ladder.
//
// Research basis (You.com, Aug 2026): Apple's rings work because they are
// ALWAYS on screen — "simple enough to read at a glance, specific enough to
// feel earned once they close." The app already awards session XP with a
// legible formula (volume + sets + PRs) and a front-loaded level curve, but
// both lived only inside WorkoutSummary: between workouts there was zero
// visible progression. This card makes the ladder ambient — one compact strip
// on Progress/Overview showing level, XP-to-next, and progress bar.
//
// Zero-XP state (no workout finished yet) renders nothing — the empty-state
// path above it already explains what appears after the first session.

import { Zap } from 'lucide-react';
import { memo } from 'react';
import { HoloSlabCard } from '../../../components/ui/HoloSlabCard';
import { levelFromXp } from '../../../utils/workoutLevels';
import { getTotalXp } from '../../../utils/xpStore';

export const LevelCard = memo(function LevelCard() {
  const xpTotal = getTotalXp();
  if (xpTotal <= 0) return null;

  const { level, intoLevel, levelSpan } = levelFromXp(xpTotal);
  const pct = Math.min(100, Math.max(0, Math.round((intoLevel / levelSpan) * 100)));

  return (
    <HoloSlabCard
      foil="prism"
      maxTilt={5.5}
      role="status"
      aria-label={`רמה ${level} · עוד ${levelSpan - intoLevel} XP לרמה ${level + 1}`}
      style={{
        padding: '14px 16px',
        background: 'color-mix(in srgb, var(--fs-accent) 9%, var(--fs-surface))',
        border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
        borderRadius: 'var(--radius-card)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        {/* Level chip — floating acrylic depth badge */}
        <span
          className="holo-slab-float"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            fontWeight: 700,
            color: 'var(--color-ink-on-accent)',
            background: 'var(--fs-accent)',
            borderRadius: 999,
            padding: '4px 11px',
            whiteSpace: 'nowrap',
            boxShadow: '0 4px 12px color-mix(in srgb, var(--fs-accent) 36%, transparent)',
          }}
        >
          רמה {level}
        </span>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'baseline',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 5,
            }}
          >
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                fontWeight: 600,
                color: 'var(--fs-ink)',
                letterSpacing: '-0.01em',
              }}
            >
              <Zap
                size={13}
                strokeWidth={2.5}
                style={{ color: 'var(--fs-accent-text)' }}
                aria-hidden="true"
              />
              התקדמות ברמה
            </span>
            <span
              dir="ltr"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 11,
                fontWeight: 500,
                color: 'var(--fs-muted)',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {intoLevel} / {levelSpan} XP
            </span>
          </div>
          {/* Thin accent progress bar — same geometry as the summary's bar */}
          <div
            aria-hidden="true"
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
                transform: `scaleX(${pct / 100})`,
                transformOrigin: '100% 50%',
                borderRadius: 999,
                background: 'linear-gradient(90deg, var(--fs-accent), var(--fs-signal))',
              }}
            />
          </div>
        </div>
      </div>
    </HoloSlabCard>
  );
});
