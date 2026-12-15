import type { EquipmentAccess } from '../../../services/intelligence/profile';
import { mirrorLocalKey } from '../../../services/localStateMirror';
import type { ProfilePublic } from '../../../services/profile/types';
import { DAYS_PER_WEEK_OPTIONS } from '../../../services/trainingProfile';
import { safeJsonParse } from '../../../utils/safeJson';

const ONBOARDING_STORAGE_KEY = 'onboarding_data';

export const MAX_BIO = 280;

export const EQUIPMENT_OPTIONS: ReadonlyArray<{ value: EquipmentAccess; label: string }> = [
  { value: 'gym', label: 'חדר כושר' },
  { value: 'home_full', label: 'בית · ספסל ומשקולות' },
  { value: 'home_minimal', label: 'בית · משקולות יד' },
  { value: 'bodyweight', label: 'משקל גוף בלבד' },
];

export function readOnboardingTrainingPrefs(): {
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

export function writeOnboardingTrainingPref(patch: {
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

export type ProfileLoadState = 'loading' | 'unavailable' | 'ready';

export interface ProfileEditState {
  loadState: ProfileLoadState;
  displayName: string;
  bio: string;
  isPublic: boolean;
  avatarUrl: string | null;
  daysPerWeek: number | null;
  equipment: EquipmentAccess | '';
  saving: boolean;
  formError: string | null;
  avatarError: string | null;
  uploading: boolean;
}

export type ProfileEditAction =
  | { type: 'load_unavailable' }
  | { type: 'load_ready'; profile: ProfilePublic }
  | { type: 'set_display_name'; name: string }
  | { type: 'set_bio'; bio: string }
  | { type: 'set_public'; isPublic: boolean }
  | { type: 'set_public_failed'; isPublic: boolean; error: string }
  | { type: 'save_start' }
  | { type: 'save_done'; error: string | null }
  | { type: 'set_form_error'; error: string | null }
  | { type: 'upload_start' }
  | { type: 'upload_succeeded'; url: string }
  | { type: 'upload_failed'; error: string }
  | { type: 'set_days_per_week'; days: number }
  | { type: 'set_equipment'; equipment: EquipmentAccess };

export function createInitialProfileEditState(): ProfileEditState {
  const prefs = readOnboardingTrainingPrefs();
  return {
    loadState: 'loading',
    displayName: '',
    bio: '',
    isPublic: false,
    avatarUrl: null,
    daysPerWeek: prefs.daysPerWeek,
    equipment: prefs.equipment,
    saving: false,
    formError: null,
    avatarError: null,
    uploading: false,
  };
}

export function profileEditReducer(
  state: ProfileEditState,
  action: ProfileEditAction
): ProfileEditState {
  switch (action.type) {
    case 'load_unavailable':
      return { ...state, loadState: 'unavailable' };
    case 'load_ready':
      return {
        ...state,
        loadState: 'ready',
        displayName: action.profile.displayName ?? '',
        bio: action.profile.bio ?? '',
        isPublic: action.profile.isPublic,
        avatarUrl: action.profile.avatarUrl,
      };
    case 'set_display_name':
      return { ...state, displayName: action.name };
    case 'set_bio':
      return { ...state, bio: action.bio };
    case 'set_public':
      return { ...state, isPublic: action.isPublic };
    case 'set_public_failed':
      return { ...state, isPublic: action.isPublic, formError: action.error };
    case 'save_start':
      return { ...state, formError: null, saving: true };
    case 'save_done':
      return { ...state, saving: false, formError: action.error };
    case 'set_form_error':
      return { ...state, formError: action.error };
    case 'upload_start':
      return { ...state, avatarError: null, uploading: true };
    case 'upload_succeeded':
      return { ...state, uploading: false, avatarUrl: action.url };
    case 'upload_failed':
      return { ...state, uploading: false, avatarError: action.error };
    case 'set_days_per_week':
      return { ...state, daysPerWeek: action.days };
    case 'set_equipment':
      return { ...state, equipment: action.equipment };
  }
}
