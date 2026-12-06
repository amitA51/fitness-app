// WorkoutSettingsOverlay — Simplified Fresh Steel design
//
// User-requested scope (only these settings are surfaced, all wired to behavior):
//   General  : defaultWorkoutGoal · hapticsEnabled · keepAwake
//   Rest     : defaultRestTime · restTimerVibrate · restTimerSound
//   Audio    : soundEnabled · countdownBeepEnabled
//   Flow     : warmupPreference · cooldownPreference · waterReminder(+interval)
//   Advanced : a small curated set the rest of the app actually reads
//
// Everything else from the old overlay (themes, intensity meter, OLED, gym-mode,
// PR celebrations, supersets toggle, CSV export toggle, body-weight prompts…)
// has been removed because it was either UI-only or duplicated by global Settings.

import { AnimatePresence, m } from 'framer-motion';
import { X as CloseIcon } from 'lucide-react';
import { memo, useCallback, useEffect, useState } from 'react';
import { useSettings } from '../../../contexts/SettingsContext';
import type { WorkoutSettings } from '../../../types';
import { ModalOverlay } from '../../ui/ModalOverlay';
import { DEFAULT_WORKOUT_SETTINGS } from '../hooks/useWorkoutSettings';

import {
  ChipSelector,
  Divider,
  GoalSelector,
  RestTimeSelector,
  SETTINGS_TABS,
  SectionHeader,
  SliderSetting,
  TabBar,
  Toggle,
  triggerSettingsHaptic as triggerHaptic,
} from './SettingsPrimitives';
import type { SettingsTab } from './SettingsPrimitives';

// ============================================================
// TYPES
// ============================================================

interface WorkoutSettingsOverlayProps {
  isOpen: boolean;
  settings: Partial<WorkoutSettings>;
  onClose: () => void;
  onUpdateSetting: (key: string, value: unknown) => void;
}

// ============================================================
// MAIN COMPONENT
// ============================================================

