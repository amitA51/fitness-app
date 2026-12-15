import { describe, expect, it } from 'vitest';
import { getPageAccent, getPageLabel } from '../appPathMeta';

describe('appPathMeta', () => {
  it('maps flagship routes to valid PageAccent tokens', () => {
    expect(getPageAccent('/ai-coach')).toBe('dashboard');
    expect(getPageAccent('/form-lab')).toBe('workout');
    expect(getPageAccent('/exercises')).toBe('templates');
    expect(getPageAccent('/cardio')).toBe('workout');
    expect(getPageAccent('/cardio/coach')).toBe('workout');
    expect(getPageAccent('/settings')).toBe('settings');
  });

  it('maps flagship and nested routes to concise Hebrew labels for WCAG 2.4.2 titles', () => {
    expect(getPageLabel('/ai-coach')).toBe('מאמן AI');
    expect(getPageLabel('/form-lab')).toBe('מעבדת טכניקה');
    expect(getPageLabel('/exercises')).toBe('ספריית תרגילים');
    expect(getPageLabel('/cardio')).toBe('אירובי וספורט');
    expect(getPageLabel('/cardio/coach')).toBe('מאמן הריצה');
    expect(getPageLabel('/coach/groups')).toBe('קבוצות');
    expect(getPageLabel('/coach/invites')).toBe('הזמנות');
  });

  it('falls back gracefully for unknown paths', () => {
    expect(getPageAccent('/unknown-route')).toBe('dashboard');
    expect(getPageLabel('/unknown-route')).toBe('מסך');
  });
});
