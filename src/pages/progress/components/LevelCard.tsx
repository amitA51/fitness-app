// LevelCard — the always-visible home of the XP level ladder.
// Zero-XP state (no workout finished yet) renders nothing.

import { Zap } from 'lucide-react';
import { memo } from 'react';
import { HoloSlabCard } from '../../../components/ui/HoloSlabCard';
import { levelFromXp } from '../../../utils/workoutLevels';
import { getTotalXp } from '../../../utils/xpStore';
import '../progress.css';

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
      <div className="flex items-center gap-3">
        <span className="holo-slab-float pg-level-chip">רמה {level}</span>

        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-2 mb-1.5">
            <span className="pg-level-title">
              <Zap
                size={13}
                strokeWidth={2.5}
                className="text-[var(--fs-accent-text)]"
                aria-hidden="true"
              />
              התקדמות ברמה
            </span>
            <span dir="ltr" className="text-xs font-medium text-[var(--fs-muted)] kinetic-number">
              {intoLevel} / {levelSpan} XP
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-1.5 rounded-full bg-[var(--fs-surface-2)] overflow-hidden"
          >
            <div
              className="h-full w-full rounded-full"
              style={{
                transform: `scaleX(${pct / 100})`,
                transformOrigin: '100% 50%',
                background: 'linear-gradient(90deg, var(--fs-accent), var(--fs-accent-2))',
              }}
            />
          </div>
        </div>
      </div>
    </HoloSlabCard>
  );
});
