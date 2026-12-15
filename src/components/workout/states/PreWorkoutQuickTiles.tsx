// PreWorkoutQuickTiles — 2x2 quick-start navigation tiles on PreWorkoutScreen.

import type React from 'react';
import { triggerHaptic } from '../../../utils/haptics';
import { QUICK_TILES } from './preWorkoutHelpers';

interface PreWorkoutQuickTilesProps {
  onNavigate: (to: string) => void;
}

export const PreWorkoutQuickTiles: React.FC<PreWorkoutQuickTilesProps> = ({ onNavigate }) => (
  <nav aria-label="גישה מהירה" className="grid grid-cols-2 gap-2.5">
    {QUICK_TILES.map(({ label, sub, to, Icon }) => (
      <button
        key={to}
        type="button"
        onClick={() => {
          triggerHaptic('light');
          onNavigate(to);
        }}
        className="focus-ring text-start px-3.5 py-3 rounded-2xl min-h-[62px] cursor-pointer flex items-center gap-3 transition-[transform,border-color] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 hover:border-[var(--fs-accent)]"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
        }}
      >
        <span
          className="size-9 rounded-xl flex items-center justify-center shrink-0"
          style={{
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-accent-text)',
          }}
          aria-hidden="true"
        >
          <Icon size={17} strokeWidth={2.1} />
        </span>
        <span className="min-w-0 flex flex-col">
          <span
            className="text-xs font-bold truncate"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
          >
            {label}
          </span>
          <span
            className="text-xs truncate"
            style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
          >
            {sub}
          </span>
        </span>
      </button>
    ))}
  </nav>
);
