// ============================================================================
// SETTINGS · PUBLIC PROFILE EDITOR — עריכת פרופיל ציבורי
//
// Edits the public-safe profile fields (display name, bio, public visibility,
// avatar) via the existing profile service. PII (DOB, body metrics) is edited
// elsewhere — this section only touches the columns exposed on /u/:userId.
//
// FAIL-SAFE: getMyProfile returns null when Supabase is unconfigured / the
// migration is unapplied / the user is signed out; the section then shows a
// quiet local notice instead of crashing. Writes go through updateProfile /
// uploadAvatar, which return a { error } envelope rather than throwing.
//
// Matches the LegalLinksSection card idiom: role="switch" toggle, RTL,
// label-above-input, inline errors, and a SavedIndicator flash on success.
// ============================================================================

import { Calendar, Camera, Dumbbell, Globe, Loader2, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import type { EquipmentAccess } from '../../../services/intelligence/profile';
import { mirrorLocalKey } from '../../../services/localStateMirror';
import { onDisplayNameUpdated } from '../../../services/profile/displayNameSync';
import {
  getMyProfile,
  updateProfile,
  uploadAvatar,
} from '../../../services/profile/profileService';
import { DAYS_PER_WEEK_OPTIONS } from '../../../services/trainingProfile';
import { getInitials } from '../../../utils/getInitials';
import { safeJsonParse } from '../../../utils/safeJson';
import { SavedIndicator } from '../components/SavedIndicator';

const ONBOARDING_STORAGE_KEY = 'onboarding_data';

const EQUIPMENT_OPTIONS: ReadonlyArray<{ value: EquipmentAccess; label: string }> = [
  { value: 'gym', label: 'חדר כושר' },
  { value: 'home_full', label: 'בית · ספסל ומשקולות' },
  { value: 'home_minimal', label: 'בית · משקולות יד' },
  { value: 'bodyweight', label: 'משקל גוף בלבד' },
];

function readOnboardingTrainingPrefs(): {
  daysPerWeek: number | null;
  equipment: EquipmentAccess | '';
} {
  try {
    const raw = safeJsonParse<Record<string, unknown>>(
      localStorage.getItem(ONBOARDING_STORAGE_KEY)
    );
    const days =
      typeof raw?.daysPerWeek === 'number' &&
      (DAYS_PER_WEEK_OPTIONS as readonly number[]).includes(raw.daysPerWeek)
        ? raw.daysPerWeek
        : null;
    const eq =
      typeof raw?.equipment === 'string' &&
      EQUIPMENT_OPTIONS.some((opt) => opt.value === raw.equipment)
        ? (raw.equipment as EquipmentAccess)
        : '';
    return { daysPerWeek: days, equipment: eq };
  } catch {
    return { daysPerWeek: null, equipment: '' };
  }
}

function writeOnboardingTrainingPref(patch: {
  daysPerWeek?: number;
  equipment?: EquipmentAccess;
}): boolean {
  try {
    const existing =
      safeJsonParse<Record<string, unknown>>(localStorage.getItem(ONBOARDING_STORAGE_KEY)) ?? {};
    localStorage.setItem(ONBOARDING_STORAGE_KEY, JSON.stringify({ ...existing, ...patch }));
    mirrorLocalKey(ONBOARDING_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

const MAX_BIO = 280;
const SAVED_FLASH_MS = 1800;

const CARD_STYLE: React.CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
  boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
  borderRadius: 'var(--radius-asymmetric)',
  overflow: 'hidden',
  padding: 20,
};

const FIELD_LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--fs-ink)',
  marginBottom: 6,
};

const INPUT_STYLE: React.CSSProperties = {
  width: '100%',
  minHeight: 44,
  padding: '10px 12px',
  fontFamily: 'var(--font-body)',
  fontSize: 15,
  color: 'var(--fs-ink)',
  background: 'var(--fs-bg)',
  border: '1px solid var(--color-border-strong)',
  borderRadius: 10,
  textAlign: 'start',
};

const HELPER_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  color: 'var(--fs-muted)',
  marginTop: 4,
};

const ERROR_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  color: 'var(--color-error-fg)',
  marginTop: 4,
};

