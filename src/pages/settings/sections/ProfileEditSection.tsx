// ============================================================================
// SETTINGS · PUBLIC PROFILE EDITOR — עריכת פרופיל ציבורי
//
// Edits the public-safe profile fields (display name, bio, public visibility,
// avatar) via the existing profile service. PII (DOB, body metrics) is edited
// elsewhere — this section only touches the columns exposed on /u/:userId.
// ============================================================================

import { Globe, Loader2 } from 'lucide-react';
import { useEffect, useReducer } from 'react';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import type { EquipmentAccess } from '../../../services/intelligence/profile';
import { onDisplayNameUpdated } from '../../../services/profile/displayNameSync';
import {
  getMyProfile,
  updateProfile,
  uploadAvatar,
} from '../../../services/profile/profileService';
import { getInitials } from '../../../utils/getInitials';
import { SettingsSectionHeader } from '../components/SettingsSectionHeader';
import { useSavedFlash } from '../hooks/useAutosave';
import '../settings.css';
import { ProfileAvatarRow } from './ProfileAvatarRow';
import { TrainingProfileControls } from './TrainingProfileControls';
import {
  MAX_BIO,
  createInitialProfileEditState,
  profileEditReducer,
  writeOnboardingTrainingPref,
} from './profileEditUtils';

const FIELD_LABEL_STYLE: React.CSSProperties = {
  display: 'block',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--fs-ink)',
  marginBottom: 6,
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

