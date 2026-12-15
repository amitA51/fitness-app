// WorkoutSettingsPanels — cohesive per-tab panel components for WorkoutSettingsOverlay.

import { m } from 'framer-motion';
import type React from 'react';
import { memo } from 'react';
import type { WorkoutSettings } from '../../../types';
import {
  ChipSelector,
  Divider,
  GoalSelector,
  RestTimeSelector,
  SectionHeader,
  SliderSetting,
  Toggle,
} from './SettingsPrimitives';
import { GUIDED_PREF_OPTIONS, type SettingsTab } from './settingsConstants';

export type SettingGetter = <K extends keyof WorkoutSettings>(
  key: K
) => WorkoutSettings[K] | undefined;

export interface SettingsPanelProps {
  activeTab: SettingsTab;
  reduced: boolean;
  get: SettingGetter;
  darkMode: boolean;
  onToggleDarkMode: (v: boolean) => void;
  accessibility: {
    reducedAnimations?: boolean;
    largeText?: boolean;
    highContrast?: boolean;
  };
  onSetAccessibility: (key: 'reducedAnimations' | 'largeText' | 'highContrast', v: boolean) => void;
  onUpdateSetting: (key: string, value: unknown) => void;
}

const advancedNoticeStyle: React.CSSProperties = {
  padding: 14,
  marginBottom: 8,
  background: 'var(--fs-surface)',
  border: '1px solid color-mix(in srgb, var(--fs-accent) 36%, var(--color-border))',
  borderRadius: 'var(--radius-md)',
};

const PanelWrapper = memo<{
  tabId: SettingsTab;
  reduced: boolean;
  children: React.ReactNode;
}>(({ tabId, reduced, children }) => (
  <m.div
    key={tabId}
    role="tabpanel"
    id={`workout-settings-panel-${tabId}`}
    aria-labelledby={`workout-settings-tab-${tabId}`}
    initial={reduced ? { opacity: 1 } : { opacity: 0, transform: 'translateY(8px)' }}
    animate={{ opacity: 1, transform: 'translateY(0px)' }}
    exit={reduced ? { opacity: 0 } : { opacity: 0, transform: 'translateY(-8px)' }}
    transition={{ duration: reduced ? 0 : 0.14 }}
    className="py-2"
  >
    {children}
  </m.div>
));
PanelWrapper.displayName = 'PanelWrapper';

const GeneralSettingsPanel = memo<{
  reduced: boolean;
  get: SettingGetter;
  darkMode: boolean;
  onToggleDarkMode: (v: boolean) => void;
  onUpdateSetting: (key: string, value: unknown) => void;
}>(({ reduced, get, darkMode, onToggleDarkMode, onUpdateSetting }) => (
  <PanelWrapper tabId="general" reduced={reduced}>
    <GoalSelector
      value={(get('defaultWorkoutGoal') as string | undefined) || 'general'}
      onChange={(v) => onUpdateSetting('defaultWorkoutGoal', v)}
    />
    <Divider />
    <SectionHeader title="תצוגה" />
    <Toggle
      label="מצב כהה"
      description="ערכת צבעים כהה לכל האפליקציה"
      value={darkMode}
      onChange={onToggleDarkMode}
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
  </PanelWrapper>
));
GeneralSettingsPanel.displayName = 'GeneralSettingsPanel';

const RestSettingsPanel = memo<{
  reduced: boolean;
  get: SettingGetter;
  onUpdateSetting: (key: string, value: unknown) => void;
}>(({ reduced, get, onUpdateSetting }) => (
  <PanelWrapper tabId="rest" reduced={reduced}>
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
  </PanelWrapper>
));
RestSettingsPanel.displayName = 'RestSettingsPanel';

const AudioSettingsPanel = memo<{
  reduced: boolean;
  get: SettingGetter;
  onUpdateSetting: (key: string, value: unknown) => void;
}>(({ reduced, get, onUpdateSetting }) => (
  <PanelWrapper tabId="audio" reduced={reduced}>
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
  </PanelWrapper>
));
AudioSettingsPanel.displayName = 'AudioSettingsPanel';

const FlowSettingsPanel = memo<{
  reduced: boolean;
  get: SettingGetter;
  onUpdateSetting: (key: string, value: unknown) => void;
}>(({ reduced, get, onUpdateSetting }) => (
  <PanelWrapper tabId="flow" reduced={reduced}>
    <SectionHeader title="חימום וצינון" />
    <ChipSelector
      label="הצגת הנחיות חימום"
      options={GUIDED_PREF_OPTIONS}
      value={(get('warmupPreference') as string | undefined) || 'ask'}
      onChange={(v) => onUpdateSetting('warmupPreference', v)}
    />
    <ChipSelector
      label="הצגת הנחיות צינון"
      options={GUIDED_PREF_OPTIONS}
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
  </PanelWrapper>
));
FlowSettingsPanel.displayName = 'FlowSettingsPanel';

const AdvancedSettingsPanel = memo<{
  reduced: boolean;
  get: SettingGetter;
  accessibility: SettingsPanelProps['accessibility'];
  onSetAccessibility: SettingsPanelProps['onSetAccessibility'];
  onUpdateSetting: (key: string, value: unknown) => void;
}>(({ reduced, get, accessibility, onSetAccessibility, onUpdateSetting }) => (
  <PanelWrapper tabId="advanced" reduced={reduced}>
    <div style={advancedNoticeStyle}>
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
      onChange={(v) => onSetAccessibility('reducedAnimations', v)}
    />
    <Toggle
      label="טקסט גדול"
      description="הגדלת גודל הפונט ב‎-‎15%"
      value={accessibility.largeText ?? false}
      onChange={(v) => onSetAccessibility('largeText', v)}
    />
    <Toggle
      label="ניגודיות גבוהה"
      description="הגברת ניגודיות צבעים"
      value={accessibility.highContrast ?? false}
      onChange={(v) => onSetAccessibility('highContrast', v)}
    />
  </PanelWrapper>
));
AdvancedSettingsPanel.displayName = 'AdvancedSettingsPanel';

export const WorkoutSettingsTabPanel = memo<SettingsPanelProps>(
  ({
    activeTab,
    reduced,
    get,
    darkMode,
    onToggleDarkMode,
    accessibility,
    onSetAccessibility,
    onUpdateSetting,
  }) => {
    switch (activeTab) {
      case 'general':
        return (
          <GeneralSettingsPanel
            reduced={reduced}
            get={get}
            darkMode={darkMode}
            onToggleDarkMode={onToggleDarkMode}
            onUpdateSetting={onUpdateSetting}
          />
        );
      case 'rest':
        return <RestSettingsPanel reduced={reduced} get={get} onUpdateSetting={onUpdateSetting} />;
      case 'audio':
        return <AudioSettingsPanel reduced={reduced} get={get} onUpdateSetting={onUpdateSetting} />;
      case 'flow':
        return <FlowSettingsPanel reduced={reduced} get={get} onUpdateSetting={onUpdateSetting} />;
      case 'advanced':
        return (
          <AdvancedSettingsPanel
            reduced={reduced}
            get={get}
            accessibility={accessibility}
            onSetAccessibility={onSetAccessibility}
            onUpdateSetting={onUpdateSetting}
          />
        );
    }
  }
);
WorkoutSettingsTabPanel.displayName = 'WorkoutSettingsTabPanel';
