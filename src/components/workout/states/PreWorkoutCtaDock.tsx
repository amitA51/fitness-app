// PreWorkoutCtaDock — pinned high-contrast primary launch CTA dock.

import { Play } from 'lucide-react';
import type React from 'react';
import type { WorkoutTemplate } from '../../../types';
import { UNIT_KM, formatKm } from '../../../utils/cardio/format';
import type { LaunchMode, ModeConfig } from './preWorkoutHelpers';

interface PreWorkoutCtaDockProps {
  oledMode: boolean;
  mode: LaunchMode;
  modeCfg: ModeConfig;
  activeTemplate: WorkoutTemplate | null;
  currentKm: number;
  onLaunch: () => void;
}

export const PreWorkoutCtaDock: React.FC<PreWorkoutCtaDockProps> = ({
  oledMode,
  mode,
  modeCfg,
  activeTemplate,
  currentKm,
  onLaunch,
}) => (
  <div
    className="relative z-20 flex-shrink-0 w-full px-4 pt-3"
    style={{
      background: oledMode ? '#000000' : 'var(--fs-bg)',
      borderTop: '0.5px solid var(--color-separator)',
      paddingBottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
    }}
  >
    <div className="w-full max-w-[480px] lg:max-w-5xl mx-auto lg:px-4 flex justify-center">
      <button
        type="button"
        onClick={onLaunch}
        className="atmo-primary-cta focus-ring whitespace-nowrap lg:max-w-[440px]"
      >
        <Play size={17} fill="currentColor" aria-hidden="true" className="shrink-0" />
        <span className="truncate">
          {mode === 'strength' ? (
            activeTemplate ? (
              `התחלת ${activeTemplate.name}`
            ) : (
              'התחלת אימון חופשי'
            )
          ) : (
            <>
              {modeCfg.ctaVerb} ·{' '}
              <span dir="ltr" className="kinetic-number">
                {formatKm(currentKm)}
              </span>{' '}
              {UNIT_KM}
            </>
          )}
        </span>
      </button>
    </div>
  </div>
);