const ROW_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
};

type LoadState = 'loading' | 'unavailable' | 'ready';

export function ProfileEditSection() {
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [isPublic, setIsPublic] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [daysPerWeek, setDaysPerWeek] = useState<number | null>(
    () => readOnboardingTrainingPrefs().daysPerWeek
  );
  const [equipment, setEquipment] = useState<EquipmentAccess | ''>(
    () => readOnboardingTrainingPrefs().equipment
  );

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const savedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const p = await getMyProfile();
      if (!active) return;
      if (!p) {
        setLoadState('unavailable');
        return;
      }
      setDisplayName(p.displayName ?? '');
      setBio(p.bio ?? '');
      setIsPublic(p.isPublic);
      setAvatarUrl(p.avatarUrl);
      setLoadState('ready');
    })();
    return () => {
      active = false;
    };
  }, []);

  // The name in "פרטים אישיים" above is also the public name (one name,
  // services/profile/displayNameSync). Follow it while this editor is open, or
  // "שמירת פרופיל" would write the old name straight back.
  useEffect(() => onDisplayNameUpdated(setDisplayName), []);

  useEffect(
    () => () => {
      if (savedTimer.current) clearTimeout(savedTimer.current);
    },
    []
  );

  const flashSaved = () => {
    setSaved(true);
    if (savedTimer.current) clearTimeout(savedTimer.current);
    savedTimer.current = setTimeout(() => setSaved(false), SAVED_FLASH_MS);
  };

  const validate = (): string | null => {
    if (bio.length > MAX_BIO) return `התיאור ארוך מדי (עד ${MAX_BIO} תווים).`;
    return null;
  };

  const handleSave = async () => {
    setFormError(null);
    const validationError = validate();
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setSaving(true);
    // The public name is not edited here: it follows "פרטים אישיים" (one name,
    // services/profile/displayNameSync), so saving the bio cannot overwrite it.
    const { error } = await updateProfile({
      bio: bio.trim() || null,
      isPublic,
    });
    setSaving(false);
    if (error) {
      setFormError('השמירה נכשלה. בדקו את החיבור ונסו שוב.');
      return;
    }
    flashSaved();
  };

  const handleToggle = async () => {
    const next = !isPublic;
    setIsPublic(next);
    const { error } = await updateProfile({ isPublic: next });
    if (error) {
      setIsPublic(!next); // revert on failure
      setFormError('עדכון נראות הפרופיל נכשל.');
      return;
    }
    flashSaved();
  };

  const handleAvatarPick = () => fileInputRef.current?.click();

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (!file) return;
    setAvatarError(null);
    setUploading(true);
    const { url, error } = await uploadAvatar(file);
    setUploading(false);
    if (error || !url) {
      setAvatarError('העלאת התמונה נכשלה. נסו תמונה אחרת.');
      return;
    }
    setAvatarUrl(url);
    flashSaved();
  };

  const handleDaysPerWeekChange = (days: number) => {
    setDaysPerWeek(days);
    if (writeOnboardingTrainingPref({ daysPerWeek: days })) {
      flashSaved();
    }
  };

  const handleEquipmentChange = (nextEquipment: EquipmentAccess) => {
    setEquipment(nextEquipment);
    if (writeOnboardingTrainingPref({ equipment: nextEquipment })) {
      flashSaved();
    }
  };

  if (loadState === 'loading') {
    return (
      <div className="mb-5">
        <SectionLabel>פרופיל ציבורי</SectionLabel>
        <div style={CARD_STYLE} aria-busy="true">
          <SkeletonBox height={44} borderRadius="10px" />
          <SkeletonBox height={88} borderRadius="10px" className="mt-4" />
        </div>
      </div>
    );
  }

  if (loadState === 'unavailable') {
    return (
      <div className="mb-5">
        <SectionLabel>פרופיל ציבורי</SectionLabel>
        <div style={CARD_STYLE}>
          <p style={{ ...HELPER_STYLE, marginTop: 0, fontSize: 14 }}>
            עריכת הפרופיל הציבורי תהיה זמינה לאחר התחברות לחשבון מסונכרן.
          </p>
        </div>
      </div>
    );
  }

  const initials = getInitials(displayName);

  return (
    <div className="mb-5">
      <SectionLabel trailing={<SavedIndicator saved={saved} />}>פרופיל ציבורי</SectionLabel>

      <div style={CARD_STYLE}>
        {/* ── Avatar uploader ─────────────────────────────────────────────── */}
        <div style={{ ...ROW_STYLE, marginBottom: 20 }}>
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt="תצוגה מקדימה של תמונת הפרופיל"
              width={64}
              height={64}
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                objectFit: 'cover',
                background: 'var(--fs-surface-2)',
                flexShrink: 0,
              }}
            />
          ) : (
            <div
              aria-hidden="true"
              className="flex items-center justify-center"
              style={{
                width: 64,
                height: 64,
                borderRadius: '50%',
                background: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                flexShrink: 0,
              }}
            >
              {initials ? (
                <span
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontWeight: 700,
                    fontSize: 24,
                    lineHeight: 1,
                  }}
                >
                  {initials}
                </span>
              ) : (
                <UserRound size={28} />
              )}
            </div>
          )}

          <div style={{ flex: 1 }}>
            <button
              type="button"
              onClick={handleAvatarPick}
              disabled={uploading}
              className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 inline-flex items-center gap-2 transition-[background-color,transform] duration-150"
              style={{
                minHeight: 44,
                padding: '8px 14px',
                borderRadius: 999,
                border: '1px solid var(--color-border-strong)',
                cursor: uploading ? 'default' : 'pointer',
                background: 'var(--fs-bg)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                fontWeight: 600,
                opacity: uploading ? 0.6 : 1,
              }}
            >
              {uploading ? (
                <Loader2
                  size={15}
                  aria-hidden="true"
                  className="animate-spin motion-reduce:animate-none"
                />
              ) : (
                <Camera size={15} aria-hidden="true" />
              )}
              {uploading ? 'מעלים…' : 'החלפת תמונה'}
            </button>
            <p style={HELPER_STYLE}>
              JPG או PNG, עד <span dir="ltr">2MB</span>.
            </p>
            {avatarError && (
              <p role="alert" style={ERROR_STYLE}>
                {avatarError}
              </p>
            )}
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarChange}
            aria-label="העלאת תמונת פרופיל"
            style={{ display: 'none' }}
          />
        </div>

        {/* ── Public name: read-only, edited in "פרטים אישיים" ──────────────── */}
        {displayName.trim() && (
          <p style={{ ...HELPER_STYLE, marginTop: 0, marginBottom: 16, fontSize: 14 }}>
            השם שמוצג לאחרים: <bdi style={{ fontWeight: 600 }}>{displayName.trim()}</bdi>. משנים
            אותו בפרטים אישיים.
          </p>
        )}

        {/* ── Bio ──────────────────────────────────────────────────────────── */}
        <div style={{ marginBottom: 16 }}>
          <label htmlFor="profile-bio" style={FIELD_LABEL_STYLE}>
            תיאור קצר
          </label>
          <textarea
            id="profile-bio"
            dir="auto"
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="ספרו משהו על עצמכם"
            rows={3}
            maxLength={MAX_BIO}
            aria-invalid={bio.length > MAX_BIO}
            aria-describedby={
              formError ? 'profile-bio-counter profile-form-error' : 'profile-bio-counter'
            }
            className="focus-ring"
            style={{ ...INPUT_STYLE, minHeight: 80, resize: 'vertical', lineHeight: 1.5 }}
          />
          <p id="profile-bio-counter" style={HELPER_STYLE}>
            <span dir="ltr" className="kinetic-number">
              {bio.length}/{MAX_BIO}
            </span>
          </p>
        </div>

        {formError && (
          <p id="profile-form-error" role="alert" style={{ ...ERROR_STYLE, marginBottom: 12 }}>
            {formError}
          </p>
        )}

        {/* ── Save ─────────────────────────────────────────────────────────── */}
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 inline-flex items-center justify-center gap-2 transition-transform duration-150"
          style={{
            width: '100%',
            minHeight: 44,
            borderRadius: 12,
            border: 'none',
            cursor: saving ? 'default' : 'pointer',
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            fontWeight: 700,
            opacity: saving ? 0.7 : 1,
            marginBottom: 20,
          }}
        >
          {saving && (
            <Loader2
              size={16}
              aria-hidden="true"
              className="animate-spin motion-reduce:animate-none"
            />
          )}
          {saving ? 'שומרים…' : 'שמירת פרופיל'}
        </button>

        {/* ── Public visibility toggle (LegalLinksSection idiom) ───────────── */}
        <div style={ROW_STYLE}>
          <span className="inline-flex items-center gap-2" style={{ minWidth: 0 }}>
            <Globe
              size={16}
              aria-hidden="true"
              style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
            />
            <span style={{ minWidth: 0 }}>
              <span
                style={{
                  display: 'block',
                  fontFamily: 'var(--font-body)',
                  fontSize: 15,
                  color: 'var(--fs-ink)',
                }}
              >
                פרופיל ציבורי
              </span>
              <span style={HELPER_STYLE}>כשמופעל, אחרים יכולים לצפות בפרופיל שלכם.</span>
            </span>
          </span>
          {/* The switch VISUAL is the shared component, not a copy of it. The copy
              that stood here was 52x30 with `border: 'none'` and inverted knob
              tokens: --color-ink-on-accent (#071412) when ON, where the canonical
              switch paints --fs-ink (#132327) when OFF. Those two are 1.16:1 apart
              — the same near-black to the eye — so on THIS screen a dark knob
              meant OFF on the rows above and ON on this one. The 30px height was
              also 14px under the 44px touch floor, and with no border the OFF
              track was its own boundary against the card (1.25:1 in dark, under
              the 3:1 of WCAG 1.4.11). All three are properties of the shared
              component, so rendering it is the whole fix. */}
          <SettingsToggle checked={isPublic} onChange={handleToggle} label="פרופיל ציבורי" />
        </div>

        {/* ── Training profile: editable weekly target & available equipment ── */}
        <div
          style={{
            marginTop: 20,
            paddingTop: 18,
            borderTop: '1px solid var(--color-border)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Calendar
                size={15}
                aria-hidden="true"
                style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
              />
              <span style={{ ...FIELD_LABEL_STYLE, marginBottom: 0 }}>יעד אימונים שבועי</span>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="יעד אימונים שבועי">
              {DAYS_PER_WEEK_OPTIONS.map((days) => {
                const active = daysPerWeek === days;
                return (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={active}
                    aria-label={`${days} אימונים בשבוע`}
                    onClick={() => handleDaysPerWeekChange(days)}
                    className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,color,border-color,transform] duration-150"
                    style={{
                      minWidth: 44,
                      minHeight: 44,
                      padding: '8px 14px',
                      borderRadius: 12,
                      border: active
                        ? '1px solid var(--fs-edge)'
                        : '1px solid var(--color-border-strong)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      fontWeight: 600,
                      cursor: 'pointer',
                      ...(active
                        ? { background: 'var(--nav-pill-bg)', color: 'var(--nav-pill-text)' }
                        : { background: 'var(--fs-bg)', color: 'var(--fs-ink)' }),
                    }}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {days}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 mb-2">
              <Dumbbell
                size={15}
                aria-hidden="true"
                style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
              />
              <span style={{ ...FIELD_LABEL_STYLE, marginBottom: 0 }}>ציוד זמין</span>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="ציוד זמין">
              {EQUIPMENT_OPTIONS.map((opt) => {
                const active = equipment === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleEquipmentChange(opt.value)}
                    className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,color,border-color,transform] duration-150"
                    style={{
                      minHeight: 44,
                      padding: '8px 14px',
                      borderRadius: 12,
                      border: active
                        ? '1px solid var(--fs-edge)'
                        : '1px solid var(--color-border-strong)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 13.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      ...(active
                        ? { background: 'var(--nav-pill-bg)', color: 'var(--nav-pill-text)' }
                        : { background: 'var(--fs-bg)', color: 'var(--fs-ink)' }),
                    }}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default ProfileEditSection;
