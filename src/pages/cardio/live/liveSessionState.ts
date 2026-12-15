import { formatClock } from '../../../utils/cardio/format';
import { readVoicePref } from './liveFeedback';
import type { GpsStatus } from './useLiveTracker';

export interface ManualLap {
  index: number;
  elapsedSec: number;
  lapSec: number;
  distanceKm: number | null;
}

export const GPS_TEXT: Record<GpsStatus, { text: string; tone: 'good' | 'warn' | 'neutral' }> = {
  off: { text: 'GPS כבוי', tone: 'neutral' },
  searching: { text: 'מחפשים GPS…', tone: 'neutral' },
  good: { text: 'GPS תקין', tone: 'good' },
  weak: { text: 'קליטה חלשה', tone: 'warn' },
  denied: { text: 'אין הרשאה למיקום', tone: 'warn' },
  unavailable: { text: 'GPS לא זמין', tone: 'warn' },
};

export interface LiveUiState {
  voice: boolean;
  confirmExit: boolean;
  saving: boolean;
  saveError: string | null;
  locked: boolean;
  laps: ManualLap[];
  liveStatusMsg: string;
  starting: boolean;
}

export type LiveUiAction =
  | { type: 'TOGGLE_VOICE'; next: boolean }
  | { type: 'SET_CONFIRM_EXIT'; value: boolean }
  | { type: 'SET_STARTING'; value: boolean }
  | { type: 'SAVE_START' }
  | { type: 'SAVE_ERROR'; message: string }
  | { type: 'RESET_SESSION_UI' }
  | { type: 'UNLOCK' }
  | { type: 'TOGGLE_LOCK' }
  | { type: 'RECORD_LAP'; movingSec: number; distanceKm: number; usesGps: boolean };

export function createInitialLiveUiState(): LiveUiState {
  return {
    voice: readVoicePref(),
    confirmExit: false,
    saving: false,
    saveError: null,
    locked: false,
    laps: [],
    liveStatusMsg: '',
    starting: false,
  };
}

export function liveUiReducer(state: LiveUiState, action: LiveUiAction): LiveUiState {
  switch (action.type) {
    case 'TOGGLE_VOICE':
      return { ...state, voice: action.next };
    case 'SET_CONFIRM_EXIT':
      return { ...state, confirmExit: action.value };
    case 'SET_STARTING':
      return { ...state, starting: action.value };
    case 'SAVE_START':
      return { ...state, saving: true, saveError: null };
    case 'SAVE_ERROR':
      return { ...state, saving: false, saveError: action.message };
    case 'RESET_SESSION_UI':
      return {
        ...state,
        laps: [],
        locked: false,
        confirmExit: false,
      };
    case 'UNLOCK':
      return state.locked ? { ...state, locked: false } : state;
    case 'TOGGLE_LOCK': {
      const nextLocked = !state.locked;
      return {
        ...state,
        locked: nextLocked,
        liveStatusMsg: nextLocked ? 'המסך נעול למניעת לחיצות מקריות' : 'נעילת המסך שוחררה',
      };
    }
    case 'RECORD_LAP': {
      const last = state.laps[state.laps.length - 1];
      const lapSec = Math.max(0, action.movingSec - (last?.elapsedSec ?? 0));
      const prevTotalDist = state.laps.reduce((sum, l) => sum + (l.distanceKm ?? 0), 0);
      const lapDist = action.usesGps ? Math.max(0, action.distanceKm - prevTotalDist) : null;
      const nextIndex = state.laps.length + 1;
      return {
        ...state,
        laps: [
          ...state.laps,
          {
            index: nextIndex,
            elapsedSec: action.movingSec,
            lapSec,
            distanceKm: lapDist,
          },
        ],
        liveStatusMsg: `הקפה ${nextIndex} נרשמה: ${formatClock(lapSec)}`,
      };
    }
  }
}
