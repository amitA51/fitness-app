import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const originalStorageDescriptor = Object.getOwnPropertyDescriptor(navigator, 'storage');

function setNavigatorStorage(value: Partial<StorageManager> | undefined): void {
  Object.defineProperty(navigator, 'storage', {
    configurable: true,
    value,
  });
}

beforeEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
});

afterEach(() => {
  if (originalStorageDescriptor) {
    Object.defineProperty(navigator, 'storage', originalStorageDescriptor);
  } else {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: undefined,
    });
  }
});

describe('ensurePersistentStorage', () => {
  it('returns false when navigator.storage.persist is unavailable', async () => {
    setNavigatorStorage(undefined);
    const { ensurePersistentStorage } = await import('../storagePersistence');

    await expect(ensurePersistentStorage()).resolves.toBe(false);
  });

  it('short-circuits and returns true when storage is already persisted', async () => {
    const persisted = vi.fn(async () => true);
    const persist = vi.fn(async () => true);
    setNavigatorStorage({ persisted, persist });

    const { ensurePersistentStorage } = await import('../storagePersistence');

    await expect(ensurePersistentStorage()).resolves.toBe(true);
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).not.toHaveBeenCalled();
  });

  it('requests persist once and returns true when granted', async () => {
    const persisted = vi.fn(async () => false);
    const persist = vi.fn(async () => true);
    setNavigatorStorage({ persisted, persist });

    const { ensurePersistentStorage } = await import('../storagePersistence');

    await expect(ensurePersistentStorage()).resolves.toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('asks at most once per session after a denied persist attempt', async () => {
    const persisted = vi.fn(async () => false);
    const persist = vi.fn(async () => false);
    setNavigatorStorage({ persisted, persist });

    const { ensurePersistentStorage } = await import('../storagePersistence');

    await expect(ensurePersistentStorage()).resolves.toBe(false);
    await expect(ensurePersistentStorage()).resolves.toBe(false);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('returns false without throwing when the storage API rejects', async () => {
    const persisted = vi.fn(async () => {
      throw new Error('storage blocked');
    });
    const persist = vi.fn(async () => true);
    setNavigatorStorage({ persisted, persist });

    const { ensurePersistentStorage } = await import('../storagePersistence');

    await expect(ensurePersistentStorage()).resolves.toBe(false);
  });
});

describe('getStorageHealth', () => {
  it('returns null metrics when navigator.storage is unavailable', async () => {
    setNavigatorStorage(undefined);
    const { getStorageHealth } = await import('../storagePersistence');

    await expect(getStorageHealth()).resolves.toEqual({
      persisted: false,
      usageBytes: null,
      quotaBytes: null,
      usagePercent: null,
    });
  });

  it('reports persisted status, usage, quota, and rounded usagePercent', async () => {
    setNavigatorStorage({
      persisted: vi.fn(async () => true),
      estimate: vi.fn(async () => ({ usage: 25_600_000, quota: 100_000_000 })),
    });

    const { getStorageHealth } = await import('../storagePersistence');

    await expect(getStorageHealth()).resolves.toEqual({
      persisted: true,
      usageBytes: 25_600_000,
      quotaBytes: 100_000_000,
      usagePercent: 25.6,
    });
  });

  it('clamps usagePercent to 100 when usage exceeds quota', async () => {
    setNavigatorStorage({
      persisted: vi.fn(async () => false),
      estimate: vi.fn(async () => ({ usage: 150, quota: 100 })),
    });

    const { getStorageHealth } = await import('../storagePersistence');

    await expect(getStorageHealth()).resolves.toEqual({
      persisted: false,
      usageBytes: 150,
      quotaBytes: 100,
      usagePercent: 100,
    });
  });

  it('returns null usagePercent when quota is zero or missing', async () => {
    setNavigatorStorage({
      persisted: vi.fn(async () => false),
      estimate: vi.fn(async () => ({ usage: 1024, quota: 0 })),
    });

    const { getStorageHealth } = await import('../storagePersistence');

    await expect(getStorageHealth()).resolves.toEqual({
      persisted: false,
      usageBytes: 1024,
      quotaBytes: 0,
      usagePercent: null,
    });
  });

  it('isolates failures between persisted() and estimate()', async () => {
    setNavigatorStorage({
      persisted: vi.fn(async () => true),
      estimate: vi.fn(async () => {
        throw new Error('estimate failed');
      }),
    });

    const { getStorageHealth } = await import('../storagePersistence');

    await expect(getStorageHealth()).resolves.toEqual({
      persisted: true,
      usageBytes: null,
      quotaBytes: null,
      usagePercent: null,
    });

    setNavigatorStorage({
      persisted: vi.fn(async () => {
        throw new Error('persisted failed');
      }),
      estimate: vi.fn(async () => ({ usage: 500, quota: 1000 })),
    });

    await expect(getStorageHealth()).resolves.toEqual({
      persisted: false,
      usageBytes: 500,
      quotaBytes: 1000,
      usagePercent: 50,
    });
  });
});