export function ProfileEditSection() {
  const [state, dispatch] = useReducer(
    profileEditReducer,
    undefined,
    createInitialProfileEditState
  );
  const { saved, flash: flashSaved } = useSavedFlash();

  useEffect(() => {
    let active = true;
    void (async () => {
      const p = await getMyProfile();
      if (!active) return;
      if (!p) {
        dispatch({ type: 'load_unavailable' });
        return;
      }
      dispatch({ type: 'load_ready', profile: p });
    })();
    return () => {
      active = false;
    };
  }, []);

  // The name in "פרטים אישיים" above is also the public name (one name,
  // services/profile/displayNameSync). Follow it while this editor is open, or
  // "שמירת פרופיל" would write the old name straight back.
  useEffect(() => onDisplayNameUpdated((name) => dispatch({ type: 'set_display_name', name })), []);

  const handleSave = async () => {
    if (state.bio.length > MAX_BIO) {
      dispatch({ type: 'set_form_error', error: `התיאור ארוך מדי (עד ${MAX_BIO} תווים).` });
      return;
    }
    dispatch({ type: 'save_start' });
    // The public name is not edited here: it follows "פרטים אישיים" (one name,
    // services/profile/displayNameSync), so saving the bio cannot overwrite it.
    const { error } = await updateProfile({
      bio: state.bio.trim() || null,
      isPublic: state.isPublic,
    });
    if (error) {
      dispatch({ type: 'save_done', error: 'השמירה נכשלה. בדקו את החיבור ונסו שוב.' });
      return;
    }
    dispatch({ type: 'save_done', error: null });
    flashSaved();
  };

  const handleToggle = async () => {
    const next = !state.isPublic;
    dispatch({ type: 'set_public', isPublic: next });
    const { error } = await updateProfile({ isPublic: next });
    if (error) {
      dispatch({
        type: 'set_public_failed',
        isPublic: !next,
        error: 'עדכון נראות הפרופיל נכשל.',
      });
      return;
    }
    flashSaved();
  };

  const handleAvatarSelected = async (file: File) => {
    dispatch({ type: 'upload_start' });
    const { url, error } = await uploadAvatar(file);
    if (error || !url) {
      dispatch({ type: 'upload_failed', error: 'העלאת התמונה נכשלה. נסו תמונה אחרת.' });
      return;
    }
    dispatch({ type: 'upload_succeeded', url });
    flashSaved();
  };

  const handleDaysPerWeekChange = (days: number) => {
    dispatch({ type: 'set_days_per_week', days });
    if (writeOnboardingTrainingPref({ daysPerWeek: days })) {
      flashSaved();
    }
  };

  const handleEquipmentChange = (equipment: EquipmentAccess) => {
    dispatch({ type: 'set_equipment', equipment });
    if (writeOnboardingTrainingPref({ equipment })) {
      flashSaved();
    }
  };

  if (state.loadState === 'loading') {
    return (
      <div className="mb-5">
        <SectionLabel>פרופיל ציבורי</SectionLabel>
        <div className="settings-surface-card settings-surface-card--padded" aria-busy="true">
          <SkeletonBox height={44} borderRadius="10px" />
          <SkeletonBox height={88} borderRadius="10px" className="mt-4" />
        </div>
      </div>
    );
  }

  if (state.loadState === 'unavailable') {
    return (
      <div className="mb-5">
        <SectionLabel>פרופיל ציבורי</SectionLabel>
        <div className="settings-surface-card settings-surface-card--padded">
          <p style={{ ...HELPER_STYLE, marginTop: 0, fontSize: 14 }}>
            עריכת הפרופיל הציבורי תהיה זמינה לאחר התחברות לחשבון מסונכרן.
          </p>
        </div>
      </div>
    );
  }

  const initials = getInitials(state.displayName);

  return (
    <div className="mb-5">
      <SettingsSectionHeader title="פרופיל ציבורי" saved={saved} />

      <div className="settings-surface-card settings-surface-card--padded">
        <ProfileAvatarRow
          avatarUrl={state.avatarUrl}
          initials={initials}
          uploading={state.uploading}
          avatarError={state.avatarError}
          onFileSelected={(file) => void handleAvatarSelected(file)}
        />

        {state.displayName.trim() && (
          <p style={{ ...HELPER_STYLE, marginTop: 0, marginBottom: 16, fontSize: 14 }}>
            השם שמוצג לאחרים: <bdi style={{ fontWeight: 600 }}>{state.displayName.trim()}</bdi>.
            משנים אותו בפרטים אישיים.
          </p>
        )}

        <div className="mb-4">
          <label htmlFor="profile-bio" style={FIELD_LABEL_STYLE}>
            תיאור קצר
          </label>
          <textarea
            id="profile-bio"
            dir="auto"
            value={state.bio}
            onChange={(e) => dispatch({ type: 'set_bio', bio: e.target.value })}
            placeholder="ספרו משהו על עצמכם"
            rows={3}
            maxLength={MAX_BIO}
            aria-invalid={state.bio.length > MAX_BIO}
            aria-describedby={
              state.formError ? 'profile-bio-counter profile-form-error' : 'profile-bio-counter'
            }
            className="settings-input settings-input--full focus-ring"
            style={{ minHeight: 80, resize: 'vertical', lineHeight: 1.5 }}
          />
          <p id="profile-bio-counter" style={HELPER_STYLE}>
            <span dir="ltr" className="kinetic-number">
              {state.bio.length}/{MAX_BIO}
            </span>
          </p>
        </div>

        {state.formError && (
          <p id="profile-form-error" role="alert" style={{ ...ERROR_STYLE, marginBottom: 12 }}>
            {state.formError}
          </p>
        )}

        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={state.saving}
          className="settings-accent-btn settings-accent-btn--full focus-ring"
        >
          {state.saving && (
            <Loader2
              size={16}
              aria-hidden="true"
              className="animate-spin motion-reduce:animate-none"
            />
          )}
          {state.saving ? 'שומרים…' : 'שמירת פרופיל'}
        </button>

        {/* Public visibility toggle — uses the shared SettingsToggle directly inside this row */}
        <div className="flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 min-w-0">
            <Globe
              size={16}
              aria-hidden="true"
              style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
            />
            <span className="min-w-0">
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
          <SettingsToggle checked={state.isPublic} onChange={handleToggle} label="פרופיל ציבורי" />
        </div>

        <TrainingProfileControls
          daysPerWeek={state.daysPerWeek}
          equipment={state.equipment}
          onDaysPerWeekChange={handleDaysPerWeekChange}
          onEquipmentChange={handleEquipmentChange}
        />
      </div>
    </div>
  );
}

export default ProfileEditSection;
