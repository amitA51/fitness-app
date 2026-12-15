// ============================================================================
// PROGRAM BUILDER — async assign & calendar-scheduling actions
// ============================================================================

import { assignProgramToGroup, createAssignment } from '../../services/coach/assignmentService';
import { upsertClientTemplate } from '../../services/coach/coachApi';
import { scheduleProgramWeek } from '../../services/coach/scheduleService';
import type { WorkoutTemplate } from '../../types';
import type { ScheduleDayRef } from './ProgramScheduleStep';
import {
  DAYS_PER_WEEK,
  MAX_SCHEDULE_WEEKS,
  MIN_SCHEDULE_WEEKS,
  type ProgramDay,
  addDaysStr,
  buildTemplate,
} from './programBuilderUtils';

export async function persistClientProgram(params: {
  clientId: string;
  programName: string;
  days: readonly ProgramDay[];
  templateIdForDay: (dayIdx: number) => string;
}): Promise<{ assignmentId: string; dayRefs: ScheduleDayRef[] }> {
  const { clientId, programName, days, templateIdForDay } = params;
  const prepared: WorkoutTemplate[] = [];
  for (let i = 0; i < days.length; i++) {
    const day = days[i];
    if (day) prepared.push(buildTemplate(day, programName, templateIdForDay(i)));
  }
  const upsertResults = await Promise.all(
    prepared.map((tpl) => upsertClientTemplate(clientId, tpl))
  );
  const firstFailed = upsertResults.find((res) => res.error);
  if (firstFailed?.error) throw new Error(firstFailed.error);

  const dayRefs: ScheduleDayRef[] = prepared.map((tpl) => ({
    templateId: tpl.id,
    name: tpl.name,
  }));
  const assignment = await createAssignment({
    kind: 'program',
    title: programName || 'תוכנית אימון',
    templateId: dayRefs[0]?.templateId ?? null,
    clientId,
    payload: { programName: programName || 'תוכנית אימון', days: dayRefs },
  });
  return { assignmentId: assignment.id, dayRefs };
}

export async function persistGroupProgram(params: {
  groupId: string;
  programName: string;
  days: readonly ProgramDay[];
}): Promise<{ ok: boolean; toastMessage: string; toastKind: 'success' | 'error' }> {
  const { groupId, programName, days } = params;
  const result = await assignProgramToGroup({
    groupId,
    programName: programName || 'תוכנית אימון',
    days: days.map((day) => ({
      name: day.name,
      template: buildTemplate(day, programName),
    })),
  });
  if (result.memberCount === 0) {
    return { ok: false, toastMessage: 'אין מתאמנים פעילים בקבוצה', toastKind: 'error' };
  }
  const succeeded = result.memberCount - result.failures.length;
  if (succeeded === 0 || result.assignmentId === null) {
    return { ok: false, toastMessage: 'שיוך התוכנית לקבוצה נכשל', toastKind: 'error' };
  }
  return {
    ok: true,
    toastMessage:
      result.failures.length > 0
        ? `התוכנית שויכה ל-⁨${succeeded}⁩ מתוך ⁨${result.memberCount}⁩`
        : 'התוכנית שויכה לקבוצה',
    toastKind: 'success',
  };
}

export async function scheduleClientProgramWeeks(params: {
  clientId: string;
  assignmentId: string;
  dayRefs: readonly ScheduleDayRef[];
  dayWeekdays: readonly number[];
  weekStart: string;
  weeksCountRaw: string;
}): Promise<
  | { status: 'validation_error'; error: string }
  | { status: 'all_failed'; error: string }
  | { status: 'ok'; toastMessage: string }
> {
  const { clientId, assignmentId, dayRefs, dayWeekdays, weekStart, weeksCountRaw } = params;
  const weeks = Math.floor(Number(weeksCountRaw));
  if (!Number.isFinite(weeks) || weeks < MIN_SCHEDULE_WEEKS || weeks > MAX_SCHEDULE_WEEKS) {
    return { status: 'validation_error', error: 'מספר השבועות חייב להיות בין 1 ל-12' };
  }
  if (!weekStart) {
    return { status: 'validation_error', error: 'יש לבחור תאריך התחלה' };
  }

  const dayMap = dayRefs.map((d, i) => ({
    templateId: d.templateId,
    name: d.name,
    weekday: dayWeekdays[i] ?? i % DAYS_PER_WEEK,
  }));
  const weekResults = await Promise.all(
    Array.from({ length: weeks }, (_, w) =>
      scheduleProgramWeek(clientId, {
        assignmentId,
        weekStart: addDaysStr(weekStart, w * DAYS_PER_WEEK),
        dayMap,
        weeks: 1,
      })
    )
  );
  let failedWeeks = 0;
  for (const res of weekResults) {
    if (res.error) failedWeeks++;
  }
  if (failedWeeks === 0) {
    return { status: 'ok', toastMessage: 'התוכנית שובצה ביומן המתאמן' };
  }
  if (failedWeeks < weeks) {
    return {
      status: 'ok',
      toastMessage: `שובצו ⁨${weeks - failedWeeks}⁩ מתוך ⁨${weeks}⁩ שבועות`,
    };
  }
  return { status: 'all_failed', error: 'השיבוץ ליומן נכשל. אפשר לנסות שוב או לדלג.' };
}
