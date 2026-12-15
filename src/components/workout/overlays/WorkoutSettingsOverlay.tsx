// WorkoutSettingsOverlay — Simplified Fresh Steel design
//
// User-requested scope (only these settings are surfaced, all wired to behavior):
//   General  : defaultWorkoutGoal · hapticsEnabled · keepAwake
//   Rest     : defaultRestTime · restTimerVibrate · restTimerSound
//   Audio    : soundEnabled · countdownBeepEnabled
//   Flow     : warmupPreference · cooldownPreference · waterReminder(+interval)
//   Advanced : curated in-workout toggles + app accessibility preferences

import { AnimatePresence } from 'framer-motion';
import { X as CloseIcon } from 'lucide-react';
import { memo, useCallback, useState } from 'react';
import { useSettings } from '../../../contexts/SettingsContext';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import type { WorkoutSettings } from '../../../types';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { DEFAULT_WORKOUT_SETTINGS } from '../hooks/useWorkoutSettings';
import { TabBar } from './SettingsPrimitives';
import { WorkoutSettingsTabPanel } from './WorkoutSettingsPanels';
import {
  SETTINGS_TABS,
  type SettingsTab,
  triggerSettingsHaptic as triggerHaptic,
} from './settingsConstants';

interface WorkoutSettingsOverlayProps {
  isOpen: boolean;
  settings: Partial<WorkoutSettings>;
  onClose: () => void;
  onUpdateSetting: (key: string, value: unknown) => void;
}

const WorkoutSettingsSheetBody = memo<{
  settings: Partial<WorkoutSettings>;
  onClose: () => void;
  onUpdateSetting: (key: string, value: unknown) => void;
}>(({ settings, onClose, onUpdateSetting }) => {
  // Mounted fresh inside ModalOverlay on each open, so activeTab naturally starts on 'general'.
  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const reduced = useReducedMotion();
  const { settings: appSettings, updateSettings, updateWorkoutSettings } = useSettings();

  const accessibility = appSettings.workoutSettings;
  const setAccessibility = useCallback(
    (key: 'reducedAnimations' | 'largeText' | 'highContrast', value: boolean) => {
      updateWorkoutSettings({ [key]: value });
      onUpdateSetting(key, value);
    },
    [updateWorkoutSettings, onUpdateSetting]
  );

  const handleToggleDarkMode = useCallback(
    (value: boolean) => {
      updateSettings({ darkMode: value });
    },
    [updateSettings]
  );

  const get = useCallback(
    <K extends keyof WorkoutSettings>(key: K): WorkoutSettings[K] | undefined => {
      const value = settings[key];
      return value !== undefined ? value : DEFAULT_WORKOUT_SETTINGS[key];
    },
    [settings]
  );

  return (
    <div
      style={{
        background: 'var(--fs-bg)',
        border: '1px solid var(--fs-edge)',
        borderBottom: 'none',
        borderRadius: '24px 24px 0 0',
        boxShadow: 'var(--shadow-deep)',
        maxHeight: '88dvh',
      }}
      className="w-full flex flex-col overflow-hidden"
    >
      {/* Drag handle — grab here to pull the sheet down and dismiss it. */}
      <div
        data-sheet-drag-handle
        className="flex justify-center pt-3 pb-2 shrink-0"
        style={{ touchAction: 'none', cursor: 'grab' }}
        aria-hidden="true"
      >
        <div
          style={{
            width: 40,
            height: 4,
            borderRadius: 2,
            background: 'var(--color-drag-handle)',
          }}
        />
      </div>

      {/* Navy masthead — title + close button. Also a drag handle; ModalOverlay
          excludes buttons from drag initiation so taps on close always fire. */}
      <div
        data-sheet-drag-handle
        className="flex items-center justify-between px-5 py-3 shrink-0"
        style={{
          background: 'var(--fs-panel)',
          touchAction: 'none',
        }}
      >
        <div className="text-start">
          <div
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              letterSpacing: '-0.01em',
              color: 'var(--fs-accent)',
              fontWeight: 700,
            }}
          >
            הגדרות
          </div>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: '-0.01em',
              color: 'var(--color-ink-on-dark)',
              lineHeight: 1,
              marginTop: 4,
            }}
          >
            אימון
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירה"
          className="focus-ring size-11 flex items-center justify-center rounded-xl border-0 cursor-pointer"
          style={{
            background: 'color-mix(in srgb, var(--color-ink-on-dark) 14%, transparent)',
            color: 'var(--color-ink-on-dark)',
          }}
        >
          <CloseIcon className="size-5" aria-hidden="true" />
        </button>
      </div>

      {/* Tab bar */}
      <div className="pt-3" style={{ background: 'var(--fs-bg)' }}>
        <TabBar tabs={SETTINGS_TABS} activeTab={activeTab} onTabChange={setActiveTab} />
      </div>

      {/* Body */}
      <div
        className="flex-1 overflow-y-auto overscroll-contain px-5"
        style={{
          background: 'var(--fs-bg)',
          paddingBottom: 'env(safe-area-inset-bottom, 24px)',
        }}
      >
        <AnimatePresence mode="wait">
          <WorkoutSettingsTabPanel
            key={activeTab}
            activeTab={activeTab}
            reduced={reduced}
            get={get}
            darkMode={appSettings.darkMode ?? false}
            onToggleDarkMode={handleToggleDarkMode}
            accessibility={accessibility}
            onSetAccessibility={setAccessibility}
            onUpdateSetting={onUpdateSetting}
          />
        </AnimatePresence>
        <div style={{ height: 32 }} />
      </div>
    </div>
  );
});
WorkoutSettingsSheetBody.displayName = 'WorkoutSettingsSheetBody';

const WorkoutSettingsOverlay = memo<WorkoutSettingsOverlayProps>(
  ({ isOpen, settings, onClose, onUpdateSetting }) => {
    const handleClose = useCallback(() => {
      triggerHaptic();
      onClose();
    }, [onClose]);

    return (
      <ModalOverlay
        isOpen={isOpen}
        onClose={handleClose}
        variant="bottomSheet"
        zLevel="ultra"
        backdropOpacity={50}
        blur="sm"
        trapFocus
        lockScroll
        closeOnBackdropClick
        closeOnEscape
        ariaLabel="הגדרות אימון"
      >
        <WorkoutSettingsSheetBody
          settings={settings}
          onClose={handleClose}
          onUpdateSetting={onUpdateSetting}
        />
      </ModalOverlay>
    );
  }
);

WorkoutSettingsOverlay.displayName = 'WorkoutSettingsOverlay';

export default WorkoutSettingsOverlay;
