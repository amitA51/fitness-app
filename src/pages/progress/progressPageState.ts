import type { BodyWeightEntry } from '../../services/bodyStatsService';
import { safeJsonParse } from '../../utils/safeJson';
import type { ProgressTab } from './types';

export const PROGRESS_TAB_KEYS: readonly ProgressTab[] = [
  'overview',
  'workouts',
  'body',
  'recovery',
];

export function isProgressTab(value: string | null | undefined): value is ProgressTab {
  return value !== null && value !== undefined && PROGRESS_TAB_KEYS.includes(value as ProgressTab);
}

/**
 * Height is OPTIONAL in onboarding (stored as '' when skipped), so null means
 * "do not show BMI at all". Accepted band matches profile validation (100-250 cm).
 */
export function readUserHeightCm(): number | null {
  try {
    const raw = localStorage.getItem('user_profile');
    if (!raw) return null;
    const parsed = safeJsonParse<{ height?: number | string }>(raw);
    const height = typeof parsed?.height === 'string' ? Number(parsed.height) : parsed?.height;
    if (typeof height !== 'number' || !Number.isFinite(height)) return null;
    return height >= 100 && height <= 250 ? height : null;
  } catch {
    return null;
  }
}

export interface ProgressPageUIState {
  activeTab: ProgressTab;
  isRetrying: boolean;
  showAddWeight: boolean;
  editingWeight: BodyWeightEntry | null;
  showAddMeasurement: boolean;
  showAddRecovery: boolean;
  userHeight: number | null;
}

export type ProgressPageUIAction =
  | { type: 'setTab'; tab: ProgressTab }
  | { type: 'setRetrying'; value: boolean }
  | { type: 'openAddWeight'; entry: BodyWeightEntry | null }
  | { type: 'closeAddWeight' }
  | { type: 'openAddMeasurement' }
  | { type: 'closeAddMeasurement' }
  | { type: 'openAddRecovery' }
  | { type: 'closeAddRecovery' }
  | { type: 'setUserHeight'; height: number | null };

export function createInitialProgressUIState(initialTab: ProgressTab): ProgressPageUIState {
  return {
    activeTab: initialTab,
    isRetrying: false,
    showAddWeight: false,
    editingWeight: null,
    showAddMeasurement: false,
    showAddRecovery: false,
    userHeight: readUserHeightCm(),
  };
}

export function progressPageUIReducer(
  state: ProgressPageUIState,
  action: ProgressPageUIAction
): ProgressPageUIState {
  switch (action.type) {
    case 'setTab':
      return state.activeTab === action.tab ? state : { ...state, activeTab: action.tab };
    case 'setRetrying':
      return state.isRetrying === action.value ? state : { ...state, isRetrying: action.value };
    case 'openAddWeight':
      return { ...state, editingWeight: action.entry, showAddWeight: true };
    case 'closeAddWeight':
      return { ...state, showAddWeight: false, editingWeight: null };
    case 'openAddMeasurement':
      return { ...state, showAddMeasurement: true };
    case 'closeAddMeasurement':
      return { ...state, showAddMeasurement: false };
    case 'openAddRecovery':
      return { ...state, showAddRecovery: true };
    case 'closeAddRecovery':
      return { ...state, showAddRecovery: false };
    case 'setUserHeight':
      return state.userHeight === action.height ? state : { ...state, userHeight: action.height };
  }
}
