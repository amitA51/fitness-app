// Keys introduced in batches 47-48 that belong to the account: an account
// switch or sign-out on a shared phone must not hand them to the next user
// ("I'm a coach" intent, the template releases offered to the old library, the
// one-time public-name fill flag).
import { beforeEach, describe, expect, it } from 'vitest';
import { USER_SCOPED_STORAGE_REGISTRY, clearUserScopedLocalData } from '../userScopedLocalData';

describe('per-account keys added in batches 47-48', () => {
  beforeEach(() => localStorage.clear());

  it('are registered', () => {
    expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeys).toContain('coach_intent');
    expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeys).toContain('builtin_template_releases_v1');
    expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeyPrefixes).toContain(
      'display_name_filled_v1:'
    );
    expect(USER_SCOPED_STORAGE_REGISTRY.localStorageKeyPrefixes).toContain('health_');
  });

  it('are removed by the account cleanup', async () => {
    localStorage.setItem('coach_intent', 'true');
    localStorage.setItem('builtin_template_releases_v1', '["original"]');
    localStorage.setItem('display_name_filled_v1:u1', '1');
    localStorage.setItem('guidance_welcome_seen_v1', 'true');
    await clearUserScopedLocalData();
    expect(localStorage.getItem('coach_intent')).toBeNull();
    expect(localStorage.getItem('builtin_template_releases_v1')).toBeNull();
    expect(localStorage.getItem('display_name_filled_v1:u1')).toBeNull();
  });
});
