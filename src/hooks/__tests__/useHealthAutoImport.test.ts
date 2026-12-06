import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ status: 'authenticated' as string }));
const platform = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => true),
}));
const health = vi.hoisted(() => ({
  healthPlatform: vi.fn((): string | null => 'android'),
  isHealthConnectedHere: vi.fn(() => true),
  lastHealthImportAt: vi.fn((): number | null => null),
  importHealth: vi.fn(async () => ({ imported: 0 })),
}));

vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('../../utils/platform', () => platform);
vi.mock('../../services/health/healthImport', () => health);

import { HEALTH_IMPORT_EVERY_MS, useHealthAutoImport } from '../useHealthAutoImport';

describe('useHealthAutoImport', () => {
  beforeEach(() => {
    auth.status = 'authenticated';
    platform.isNativePlatform.mockReturnValue(true);
    health.healthPlatform.mockReturnValue('android');
    health.isHealthConnectedHere.mockReturnValue(true);
    health.lastHealthImportAt.mockReturnValue(null);
    health.importHealth.mockClear();
  });

  it('imports on open when connected on a phone', async () => {
    renderHook(() => useHealthAutoImport());
    await waitFor(() => expect(health.importHealth).toHaveBeenCalledTimes(1));
  });

  it('imports for a guest too', async () => {
    auth.status = 'guest';
    renderHook(() => useHealthAutoImport());
    await waitFor(() => expect(health.importHealth).toHaveBeenCalledTimes(1));
  });

  it('does nothing on the web', async () => {
    platform.isNativePlatform.mockReturnValue(false);
    health.healthPlatform.mockReturnValue(null);
    renderHook(() => useHealthAutoImport());
    await new Promise((r) => setTimeout(r, 20));
    expect(health.importHealth).not.toHaveBeenCalled();
  });

  it('does nothing when the import was never turned on', async () => {
    health.isHealthConnectedHere.mockReturnValue(false);
    renderHook(() => useHealthAutoImport());
    await new Promise((r) => setTimeout(r, 20));
    expect(health.importHealth).not.toHaveBeenCalled();
  });

  it('waits 30 minutes between imports', async () => {
    health.lastHealthImportAt.mockReturnValue(Date.now() - HEALTH_IMPORT_EVERY_MS + 60_000);
    renderHook(() => useHealthAutoImport());
    await new Promise((r) => setTimeout(r, 20));
    expect(health.importHealth).not.toHaveBeenCalled();
  });

  it('does nothing before sign-in or guest choice', async () => {
    auth.status = 'unauthenticated';
    renderHook(() => useHealthAutoImport());
    await new Promise((r) => setTimeout(r, 20));
    expect(health.importHealth).not.toHaveBeenCalled();
  });
});
