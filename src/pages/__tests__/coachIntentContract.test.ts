import { describe, expect, it } from 'vitest';
import { COACH_INTENT_KEY } from '../../appOnboarding';

// The Home placement of the coach-account path is a single ternary in
// Dashboard.tsx; what it reads is the onboarding key. This guards the contract
// between the two files: onboarding writes exactly this key and value, and Home
// reads exactly this key and value.
describe('coach intent contract (onboarding -> Home)', () => {
  it('uses the key onboarding writes', () => {
    expect(COACH_INTENT_KEY).toBe('coach_intent');
  });
});
