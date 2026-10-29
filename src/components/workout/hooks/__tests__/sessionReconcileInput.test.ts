// A coach's planned workout becomes "done" only if the save tells the schedule
// which template the trainee ran. The session builder always writes
// templateId: null, so the runner's template must win.
import { describe, expect, it } from 'vitest';
import { sessionReconcileInput } from '../useWorkoutSave';

const session = {
  id: 's1',
  startTime: '2026-10-29T06:30:00.000Z',
  status: 'completed' as const,
  templateId: null,
};

describe('sessionReconcileInput', () => {
  it('attributes the session to the template the runner was started from', () => {
    expect(sessionReconcileInput(session, 'tpl-coach-1')).toEqual({
      id: 's1',
      startTime: '2026-10-29T06:30:00.000Z',
      status: 'completed',
      templateId: 'tpl-coach-1',
    });
  });

  it('keeps a template the session itself carries when the runner had none', () => {
    expect(sessionReconcileInput({ ...session, templateId: 'tpl-own' }, undefined).templateId).toBe(
      'tpl-own'
    );
  });

  it('a free workout has no template', () => {
    expect(sessionReconcileInput(session, undefined).templateId).toBeNull();
  });
});
