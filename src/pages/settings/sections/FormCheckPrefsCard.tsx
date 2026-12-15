import { Camera, Check, CheckCircle2, SwitchCamera, Volume2 } from 'lucide-react';
import { useState } from 'react';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import {
  type FormCheckPrefs,
  readFormCheckPrefs,
  saveFormCheckPrefs,
} from '../../../services/formCheck/prefs';
import type { VoiceMode } from '../../../services/formCheck/voice';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';
import { SettingsSectionHeader } from '../components/SettingsSectionHeader';
import { useSavedFlash } from '../hooks/useAutosave';
import '../settings.css';

const VOICE_MODE_OPTIONS: ReadonlyArray<{ value: VoiceMode; label: string }> = [
  { value: 'cue', label: 'ספירה והערות' },
  { value: 'count', label: 'רק ספירה' },
  { value: 'mute', label: 'בלי קול' },
];

const CAMERA_FACING_OPTIONS: ReadonlyArray<{ rear: boolean; label: string; hint: string }> = [
  { rear: false, label: 'מצלמה קדמית', hint: 'צילום עצמי' },
  { rear: true, label: 'מצלמה אחורית', hint: 'שותף אימון מצלם' },
];

/** Camera Form-Check Preferences — synced locally via readFormCheckPrefs / saveFormCheckPrefs */
export function FormCheckPrefsCard() {
  const [formCheckPrefs, setFormCheckPrefs] = useState<FormCheckPrefs>(() => readFormCheckPrefs());
  const { saved, flash } = useSavedFlash();

  const updateFormCheck = (patch: Partial<FormCheckPrefs>) => {
    const next: FormCheckPrefs = { ...formCheckPrefs, ...patch };
    setFormCheckPrefs(next);
    saveFormCheckPrefs(next);
    flash();
  };

  return (
    <div className="mb-5">
      <SettingsSectionHeader title="בדיקת טכניקה במצלמה" saved={saved} />
      <SettingsCard>
        {/* Intro strip — subtle brand-mint atmospheric header wash */}
        <div
          className="flex items-start gap-3 p-4"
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
        <div className="p-4">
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
          <fieldset
            className="settings-segmented-group grid grid-cols-3 gap-1 p-1"
            aria-label="משוב קולי בבדיקת טכניקה"
          >
            {VOICE_MODE_OPTIONS.map((opt) => {
              const active = formCheckPrefs.voice === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateFormCheck({ voice: opt.value })}
                  className="settings-segment-btn focus-ring"
                >
                  {opt.label}
                </button>
              );
            })}
          </fieldset>
        </div>

        <Divider />

        {/* Preferred camera tactile choice cards */}
        <div className="p-4">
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
          <fieldset
            className="settings-fieldset grid grid-cols-2 gap-2.5"
            aria-label="מצלמה מועדפת"
          >
            {CAMERA_FACING_OPTIONS.map((opt) => {
              const active = formCheckPrefs.rear === opt.rear;
              return (
                <button
                  key={opt.rear ? 'rear' : 'front'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updateFormCheck({ rear: opt.rear })}
                  className="settings-camera-card focus-ring"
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
                      <Check size={11} strokeWidth={3} aria-hidden="true" />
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
          </fieldset>
        </div>

        <Divider />

        {/* Auto-finish set toggle */}
        <SettingsRow
          icon={
            <CheckCircle2 size={15} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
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
  );
}
