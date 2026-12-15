import {
  Bell,
  Camera,
  Check,
  CheckCircle2,
  Dumbbell,
  SwitchCamera,
  Vibrate,
  Volume2,
  Zap,
} from 'lucide-react';
import { useState } from 'react';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import {
  type FormCheckPrefs,
  readFormCheckPrefs,
  saveFormCheckPrefs,
} from '../../../services/formCheck/prefs';
import type { VoiceMode } from '../../../services/formCheck/voice';
import { type HapticsSupport, getHapticsSupport, haptics } from '../../../utils/haptics';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';
import { SavedIndicator } from '../components/SavedIndicator';
import { useSavedFlash } from '../hooks/useAutosave';
import type { WorkoutPrefs } from '../types';
import { REST_TIME_OPTIONS } from '../types';

const HAPTICS_SUPPORT_COPY: Record<HapticsSupport, string> = {
  native: 'משוב רטט פעיל באפליקציה בסיום סטים ובספירה לאחור של המנוחה.',
  web: 'משוב רטט פעיל במכשיר זה בסיום סטים ובספירה לאחור של המנוחה.',
  'ios-browser':
    'בדפדפן Safari באייפון ובאייפד אין תמיכה ברטט מהדפדפן. באפליקציה לאייפון ולאנדרואיד הרטט פועל כרגיל, וההגדרה מסתנכרנת בין המכשירים שלכם.',
  unsupported:
    'הדפדפן או המכשיר הנוכחי אינם תומכים ברטט. ההגדרה נשמרת ומסתנכרנת אוטומטית למכשירים תומכים.',
};

const VOICE_MODE_OPTIONS: ReadonlyArray<{ value: VoiceMode; label: string }> = [
  { value: 'cue', label: 'ספירה והערות' },
  { value: 'count', label: 'רק ספירה' },
  { value: 'mute', label: 'בלי קול' },
];

const CAMERA_FACING_OPTIONS: ReadonlyArray<{ rear: boolean; label: string; hint: string }> = [
  { rear: false, label: 'מצלמה קדמית', hint: 'צילום עצמי' },
  { rear: true, label: 'מצלמה אחורית', hint: 'שותף אימון מצלם' },
];

interface Props {
  workoutPrefs: WorkoutPrefs;
  /** Immediate autosave — every control here is a discrete choice. */
  commitWorkout: (p: WorkoutPrefs) => void;
  workoutSaved: boolean;
}

