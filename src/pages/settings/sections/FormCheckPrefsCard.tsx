import {
  Camera,
  Check,
  CheckCircle2,
  Crosshair,
  RotateCcw,
  SlidersHorizontal,
  SwitchCamera,
  Timer,
  Volume2,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import {
  clearPersonalCalibration,
  readAllCalibrations,
} from '../../../services/formCheck/personalCalibration';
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

const CAPTION_STYLE = {
  margin: 0,
  fontFamily: 'var(--font-body)',
  fontSize: '13px',
  lineHeight: 1.55,
  color: 'var(--fs-muted)',
} as const;

const ACCENT_ICON_STYLE = { color: 'var(--fs-accent-text)' } as const;

function FormCheckToggleRow({
  icon,
  label,
  ariaLabel,
  description,
  checked,
  onChange,
}: {
  icon: ReactNode;
  label: ReactNode;
  ariaLabel?: string;
  description: string;
  checked: boolean;
  onChange: () => void;
}) {
  const toggleLabel = ariaLabel ?? (typeof label === 'string' ? label : '');
  return (
    <>
      <SettingsRow icon={icon} label={label} divider={false}>
        <SettingsToggle checked={checked} onChange={onChange} label={toggleLabel} />
      </SettingsRow>
      <div className="px-4 pb-4 -mt-1">
        <p style={CAPTION_STYLE}>{description}</p>
      </div>
    </>
  );
}

function VoiceAndCameraControls({
  voice,
  rear,
  onChangeVoice,
  onChangeRear,
}: {
  voice: VoiceMode;
  rear: boolean;
  onChangeVoice: (next: VoiceMode) => void;
  onChangeRear: (next: boolean) => void;
}) {
  return (
    <>
      {/* Voice mode segmented control */}
      <div className="p-4">
        <div className="flex items-center gap-3 mb-3">
          <IconBox>
            <Volume2 size={15} aria-hidden="true" style={ACCENT_ICON_STYLE} />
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
            const active = voice === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeVoice(opt.value)}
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
            <SwitchCamera size={15} aria-hidden="true" style={ACCENT_ICON_STYLE} />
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
        <fieldset className="settings-fieldset grid grid-cols-2 gap-2.5" aria-label="מצלמה מועדפת">
          {CAMERA_FACING_OPTIONS.map((opt) => {
            const active = rear === opt.rear;
            return (
              <button
                key={opt.rear ? 'rear' : 'front'}
                type="button"
                aria-pressed={active}
                onClick={() => onChangeRear(opt.rear)}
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
    </>
  );
}

function PersonalCalibrationRow({
  calibratedCount,
  onReset,
}: {
  calibratedCount: number;
  onReset: () => void;
}) {
  return (
    <>
      <SettingsRow
        icon={<SlidersHorizontal size={15} aria-hidden="true" style={ACCENT_ICON_STYLE} />}
        label={
          calibratedCount > 0
            ? `כיול אישי: ${calibratedCount === 1 ? 'תרגיל אחד' : `${calibratedCount} תרגילים`}`
            : 'כיול אישי'
        }
        divider={false}
      >
        {calibratedCount > 0 ? (
          <button
            type="button"
            onClick={onReset}
            aria-label="איפוס כיול אישי"
            className="settings-secondary-chip-btn focus-ring min-h-[44px]"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>איפוס</span>
          </button>
        ) : null}
      </SettingsRow>
      <div className="px-4 pb-4 -mt-1">
        <p style={CAPTION_STYLE}>
          {calibratedCount > 0
            ? 'טווח התנועה והקצב מותאמים אישית לפי סטים נקיים שנמדדו במכשיר.'
            : 'יישמר אוטומטית אחרי סט נקי'}
        </p>
      </div>
    </>
  );
}

/** Camera Form-Check Preferences — synced locally via readFormCheckPrefs / saveFormCheckPrefs */
export function FormCheckPrefsCard() {
  const [formCheckPrefs, setFormCheckPrefs] = useState<FormCheckPrefs>(() => readFormCheckPrefs());
  const [calibratedCount, setCalibratedCount] = useState<number>(
    () => Object.keys(readAllCalibrations()).length
  );
  const { saved, flash } = useSavedFlash();

  const updateFormCheck = (patch: Partial<FormCheckPrefs>) => {
    const next: FormCheckPrefs = { ...formCheckPrefs, ...patch };
    setFormCheckPrefs(next);
    saveFormCheckPrefs(next);
    flash();
  };

  const handleResetCalibration = () => {
    clearPersonalCalibration();
    setCalibratedCount(0);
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

        <VoiceAndCameraControls
          voice={formCheckPrefs.voice}
          rear={formCheckPrefs.rear}
          onChangeVoice={(voice) => updateFormCheck({ voice })}
          onChangeRear={(rear) => updateFormCheck({ rear })}
        />

        <Divider />

        <FormCheckToggleRow
          icon={<CheckCircle2 size={15} aria-hidden="true" style={ACCENT_ICON_STYLE} />}
          label="סיום סט אוטומטי"
          description="כשהמצלמה מזהה שהסט הסתיים, הסט נשמר וטיימר המנוחה מתחיל אוטומטית בלי צורך בלחיצה."
          checked={formCheckPrefs.autoFinish}
          onChange={() => updateFormCheck({ autoFinish: !formCheckPrefs.autoFinish })}
        />

        <Divider />

        <FormCheckToggleRow
          icon={<Crosshair size={15} aria-hidden="true" style={ACCENT_ICON_STYLE} />}
          label="מצב דיוק גבוה (זיהוי משופר עם משקולות)"
          description="מפעיל את המודל המלא לדיוק מרבי בזיהוי מפרקים. כיבוי עובר למצב מהיר יותר למכשירים ישנים."
          checked={formCheckPrefs.poseQuality === 'accurate'}
          onChange={() =>
            updateFormCheck({
              poseQuality: formCheckPrefs.poseQuality === 'accurate' ? 'fast' : 'accurate',
            })
          }
        />

        <Divider />

        <FormCheckToggleRow
          icon={<Timer size={15} aria-hidden="true" style={ACCENT_ICON_STYLE} />}
          label={
            <>
              התחלה אוטומטית (
              <span dir="ltr" className="kinetic-number">
                3–2–1
              </span>
              )
            </>
          }
          ariaLabel="התחלה אוטומטית (3–2–1)"
          description="ממתין למיקום יציב במסגרת וסופר לאחור בקול לפני תחילת ספירת החזרות."
          checked={formCheckPrefs.handsFree}
          onChange={() => updateFormCheck({ handsFree: !formCheckPrefs.handsFree })}
        />

        <Divider />

        <PersonalCalibrationRow
          calibratedCount={calibratedCount}
          onReset={handleResetCalibration}
        />
      </SettingsCard>
    </div>
  );
}
