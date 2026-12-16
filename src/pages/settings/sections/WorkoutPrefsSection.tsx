import { Bell, Dumbbell, Vibrate, Zap } from 'lucide-react';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import { type HapticsSupport, getHapticsSupport, haptics } from '../../../utils/haptics';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';
import { SettingsSectionHeader } from '../components/SettingsSectionHeader';
import '../settings.css';
import type { WorkoutPrefs } from '../types';
import { REST_TIME_OPTIONS } from '../types';
import { FormCheckPrefsCard } from './FormCheckPrefsCard';

const HAPTICS_SUPPORT_COPY: Record<HapticsSupport, string> = {
  native: 'משוב רטט פעיל באפליקציה בסיום סטים ובספירה לאחור של המנוחה.',
  web: 'משוב רטט פעיל במכשיר זה בסיום סטים ובספירה לאחור של המנוחה.',
  'ios-browser':
    'בדפדפן Safari באייפון ובאייפד אין תמיכה ברטט מהדפדפן. באפליקציה לאייפון ולאנדרואיד הרטט פועל כרגיל, וההגדרה מסתנכרנת בין המכשירים שלכם.',
  unsupported:
    'הדפדפן או המכשיר הנוכחי אינם תומכים ברטט. ההגדרה נשמרת ומסתנכרנת אוטומטית למכשירים תומכים.',
};

interface Props {
  workoutPrefs: WorkoutPrefs;
  /** Immediate autosave — every control here is a discrete choice. */
  commitWorkout: (p: WorkoutPrefs) => void;
  workoutSaved: boolean;
  /**
   * Render the "אימון" card label. False when rendered directly inside the
   * "אימון והתראות" SettingsGroup to avoid duplicate stacked headings.
   */
  showLabel?: boolean;
}

export function WorkoutPrefsSection({
  workoutPrefs,
  commitWorkout,
  workoutSaved,
  showLabel = true,
}: Props) {
  const hapticsSupport = getHapticsSupport();
  const hapticsSupportedHere = hapticsSupport === 'native' || hapticsSupport === 'web';

  const handleTestHaptics = () => {
    if (!workoutPrefs.hapticsEnabled || !hapticsSupportedHere) return;
    haptics.medium();
  };

  return (
    <>
      <div className="mb-5">
        {showLabel && <SettingsSectionHeader title="אימון" saved={workoutSaved} />}
        <SettingsCard>
          {/* Rest time pills */}
          <div className="p-4">
            <div className="flex items-center gap-3 mb-3">
              <IconBox>
                <Dumbbell size={15} aria-hidden="true" />
              </IconBox>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '15px',
                  fontWeight: 500,
                  color: 'var(--fs-ink)',
                }}
              >
                זמן מנוחה ברירת מחדל
              </span>
            </div>
            <fieldset
              className="settings-fieldset grid grid-cols-5 gap-1.5 sm:ps-11"
              aria-label="זמן מנוחה ברירת מחדל"
            >
              {REST_TIME_OPTIONS.map((opt) => {
                const active = workoutPrefs.defaultRestTime === opt.value;
                return (
                  <button
                    type="button"
                    key={opt.value}
                    aria-pressed={active}
                    onClick={() => commitWorkout({ ...workoutPrefs, defaultRestTime: opt.value })}
                    className="settings-choice-chip settings-choice-chip--rest focus-ring min-h-[44px] text-xs font-semibold whitespace-nowrap"
                  >
                    <span>
                      <span dir="ltr" className="kinetic-number">
                        {opt.num}
                      </span>{' '}
                      <span>{opt.unit}</span>
                    </span>
                  </button>
                );
              })}
            </fieldset>
          </div>

          <Divider />

          {/* Auto start rest */}
          <SettingsRow
            icon={<Bell size={15} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />}
            label="התחלה אוטומטית של טיימר"
            divider={true}
          >
            <SettingsToggle
              checked={workoutPrefs.autoStartRest}
              onChange={() =>
                commitWorkout({ ...workoutPrefs, autoStartRest: !workoutPrefs.autoStartRest })
              }
              label="התחלה אוטומטית"
            />
          </SettingsRow>

          {/* Haptics — Hebrew only, with honest platform guidance and test trigger */}
          <SettingsRow
            icon={<Zap size={15} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />}
            label="רטט"
            divider={false}
          >
            <SettingsToggle
              checked={workoutPrefs.hapticsEnabled}
              onChange={() =>
                commitWorkout({ ...workoutPrefs, hapticsEnabled: !workoutPrefs.hapticsEnabled })
              }
              label="רטט"
            />
          </SettingsRow>

          <div className="px-4 pb-4 flex flex-col gap-2.5">
            <p
              style={{
                margin: 0,
                fontFamily: 'var(--font-body)',
                fontSize: '13px',
                lineHeight: 1.5,
                color: 'var(--fs-muted)',
              }}
            >
              {HAPTICS_SUPPORT_COPY[hapticsSupport]}
            </p>
            {hapticsSupportedHere && (
              <div>
                <button
                  type="button"
                  onClick={handleTestHaptics}
                  disabled={!workoutPrefs.hapticsEnabled}
                  className="settings-secondary-chip-btn focus-ring"
                >
                  <Vibrate
                    size={15}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)' }}
                  />
                  בדיקת רטט
                </button>
              </div>
            )}
          </div>
        </SettingsCard>
      </div>

      <FormCheckPrefsCard />
    </>
  );
}
