import { useCallback, useMemo, useSyncExternalStore } from 'react';
import {
  type PWAInstallSnapshot,
  getPWAInstallSnapshot,
  promptPWAInstall,
  subscribePWAInstall,
} from '../services/pwaInstall';
import { isNativePlatform } from '../utils/platform';

export interface UsePWAInstallResult extends PWAInstallSnapshot {
  /** Hide install UI inside Capacitor native Android/iOS shells. */
  isNativeShell: boolean;
  /** Trigger the native browser install dialog when available. */
  install: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
}

export function usePWAInstall(): UsePWAInstallResult {
  const snapshot = useSyncExternalStore(
    subscribePWAInstall,
    getPWAInstallSnapshot,
    getPWAInstallSnapshot
  );
  const install = useCallback(() => promptPWAInstall(), []);
  const isNativeShell = isNativePlatform();

  return useMemo(
    () => ({
      ...snapshot,
      isNativeShell,
      install,
    }),
    [snapshot, isNativeShell, install]
  );
}
