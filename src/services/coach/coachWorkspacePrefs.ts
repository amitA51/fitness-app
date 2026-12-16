import { useSyncExternalStore } from 'react';

export const COACH_WORKSPACE_STORAGE_KEY = 'sparkos_coach_workspace_enabled';
export const COACH_WORKSPACE_CHANGED_EVENT = 'sparkos:coach-workspace-changed';

/**
 * Whether a coach account has opted into surfacing the client-management
 * workspace as the primary home and navigation shell.
 *
 * Defaults to `false` (Personal-First Solo Mode) so every user — including
 * coach accounts — lands directly on personal workouts first.
 */
export function isCoachWorkspaceEnabled(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    return localStorage.getItem(COACH_WORKSPACE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setCoachWorkspaceEnabled(enabled: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(COACH_WORKSPACE_STORAGE_KEY, enabled ? 'true' : 'false');
    }
  } catch {
    // Ignore storage quota or restricted-mode errors.
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent<boolean>(COACH_WORKSPACE_CHANGED_EVENT, { detail: enabled })
    );
  }
}

function subscribeCoachWorkspace(onStoreChange: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === COACH_WORKSPACE_STORAGE_KEY) {
      onStoreChange();
    }
  };

  window.addEventListener(COACH_WORKSPACE_CHANGED_EVENT, onStoreChange);
  window.addEventListener('storage', handleStorage);

  return () => {
    window.removeEventListener(COACH_WORKSPACE_CHANGED_EVENT, onStoreChange);
    window.removeEventListener('storage', handleStorage);
  };
}

export function useCoachWorkspaceEnabled(): boolean {
  return useSyncExternalStore(subscribeCoachWorkspace, isCoachWorkspaceEnabled, () => false);
}