const WorkoutSettingsOverlay = memo<WorkoutSettingsOverlayProps>(
  ({ isOpen, settings, onClose, onUpdateSetting }) => {
    const [activeTab, setActiveTab] = useState<SettingsTab>('general');

    // Dark mode is an app-level setting (toggles the `.dark` class on <html> via
    // SettingsContext), not a workout-scoped one — so it's wired straight to the
    // global settings store rather than through onUpdateSetting.
    const { settings: appSettings, updateSettings, updateWorkoutSettings } = useSettings();

    const handleClose = useCallback(() => {
      triggerHaptic();
      onClose();
    }, [onClose]);

    // The accessibility toggles are app-wide, not workout-scoped: SettingsContext
    // owns them (it is the single writer of the `appSettings` key and it toggles
    // the matching classes on <html>). Write them through the context like מצב
    // כהה above, and still notify the workout store so in-workout consumers
    // (useAccessibilitySettings) react in the same frame instead of waiting for
    // the value to come back down.
    const accessibility = appSettings.workoutSettings;
    const setAccessibility = useCallback(
      (key: 'reducedAnimations' | 'largeText' | 'highContrast', value: boolean) => {
        updateWorkoutSettings({ [key]: value });
        onUpdateSetting(key, value);
      },
      [updateWorkoutSettings, onUpdateSetting]
    );

    // Read a setting with a sensible default fallback so toggles never look
    // "stale" before the first localStorage write.
    const get = useCallback(
      <K extends keyof WorkoutSettings>(key: K): WorkoutSettings[K] | undefined => {
        const value = settings[key];
        return value !== undefined ? value : DEFAULT_WORKOUT_SETTINGS[key];
      },
      [settings]
    );

    useEffect(() => {
      if (isOpen) setActiveTab('general');
    }, [isOpen]);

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
        {/* Entry spring and drag-to-dismiss both come from ModalOverlay's
            bottomSheet variant. This sheet used to hand-roll them: a
            damping-28/stiffness-350 open (an unearned overshoot on a tap) and a
            drag with both constraints pinned at 0 plus dragElastic 0.4, which
            moved the sheet well under half as far as the finger. The custom
            full-bleed backdrop that used to sit here is gone too — ModalOverlay
            already renders the scrim and routes its click to onClose, which is
            `handleClose` so a backdrop dismiss still buzzes. */}
        <div
          style={{
            background: 'var(--fs-bg)',
            borderTop: '2px solid var(--fs-edge)',
            borderRadius: '24px 24px 0 0',
            boxShadow: '0 -12px 32px rgba(11,26,43,0.2)',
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

          {/* Navy masthead — title + close button. Also a drag handle: it is
              chrome, and the only control inside it is the close button, which
              ModalOverlay's handle check deliberately does not treat as a grab
              (a pointer-down on a button is a tap). */}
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
                  fontSize: 11,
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
              onClick={handleClose}
              aria-label="סגירה"
              className="focus-ring"
              style={{
                width: 44,
                height: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,255,255,0.12)',
                border: 'none',
                borderRadius: 12,
                color: 'var(--color-ink-on-dark)',
                cursor: 'pointer',
              }}
            >
              <CloseIcon className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* Tab bar */}
          <div className="pt-3" style={{ background: 'var(--fs-bg)' }}>
            <TabBar tabs={SETTINGS_TABS} activeTab={activeTab} onTabChange={setActiveTab} />
          </div>

          {/* Body */}
          <div
            className="flex-1 overflow-y-auto overscroll-contain px-5 pb-safe-bottom"
            style={{ background: 'var(--fs-bg)' }}
          >
            <AnimatePresence mode="wait">
              {/* ────── GENERAL ────── */}
              {activeTab === 'general' && (
                <m.div
                  key="general"
                  role="tabpanel"
                  id="workout-settings-panel-general"
                  aria-labelledby="workout-settings-tab-general"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.14 }}
                  className="py-2"
                >
                  <GoalSelector
                    value={(get('defaultWorkoutGoal') as string | undefined) || 'general'}
                    onChange={(v) => onUpdateSetting('defaultWorkoutGoal', v)}
                  />
                  <Divider />
                  <SectionHeader title="תצוגה" />
                  <Toggle
                    label="מצב כהה"
                    description="ערכת צבעים כהה לכל האפליקציה"
                    value={appSettings.darkMode ?? false}
                    onChange={(v) => updateSettings({ darkMode: v })}
                  />
                  <Divider />
                  <SectionHeader title="התנהגות" />
                  <Toggle
                    label="רטט"
                    description="משוב רטט בלחיצות ובסיום סט/מנוחה"
                    value={get('hapticsEnabled') ?? true}
                    onChange={(v) => onUpdateSetting('hapticsEnabled', v)}
                  />
                  <Toggle
                    label="השארת מסך דלוק"
                    description="מניעת כיבוי מסך באמצע אימון"
                    value={get('keepAwake') ?? true}
                    onChange={(v) => onUpdateSetting('keepAwake', v)}
                  />
                </m.div>
              )}

              {/* ────── REST ────── */}
              {activeTab === 'rest' && (
                <m.div
                  key="rest"
                  role="tabpanel"
                  id="workout-settings-panel-rest"
                  aria-labelledby="workout-settings-tab-rest"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.14 }}
                  className="py-2"
                >
                  <RestTimeSelector
                    value={get('defaultRestTime') ?? 90}
                    onChange={(v) => onUpdateSetting('defaultRestTime', v)}
                  />
                  <Divider />
                  <SectionHeader title="התראת סיום מנוחה" />
                  <Toggle
                    label="רטט בסיום מנוחה"
                    description="רטט כשהטיימר מסתיים"
                    value={get('restTimerVibrate') ?? true}
                    onChange={(v) => onUpdateSetting('restTimerVibrate', v)}
                  />
                  <Toggle
                    label="צליל בסיום מנוחה"
                    description="צליל התראה בסיום מנוחה"
                    value={get('restTimerSound') ?? true}
                    onChange={(v) => onUpdateSetting('restTimerSound', v)}
                  />
                  <Toggle
                    label="טיימר אוטומטי"
                    description="התחלת מנוחה אוטומטית אחרי סט"
                    value={get('autoStartRest') ?? true}
                    onChange={(v) => onUpdateSetting('autoStartRest', v)}
                  />
                  <Toggle
                    label="הוספת סטים אוטומטית"
                    description="הוספת סט חדש אוטומטית בסיום הסט האחרון. כבוי = מספר הסטים קבוע ומוסיפים ידנית"
                    value={get('autoAddSets') ?? false}
                    onChange={(v) => onUpdateSetting('autoAddSets', v)}
                  />
                </m.div>
              )}

              {/* ────── AUDIO ────── */}
              {activeTab === 'audio' && (
                <m.div
                  key="audio"
                  role="tabpanel"
                  id="workout-settings-panel-audio"
                  aria-labelledby="workout-settings-tab-audio"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.14 }}
                  className="py-2"
                >
                  <Toggle
                    label="צלילים מופעלים"
                    description="כיבוי כללי של כל אפקטי הסאונד באפליקציה"
                    value={get('soundEnabled') ?? true}
                    onChange={(v) => onUpdateSetting('soundEnabled', v)}
                  />
                  <Toggle
                    label="ביפים בספירה לאחור"
                    description="צלילי ביפ ב‎-‎10, 5, 3, 2, 1"
                    value={get('countdownBeepEnabled') ?? true}
                    onChange={(v) => onUpdateSetting('countdownBeepEnabled', v)}
                  />
                </m.div>
              )}

              {/* ────── FLOW (warmup/cooldown/water) ────── */}
              {activeTab === 'flow' && (
                <m.div
                  key="flow"
                  role="tabpanel"
                  id="workout-settings-panel-flow"
                  aria-labelledby="workout-settings-tab-flow"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.14 }}
                  className="py-2"
                >
                  <SectionHeader title="חימום וצינון" />
                  <ChipSelector
                    label="הצגת הנחיות חימום"
                    options={[
                      { value: 'always', label: 'תמיד' },
                      { value: 'ask', label: 'לשאול' },
                      { value: 'never', label: 'אף פעם' },
                    ]}
                    value={(get('warmupPreference') as string | undefined) || 'ask'}
                    onChange={(v) => onUpdateSetting('warmupPreference', v)}
                  />
                  <ChipSelector
                    label="הצגת הנחיות צינון"
                    options={[
                      { value: 'always', label: 'תמיד' },
                      { value: 'ask', label: 'לשאול' },
                      { value: 'never', label: 'אף פעם' },
                    ]}
                    value={(get('cooldownPreference') as string | undefined) || 'ask'}
                    onChange={(v) => onUpdateSetting('cooldownPreference', v)}
                  />
                  <Divider />
                  <SectionHeader title="תזכורות שתייה" />
                  <Toggle
                    label="תזכורת לשתות מים"
                    description="הודעה תקופתית במהלך אימון"
                    value={get('waterReminderEnabled') ?? false}
                    onChange={(v) => onUpdateSetting('waterReminderEnabled', v)}
                  />
                  {get('waterReminderEnabled') && (
                    <SliderSetting
                      label="כל כמה דקות"
                      value={get('waterReminderInterval') ?? 15}
                      min={5}
                      max={60}
                      step={5}
                      unit=" דקות"
                      onChange={(v) => onUpdateSetting('waterReminderInterval', v)}
                    />
                  )}
                </m.div>
              )}

              {/* ────── ADVANCED ────── */}
              {activeTab === 'advanced' && (
                <m.div
                  key="advanced"
                  role="tabpanel"
                  id="workout-settings-panel-advanced"
                  aria-labelledby="workout-settings-tab-advanced"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.14 }}
                  className="py-2"
                >
                  <div
                    style={{
                      padding: 14,
                      marginBottom: 8,
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--fs-surface-2)',
                      borderInlineStart: '3px solid var(--fs-accent)',
                    }}
                  >
                    <p
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 12,
                        color: 'var(--fs-muted)',
                        lineHeight: 1.5,
                        margin: 0,
                      }}
                    >
                      הגדרות מתקדמות עבור משתמשים מנוסים. כולן משפיעות על התנהגות האימון בזמן אמת.
                    </p>
                  </div>

                  <SectionHeader title="תצוגת נתונים" />
                  <Toggle
                    label="ערכים מאימון קודם"
                    description="הצגת משקל וחזרות מהאימון האחרון כרמז"
                    value={get('showGhostValues') ?? true}
                    onChange={(v) => onUpdateSetting('showGhostValues', v)}
                  />
                  <Toggle
                    label="תצוגה מקדימה של נפח"
                    description="הצגת נפח צפוי בכל סט"
                    value={get('showVolumePreview') ?? true}
                    onChange={(v) => onUpdateSetting('showVolumePreview', v)}
                  />
                  <Toggle
                    label="כפתורי משקל מהירים"
                    description="הצגת +/- לשינוי משקל מהיר"
                    value={get('enableQuickWeightButtons') ?? true}
                    onChange={(v) => onUpdateSetting('enableQuickWeightButtons', v)}
                  />
                  <Toggle
                    label="כפתורי חזרות מהירים"
                    description="הצגת +/- לשינוי חזרות מהיר"
                    value={get('enableQuickRepsButtons') ?? true}
                    onChange={(v) => onUpdateSetting('enableQuickRepsButtons', v)}
                  />
                  <Divider />

                  <SectionHeader title="התקדמות אוטומטית" />
                  <Toggle
                    label="הגדלה אוטומטית של משקל"
                    description="להציע להעלות משקל בהתקדמות עקבית"
                    value={get('autoIncrementWeight') ?? false}
                    onChange={(v) => onUpdateSetting('autoIncrementWeight', v)}
                  />
                  {get('autoIncrementWeight') && (
                    <SliderSetting
                      label="כמות הגדלה"
                      value={get('weightIncrementAmount') ?? 2.5}
                      min={0.5}
                      max={10}
                      step={0.5}
                      unit=" ק״ג"
                      onChange={(v) => onUpdateSetting('weightIncrementAmount', v)}
                    />
                  )}
                  <Divider />

                  <SectionHeader title="נגישות" />
                  <Toggle
                    label="הפחתת אנימציות"
                    description="פחות תנועה לחוויה רגועה יותר"
                    value={accessibility.reducedAnimations ?? false}
                    onChange={(v) => setAccessibility('reducedAnimations', v)}
                  />
                  <Toggle
                    label="טקסט גדול"
                    description="הגדלת גודל הפונט ב‎-‎15%"
                    value={accessibility.largeText ?? false}
                    onChange={(v) => setAccessibility('largeText', v)}
                  />
                  <Toggle
                    label="ניגודיות גבוהה"
                    description="הגברת ניגודיות צבעים"
                    value={accessibility.highContrast ?? false}
                    onChange={(v) => setAccessibility('highContrast', v)}
                  />
                </m.div>
              )}
            </AnimatePresence>
            <div style={{ height: 32 }} />
          </div>
        </div>

        <style>{`
                .hide-scrollbar::-webkit-scrollbar { display: none; }
                .hide-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
                .pb-safe-bottom { padding-bottom: env(safe-area-inset-bottom, 24px); }
            `}</style>
      </ModalOverlay>
    );
  }
);

WorkoutSettingsOverlay.displayName = 'WorkoutSettingsOverlay';

export default WorkoutSettingsOverlay;
