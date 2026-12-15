import { useCallback, useEffect, useReducer, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { CoachRequestCard } from '../../../components/coach/CoachRequestCard';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { useCoach } from '../../../contexts/CoachContext';
import { updateMyCoachProfile } from '../../../services/coach/profileService';
import type { CoachProfile } from '../../../types/coach';
import { SettingsSectionHeader } from '../components/SettingsSectionHeader';
import { useSavedFlash } from '../hooks/useAutosave';
import { CoachProfileFields } from './CoachProfileFields';

const DEBOUNCE_MS = 600;

interface CoachSectionState {
  leaving: boolean;
  leaveConfirmOpen: boolean;
  businessName: string;
  bio: string;
  businessNameError: string | null;
  bioError: string | null;
}

type CoachSectionAction =
  | {
      type: 'hydrate';
      profile: CoachProfile | null;
      businessNameDirty: boolean;
      bioDirty: boolean;
    }
  | { type: 'set_business_name'; value: string }
  | { type: 'set_bio'; value: string }
  | { type: 'set_business_name_error'; error: string | null }
  | { type: 'set_bio_error'; error: string | null }
  | { type: 'set_leave_confirm'; open: boolean }
  | { type: 'set_leaving'; leaving: boolean };

function coachReducer(state: CoachSectionState, action: CoachSectionAction): CoachSectionState {
  switch (action.type) {
    case 'hydrate':
      if (!action.profile) {
        return { ...state, businessName: '', bio: '' };
      }
      return {
        ...state,
        businessName: action.businessNameDirty
          ? state.businessName
          : (action.profile.businessName ?? ''),
        bio: action.bioDirty ? state.bio : (action.profile.bio ?? ''),
      };
    case 'set_business_name':
      return { ...state, businessName: action.value, businessNameError: null };
    case 'set_bio':
      return { ...state, bio: action.value, bioError: null };
    case 'set_business_name_error':
      return { ...state, businessNameError: action.error };
    case 'set_bio_error':
      return { ...state, bioError: action.error };
    case 'set_leave_confirm':
      return { ...state, leaveConfirmOpen: action.open };
    case 'set_leaving':
      return { ...state, leaving: action.leaving };
  }
}

/**
 * Coach section — Fresh Steel / Obsidian design language.
 *
 * Coach: autosaving businessName + bio fields, navigation to /coach, and the
 * voluntary exit back to a trainee account. Trainee: the coach-request card
 * (ask the app owner for a coach account; nothing self-promotes).
 */
export function CoachSection() {
  const { isCoach, coachProfile, loading, disable } = useCoach();
  const navigate = useNavigate();
  const { saved, flash } = useSavedFlash();

  const [state, dispatch] = useReducer(coachReducer, {
    leaving: false,
    leaveConfirmOpen: false,
    businessName: coachProfile?.businessName ?? '',
    bio: coachProfile?.bio ?? '',
    businessNameError: null,
    bioError: null,
  });

  const businessNameDirtyRef = useRef(false);
  const bioDirtyRef = useRef(false);
  const businessNameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bioTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate fields when CoachContext finishes loading on cold mount (without
  // overwriting anything the coach has already started typing).
  useEffect(() => {
    if (!coachProfile) {
      businessNameDirtyRef.current = false;
      bioDirtyRef.current = false;
    }
    dispatch({
      type: 'hydrate',
      profile: coachProfile,
      businessNameDirty: businessNameDirtyRef.current,
      bioDirty: bioDirtyRef.current,
    });
  }, [coachProfile]);

  // Clear pending debounce timers on unmount so unmounted writes never fire.
  useEffect(
    () => () => {
      if (businessNameTimer.current) clearTimeout(businessNameTimer.current);
      if (bioTimer.current) clearTimeout(bioTimer.current);
    },
    []
  );

  const saveField = useCallback(
    async (
      updates: Parameters<typeof updateMyCoachProfile>[0],
      onError: (e: string | null) => void
    ) => {
      const { error } = await updateMyCoachProfile(updates);
      if (error) {
        onError(error);
      } else {
        onError(null);
        flash();
      }
    },
    [flash]
  );

  const handleBusinessNameChange = (value: string) => {
    businessNameDirtyRef.current = true;
    dispatch({ type: 'set_business_name', value });
    if (businessNameTimer.current) clearTimeout(businessNameTimer.current);
    businessNameTimer.current = setTimeout(() => {
      void saveField({ businessName: value }, (error) =>
        dispatch({ type: 'set_business_name_error', error })
      );
    }, DEBOUNCE_MS);
  };

  const handleBioChange = (value: string) => {
    bioDirtyRef.current = true;
    dispatch({ type: 'set_bio', value });
    if (bioTimer.current) clearTimeout(bioTimer.current);
    bioTimer.current = setTimeout(() => {
      void saveField({ bio: value }, (error) => dispatch({ type: 'set_bio_error', error }));
    }, DEBOUNCE_MS);
  };

  const handleLeave = async () => {
    dispatch({ type: 'set_leave_confirm', open: false });
    dispatch({ type: 'set_leaving', leaving: true });
    try {
      await disable();
      showToast('חזרתם לחשבון מתאמן', 'success');
      navigate('/');
    } catch (err) {
      // The server refuses while active/pending client links exist.
      const message =
        err instanceof Error && err.message.includes('coach_has_active_clients')
          ? 'יש לכם מתאמנים פעילים. סיימו את הקשר איתם במסך המתאמנים ואז נסו שוב.'
          : 'היציאה מחשבון מאמן נכשלה. נסו שוב.';
      showToast(message, 'error');
    } finally {
      dispatch({ type: 'set_leaving', leaving: false });
    }
  };

  if (loading) return null;
  if (!isCoach) return <CoachRequestCard sectionLabel="חשבון מאמן" />;

  return (
    <div className="mb-5">
      <SettingsSectionHeader title="מאמן" saved={saved} />
      <CoachProfileFields
        businessName={state.businessName}
        bio={state.bio}
        businessNameError={state.businessNameError}
        bioError={state.bioError}
        leaving={state.leaving}
        onBusinessNameChange={handleBusinessNameChange}
        onBioChange={handleBioChange}
        onOpenDashboard={() => navigate('/coach')}
        onRequestLeave={() => dispatch({ type: 'set_leave_confirm', open: true })}
      />
      <ConfirmDialog
        isOpen={state.leaveConfirmOpen}
        variant="warning"
        title="לחזור לחשבון מתאמן?"
        description="מסך הבית והניווט יחזרו לחווית המתאמן. אי אפשר לצאת ממצב מאמן כשיש מתאמנים פעילים — סיימו אותם קודם במסך המתאמנים."
        confirmLabel="חזרה למתאמן"
        cancelLabel="ביטול"
        onConfirm={() => void handleLeave()}
        onCancel={() => dispatch({ type: 'set_leave_confirm', open: false })}
      />
    </div>
  );
}

export default CoachSection;