export function WorkoutPrefsSection({ workoutPrefs, commitWorkout, workoutSaved }: Props) {
  const hapticsSupport = getHapticsSupport();
  const hapticsSupportedHere = hapticsSupport === 'native' || hapticsSupport === 'web';
  const [formCheckPrefs, setFormCheckPrefs] = useState<FormCheckPrefs>(() => readFormCheckPrefs());
  const { saved: formCheckSaved, flash: flashFormCheckSaved } = useSavedFlash();

  const updateFormCheck = (patch: Partial<FormCheckPrefs>) => {
    const next: FormCheckPrefs = { ...formCheckPrefs, ...patch };
    setFormCheckPrefs(next);
    saveFormCheckPrefs(next);
    flashFormCheckSaved();
  };

  const handleTestHaptics = () => {
    if (!workoutPrefs.hapticsEnabled || !hapticsSupportedHere) return;
    haptics.medium();
  };

  return (
    <>
      <div className="mb-5">
        <SectionLabel trailing={<SavedIndicator saved={workoutSaved} />}>אימון</SectionLabel>
        <SettingsCard>
          {/* Rest time pills */}
          <div className="px-4 py-4">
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
            <div
              className="flex flex-wrap gap-2 sm:ps-11"
              role="group"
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
                    className={`focus-ring active:scale-[0.97] motion-reduce:active:scale-100 transition-[background-color,color,border-color,transform] duration-150 ${
                      active ? '' : 'hover:bg-[var(--fs-overlay-hover)]'
                    }`}
                    style={{
                      minHeight: '44px',
                      minWidth: '58px',
                      padding: '8px 14px',
                      fontFamily: 'var(--font-body)',
                      fontSize: '13.5px',
                      fontWeight: 600,
                      fontVariantNumeric: 'tabular-nums',
                      borderRadius: 12,
                      cursor: 'pointer',
                      border: active
                        ? '1px solid var(--fs-edge)'
                        : '1px solid var(--color-border-strong)',
                      boxShadow: active ? 'var(--nav-pill-shadow)' : undefined,
                      ...(active
                        ? { background: 'var(--nav-pill-bg)', color: 'var(--nav-pill-text)' }
                        : { background: 'transparent', color: 'var(--fs-ink)' }),
                    }}
                  >
                    <span className="kinetic-number" dir="ltr">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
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
                  className="inline-flex items-center gap-2 px-3.5 rounded-xl transition-[background-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100 focus-ring disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{
                    minHeight: 44,
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border-strong)',
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-body)',
                    fontSize: '13px',
                    fontWeight: 600,
                    cursor: workoutPrefs.hapticsEnabled ? 'pointer' : 'not-allowed',
                  }}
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

      {/* Camera Form-Check Preferences — synced locally via readFormCheckPrefs / saveFormCheckPrefs */}
      <div className="mb-5">
        <SectionLabel trailing={<SavedIndicator saved={formCheckSaved} />}>
          בדיקת טכניקה במצלמה
        </SectionLabel>
        <SettingsCard>
          {/* Intro strip — subtle brand-mint atmospheric header wash */}
          <div
            className="flex items-start gap-3 px-4 py-4"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 7%, transparent)',
              borderBottom: '1px solid var(--color-border)',
            }}
          >
            <IconBox tone="accent">
              <Camera size={16} aria-hidden="true" />
            </IconBox>
            <div className="min-w-0 flex-1">
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-body)',
                  fontSize: '15px',
                  fontWeight: 700,
                  color: 'var(--fs-ink)',
                  lineHeight: 1.3,
                }}
              >
                העדפות מצלמה ומשוב קולי
              </p>
              <p
                style={{
                  margin: '4px 0 0',
                  fontFamily: 'var(--font-body)',
                  fontSize: '13px',
                  lineHeight: 1.5,
                  color: 'var(--fs-muted)',
                }}
              >
                נשמרות מקומית במכשיר ומופעלות אוטומטית בפתיחת בדיקת התנועה מהמצלמה במהלך אימון.
              </p>
            </div>
          </div>

          {/* Voice mode segmented control */}
          <div className="px-4 py-4">
            <div className="flex items-center gap-3 mb-3">
              <IconBox>
                <Volume2 size={15} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
              </IconBox>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '15px',
                  fontWeight: 500,
                  color: 'var(--fs-ink)',
                }}
              >
                משוב קולי בזמן הסט
              </span>
            </div>
            <div
              className="grid grid-cols-3 gap-1 p-1"
              role="group"
              aria-label="משוב קולי בבדיקת טכניקה"
              style={{
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                borderRadius: 14,
              }}
            >
              {VOICE_MODE_OPTIONS.map((opt) => {
                const active = formCheckPrefs.voice === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFormCheck({ voice: opt.value })}
                    className={`focus-ring whitespace-nowrap active:scale-[0.97] motion-reduce:active:scale-100 transition-[background-color,color,box-shadow,transform] duration-150 ${
                      active ? '' : 'hover:bg-[var(--fs-overlay-hover)]'
                    }`}
                    style={{
                      minHeight: '44px',
                      padding: '8px 8px',
                      fontFamily: 'var(--font-body)',
                      fontSize: '13px',
                      fontWeight: active ? 700 : 600,
                      borderRadius: 10,
                      cursor: 'pointer',
                      border: active ? '1px solid var(--fs-edge)' : '1px solid transparent',
                      boxShadow: active ? 'var(--nav-pill-shadow)' : undefined,
                      ...(active
                        ? { background: 'var(--nav-pill-bg)', color: 'var(--nav-pill-text)' }
                        : { background: 'transparent', color: 'var(--fs-ink)' }),
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <Divider />

          {/* Preferred camera tactile choice cards */}
          <div className="px-4 py-4">
            <div className="flex items-center gap-3 mb-3">
              <IconBox>
                <SwitchCamera
                  size={15}
                  aria-hidden="true"
                  style={{ color: 'var(--fs-accent-text)' }}
                />
              </IconBox>
              <span
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: '15px',
                  fontWeight: 500,
                  color: 'var(--fs-ink)',
                }}
              >
                מצלמה מועדפת
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2.5" role="group" aria-label="מצלמה מועדפת">
              {CAMERA_FACING_OPTIONS.map((opt) => {
                const active = formCheckPrefs.rear === opt.rear;
                return (
                  <button
                    key={opt.rear ? 'rear' : 'front'}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFormCheck({ rear: opt.rear })}
                    className={`relative focus-ring flex flex-col items-start justify-center gap-0.5 text-start active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,color,border-color,box-shadow,transform] duration-150 ${
                      active ? '' : 'hover:bg-[var(--fs-overlay-hover)]'
                    }`}
                    style={{
                      minHeight: '62px',
                      padding: '10px 14px',
                      fontFamily: 'var(--font-body)',
                      borderRadius: 14,
                      cursor: 'pointer',
                      border: active
                        ? '1.5px solid var(--fs-edge)'
                        : '1px solid var(--color-border-strong)',
                      boxShadow: active ? 'var(--nav-pill-shadow)' : undefined,
                      ...(active
                        ? { background: 'var(--nav-pill-bg)', color: 'var(--nav-pill-text)' }
                        : {
                            background:
                              'color-mix(in srgb, var(--fs-surface-2) 50%, var(--fs-surface))',
                            color: 'var(--fs-ink)',
                          }),
                    }}
                  >
                    {active && (
                      <span
                        aria-hidden="true"
                        className="inline-flex items-center justify-center rounded-full"
                        style={{
                          position: 'absolute',
                          top: 8,
                          insetInlineEnd: 8,
                          width: 18,
                          height: 18,
                          background: 'color-mix(in srgb, var(--nav-pill-text) 16%, transparent)',
                          color: 'var(--nav-pill-text)',
                        }}
                      >
                        <Check size={11} strokeWidth={3} />
                      </span>
                    )}
                    <span
                      className="pe-5"
                      style={{ fontSize: '14px', fontWeight: 700, lineHeight: 1.25 }}
                    >
                      {opt.label}
                    </span>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 500,
                        lineHeight: 1.35,
                        opacity: active ? 0.9 : 1,
                        color: active ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                      }}
                    >
                      {opt.hint}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <Divider />

          {/* Auto-finish set toggle */}
          <SettingsRow
            icon={
              <CheckCircle2
                size={15}
                aria-hidden="true"
                style={{ color: 'var(--fs-accent-text)' }}
              />
            }
            label="סיום סט אוטומטי"
            divider={false}
          >
            <SettingsToggle
              checked={formCheckPrefs.autoFinish}
              onChange={() => updateFormCheck({ autoFinish: !formCheckPrefs.autoFinish })}
              label="סיום סט אוטומטי"
            />
          </SettingsRow>
          <div className="px-4 pb-4 -mt-1">
            <p
              style={{
                margin: 0,
                fontFamily: 'var(--font-body)',
                fontSize: '13px',
                lineHeight: 1.55,
                color: 'var(--fs-muted)',
              }}
            >
              כשהמצלמה מזהה שהסט הסתיים, הסט נשמר וטיימר המנוחה מתחיל אוטומטית בלי צורך בלחיצה.
            </p>
          </div>
        </SettingsCard>
      </div>
    </>
  );
}
