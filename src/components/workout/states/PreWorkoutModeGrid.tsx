// PreWorkoutModeGrid — 4-tile workout mode switcher (Strength / Run / Ride / Walk).

import { Activity, Bike, Dumbbell, Footprints } from 'lucide-react';
import type React from 'react';
import { type LaunchMode, MODE_CONFIGS } from './preWorkoutHelpers';

interface PreWorkoutModeGridProps {
  mode: LaunchMode;
  onSelectMode: (nextMode: LaunchMode, event: React.MouseEvent<HTMLButtonElement>) => void;
}

export const PreWorkoutModeGrid: React.FC<PreWorkoutModeGridProps> = ({ mode, onSelectMode }) => (
  <div className="grid grid-cols-4 gap-2.5" role="radiogroup" aria-label="בחירת סוג אימון">
    {MODE_CONFIGS.map((cfg) => {
      const isActive = cfg.id === mode;
      const Icon =
        cfg.id === 'strength'
          ? Dumbbell
          : cfg.id === 'run'
            ? Footprints
            : cfg.id === 'ride'
              ? Bike
              : Activity;

      return (
        <button
          key={cfg.id}
          type="button"
          role="radio"
          aria-checked={isActive}
          data-atmo={cfg.tone}
          data-active={isActive ? 'true' : undefined}
          onClick={(e) => onSelectMode(cfg.id, e)}
          className="atmo-mode-tile focus-ring"
        >
          <Icon size={21} strokeWidth={1.9} aria-hidden="true" />
          <span>{cfg.label}</span>
        </button>
      );
    })}
  </div>
);
