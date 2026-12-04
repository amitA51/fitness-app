import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CoachClient } from '../../../types/coach';

const svc = vi.hoisted(() => ({
  listMyCoaches: vi.fn(),
  getMySchedule: vi.fn(),
  listMyAssignments: vi.fn(),
}));
vi.mock('../relationshipService', () => ({ listMyCoaches: svc.listMyCoaches }));
vi.mock('../scheduleService', () => ({ getMySchedule: svc.getMySchedule }));
vi.mock('../assignmentService', () => ({ listMyAssignments: svc.listMyAssignments }));

import { PEEK_WAIT_MS, coachDisplayName, peekLinkedCoach } from '../invitePeek';

const link = (coachId: string, displayName: string | null): CoachClient => ({
  id: `link-${coachId}`,
  coachId,
  clientId: 'me',
  status: 'active',
  consentAt: null,
  scopes: {},
  tags: [],
  coachProfile: { id: coachId, displayName, avatarUrl: null, role: 'coach' },
});

beforeEach(() => {
  vi.useRealTimers();
  svc.listMyCoaches.mockReset().mockResolvedValue([]);
  svc.getMySchedule.mockReset().mockResolvedValue([]);
  svc.listMyAssignments.mockReset().mockResolvedValue([]);
});

describe('peekLinkedCoach', () => {
  it('returns null when the account has no active coach', async () => {
    expect(await peekLinkedCoach()).toBeNull();
    expect(svc.listMyCoaches).toHaveBeenCalledWith('active');
  });

  it('names the coach whose invite was just accepted, not just the first link', async () => {
    svc.listMyCoaches.mockResolvedValue([link('c1', 'דנה'), link('c2', ' יעל ברק ')]);
    expect(await peekLinkedCoach({ coachId: 'c2' })).toEqual({
      coachId: 'c2',
      name: 'יעל ברק',
      hasPlan: false,
    });
    // The accept path asks no plan question: a link made seconds ago has none.
    expect(svc.getMySchedule).not.toHaveBeenCalled();
    expect(svc.listMyAssignments).not.toHaveBeenCalled();
  });

  it('keeps the link when the coach has no public name', async () => {
    svc.listMyCoaches.mockResolvedValue([link('c1', '   ')]);
    expect((await peekLinkedCoach())?.name).toBeNull();
  });

  it('finds a plan in a planned workout or an active program', async () => {
    svc.listMyCoaches.mockResolvedValue([link('c1', 'דנה')]);
    svc.getMySchedule.mockResolvedValue([{ status: 'done' }, { status: 'planned' }]);
    expect((await peekLinkedCoach({ checkPlan: true }))?.hasPlan).toBe(true);

    svc.getMySchedule.mockResolvedValue([{ status: 'skipped' }]);
    svc.listMyAssignments.mockResolvedValue([{ kind: 'note' }, { kind: 'program' }]);
    expect((await peekLinkedCoach({ checkPlan: true }))?.hasPlan).toBe(true);

    svc.listMyAssignments.mockResolvedValue([{ kind: 'note' }]);
    expect((await peekLinkedCoach({ checkPlan: true }))?.hasPlan).toBe(false);
  });

  it('reads the schedule from today for two weeks, on the local calendar', async () => {
    svc.listMyCoaches.mockResolvedValue([link('c1', 'דנה')]);
    await peekLinkedCoach({ checkPlan: true, now: new Date(2026, 9, 29, 23, 30) });
    expect(svc.getMySchedule).toHaveBeenCalledWith('2026-10-29', '2026-11-12');
  });

  it('a failed plan read counts as no plan, and the coach is still returned', async () => {
    svc.listMyCoaches.mockResolvedValue([link('c1', 'דנה')]);
    svc.getMySchedule.mockRejectedValue(new Error('offline'));
    svc.listMyAssignments.mockRejectedValue(new Error('offline'));
    expect(await peekLinkedCoach({ checkPlan: true })).toEqual({
      coachId: 'c1',
      name: 'דנה',
      hasPlan: false,
    });
  });

  it('answers null instead of throwing when the coach read fails', async () => {
    svc.listMyCoaches.mockRejectedValue(new Error('Coach features require an online connection.'));
    expect(await peekLinkedCoach({ checkPlan: true })).toBeNull();
  });

  it('gives up after PEEK_WAIT_MS so onboarding is never held on a spinner', async () => {
    vi.useFakeTimers();
    svc.listMyCoaches.mockReturnValue(new Promise(() => {}));
    const pending = peekLinkedCoach();
    await vi.advanceTimersByTimeAsync(PEEK_WAIT_MS + 1);
    expect(await pending).toBeNull();
  });
});

describe('coachDisplayName', () => {
  it('trims, and turns empty or missing into null', () => {
    expect(coachDisplayName(' יעל ')).toBe('יעל');
    expect(coachDisplayName('')).toBeNull();
    expect(coachDisplayName(null)).toBeNull();
    expect(coachDisplayName(undefined)).toBeNull();
  });
});
