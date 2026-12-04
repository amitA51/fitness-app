// ============================================================================
// COACH PLATFORM — who the trainee is linked to, for the first-run flow
// ============================================================================
// Onboarding needs two facts about a trainee who joined through an invite: the
// coach's name (for the "מחוברים ל..." line) and whether the coach already
// planned training for them (which decides how many questions are left).
//
// Read-only wrappers over the trainee-side services. Nothing here can learn a
// coach's name from a code BEFORE the invite is accepted: coach_invites is
// readable by its coach only (RLS), so the name comes from the link the accept
// just created.
//
// Every read is capped: onboarding waits on this, and a slow server must never
// hold a new user on a spinner. A failure reads as "nothing known".
// ============================================================================

import { logger } from '../../utils/logger';
import { withTimeout } from '../../utils/withTimeout';
import { listMyAssignments } from './assignmentService';
import { listMyCoaches } from './relationshipService';
import { getMySchedule } from './scheduleService';

/** How long onboarding waits for these reads before it carries on without them. */
export const PEEK_WAIT_MS = 3_000;

/** How far ahead a planned workout counts as "the coach planned the training". */
const PLAN_LOOKAHEAD_DAYS = 14;

export interface LinkedCoach {
  coachId: string;
  /** The coach's public name, or null when the profile has none. */
  name: string | null;
  /** A planned workout in the next two weeks, or an active program. */
  hasPlan: boolean;
}

function localDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** A public name worth showing: trimmed, never an empty string. */
export function coachDisplayName(raw: string | null | undefined): string | null {
  const name = raw?.trim() ?? '';
  return name.length > 0 ? name : null;
}

/** Whether the coach already scheduled a workout or assigned a program. */
async function coachHasPlan(now: Date): Promise<boolean> {
  const today = localDate(now);
  const until = localDate(new Date(now.getTime() + PLAN_LOOKAHEAD_DAYS * 86_400_000));
  const [schedule, assignments] = await Promise.all([
    getMySchedule(today, until).catch(() => []),
    listMyAssignments().catch(() => []),
  ]);
  return (
    schedule.some((row) => row.status === 'planned') ||
    assignments.some((a) => a.kind === 'program')
  );
}

/**
 * The coach this account is actively linked to, or null.
 *
 * `coachId` picks that coach when the trainee has several (the one whose
 * invite was just accepted). `checkPlan` adds the plan reads; a link created
 * seconds ago cannot have a plan yet, so the accept path skips them.
 */
export async function peekLinkedCoach(
  opts: { coachId?: string; checkPlan?: boolean; now?: Date } = {}
): Promise<LinkedCoach | null> {
  try {
    // One cap over both reads, run side by side: this is the longest a new
    // user can wait on a spinner before onboarding opens without the coach.
    const [links, hasPlan] = await withTimeout(
      Promise.all([
        listMyCoaches('active'),
        opts.checkPlan ? coachHasPlan(opts.now ?? new Date()) : Promise.resolve(false),
      ]),
      PEEK_WAIT_MS,
      'peekLinkedCoach'
    );
    const link = (opts.coachId && links.find((l) => l.coachId === opts.coachId)) || links[0];
    if (!link) return null;
    return {
      coachId: link.coachId,
      name: coachDisplayName(link.coachProfile?.displayName),
      hasPlan,
    };
  } catch (err) {
    // Offline, signed out, Supabase not configured, or the cap passed.
    logger.db.warn('peekLinkedCoach: no answer, carrying on without the coach', err);
    return null;
  }
}
