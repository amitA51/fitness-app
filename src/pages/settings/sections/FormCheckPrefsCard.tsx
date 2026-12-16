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
  X,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import {
  type PersonalCalibration,
  clearPersonalCalibration,
  readAllCalibrations,
} from '../../../services/formCheck/personalCalibration';
import {
  type FormCheckPrefs,
  readFormCheckPrefs,
  saveFormCheckPrefs,
} from '../../../services/formCheck/prefs';
import type { MoveKind } from '../../../services/formCheck/rules';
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

/** Lightweight Hebrew titles matching EXERCISE_GUIDES[kind].titleHe without pulling 116 KB guide kinematics into Settings. */
const CALIBRATION_KIND_TITLE_HE: Readonly<Record<MoveKind, string>> = {
  squat: 'סקוואט',
  jumpsquat: 'סקוואט קפיצה',
  pushup: 'שכיבות סמיכה',
  kneepush: 'שכיבות סמיכה על הברכיים',
  rdl: 'דדליפט רומני',
  deadlift: 'דדליפט',
  goodmorning: 'בוקר טוב',
  split: 'מכרעים וסקוואט מפוצל',
  bridge: 'גשר ישבן והיפ ת׳ראסט',
  plank: 'פלאנק',
  sideplank: 'פלאנק צד',
  press: 'לחיצת כתפיים מעל הראש',
  raise: 'הרחקה לצדדים ולפנים',
  shrugs: 'שרוגים',
  curl: 'כפיפות מרפקים',
  dip: 'מקבילים',
  overhead: 'פשיטת מרפקים מעל הראש',
  pullup: 'מתח',
  row: 'חתירה הפוכה',
  jacks: 'קפיצות ג׳ק',
  calf: 'הרמת עקבים',
  lateral: 'מכרע צידי וסקוואט קוזאק',
  legraise: 'הרמת רגליים בשכיבה',
  bench: 'לחיצת חזה',
  bentrow: 'חתירה בהטיה',
  kb: 'סווינג קטלבל',
  slrdl: 'דדליפט רומני ברגל אחת',
  hangraise: 'הרמת רגליים בתלייה',
  upright: 'חתירה אנכית',
  fly: 'הרחקה אחורית בהטיה',
  kickback: 'קיק-בק ליד אחורית',
  skull: 'לחיצה צרפתית',
  pulldown: 'משיכת פולי עליון',
  cablerow: 'חתירה בכבל בישיבה',
  pushdown: 'פשיטת מרפקים בכבל',
  facepull: 'פייס פול בכבל',
  chestfly: 'פרפר חזה בכבל או מכונה',
  legpress: 'לחיצת רגליים במכונה',
  legext: 'פשיטת ברכיים במכונה',
  legcurl: 'כפיפת ברכיים במכונה',
  crunch: 'כפיפות בטן',
  wallsit: 'ישיבת קיר איזומטרית',
  hollowhold: 'החזקת סירה איזומטרית',
};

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
  calibrations,
  onResetAll,
  onResetKind,
}: {
  calibrations: Partial<Record<MoveKind, PersonalCalibration>>;
  onResetAll: () => void;
  onResetKind: (kind: MoveKind) => void;
}) {
  const entries = Object.values(calibrations)
    .filter((c): c is PersonalCalibration => Boolean(c))
    .sort((a, b) => {
      const diff = Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
      return Number.isFinite(diff) && diff !== 0 ? diff : a.kind.localeCompare(b.kind);
    });
  const calibratedCount = entries.length;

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
            onClick={onResetAll}
            aria-label={calibratedCount > 1 ? 'איפוס הכל — כיול אישי' : 'איפוס כיול אישי'}
            className="settings-secondary-chip-btn focus-ring min-h-[44px]"
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{calibratedCount > 1 ? 'איפוס הכל' : 'איפוס'}</span>
          </button>
        ) : null}
      </SettingsRow>
      <div className={calibratedCount > 0 ? 'px-4 pb-3 -mt-1' : 'px-4 pb-4 -mt-1'}>
        <p style={CAPTION_STYLE}>
          {calibratedCount > 0
            ? 'טווח התנועה והקצב מותאמים אישית לפי סטים נקיים שנמדדו במכשיר.'
            : 'יישמר אוטומטית אחרי סט נקי'}
        </p>
      </div>
      {entries.length > 0 && (
        <ul
          aria-label="תרגילים מכוילים אישית"
          className="flex flex-wrap gap-2 list-none m-0 px-4 pb-4"
        >
          {entries.map((entry) => {
            const title = CALIBRATION_KIND_TITLE_HE[entry.kind] ?? entry.kind;
            return (
              <li
                key={entry.kind}
                className="inline-flex items-center rounded-full ps-3.5 pe-0.5 text-xs font-semibold"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface-2))',
                  border:
                    '1px solid color-mix(in srgb, var(--fs-accent) 34%, var(--color-border-strong))',
                  color: 'var(--fs-ink)',
                }}
              >
                <span className="inline-flex items-center gap-1.5 py-1.5">
                  <span className="font-bold">{title}</span>
                  <span aria-hidden="true" style={{ color: 'var(--fs-muted)' }}>
                    ·
                  </span>
                  <span style={{ color: 'var(--fs-muted)' }}>
                    {entry.samples === 1 ? (
                      'סט אחד'
                    ) : (
                      <>
                        <span dir="ltr" className="kinetic-number">
                          {entry.samples}
                        </span>{' '}
                        סטים
                      </>
                    )}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => onResetKind(entry.kind)}
                  aria-label={`הסרת כיול אישי: ${title}`}
                  className="settings-icon-btn focus-ring min-h-[44px] min-w-[44px] rounded-full"
                  style={{ color: 'var(--fs-muted)' }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** Camera Form-Check Preferences — synced locally via readFormCheckPrefs / saveFormCheckPrefs */
export function FormCheckPrefsCard() {
  const [formCheckPrefs, setFormCheckPrefs] = useState<FormCheckPrefs>(() => readFormCheckPrefs());
  const [calibrations, setCalibrations] = useState<Partial<Record<MoveKind, PersonalCalibration>>>(
    () => readAllCalibrations()
  );
  const { saved, flash } = useSavedFlash();

  const updateFormCheck = (patch: Partial<FormCheckPrefs>) => {
    const next: FormCheckPrefs = { ...formCheckPrefs, ...patch };
    setFormCheckPrefs(next);
    saveFormCheckPrefs(next);
    flash();
  };

  const handleResetAllCalibrations = () => {
    clearPersonalCalibration();
    setCalibrations({});
    flash();
  };

  const handleResetSingleCalibration = (kind: MoveKind) => {
    clearPersonalCalibration(kind);
    setCalibrations(readAllCalibrations());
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
          calibrations={calibrations}
          onResetAll={handleResetAllCalibrations}
          onResetKind={handleResetSingleCalibration}
        />
      </SettingsCard>
    </div>
  );
}
