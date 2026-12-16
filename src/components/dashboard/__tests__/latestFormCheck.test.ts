import { beforeEach, describe, expect, it } from 'vitest';
import { FORM_CHECK_HISTORY_KEY, saveFormCheck } from '../../../services/formCheck/history';
import { RULE, type RuleId } from '../../../services/formCheck/rules';
import { FORM_RULE_RANK, readLatestFormCheckBadge } from '../latestFormCheck';

describe('latestFormCheck', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('keeps FORM_RULE_RANK in 100% parity with RULE in services/formCheck/rules.ts', () => {
    const canonicalIds = Object.keys(RULE).sort() as RuleId[];
    const localIds = Object.keys(FORM_RULE_RANK).sort() as RuleId[];
    expect(localIds).toEqual(canonicalIds);
    for (const id of canonicalIds) {
      expect(FORM_RULE_RANK[id]).toBe(RULE[id].rank);
    }
  });

  it('scores recent judged checks, ignores warmups/unjudged/stale entries, and survives bad JSON', () => {
    const now = new Date('2026-10-20T12:00:00.000Z');
    localStorage.setItem(FORM_CHECK_HISTORY_KEY, '{broken json');
    expect(readLatestFormCheckBadge(now)).toBeNull();

    localStorage.clear();
    // Stale entry (> 30 days)
    saveFormCheck({
      at: '2026-09-01T10:00:00.000Z',
      exercise: 'סקוואט',
      source: 'live',
      reps: 5,
      result: '5 חזרות',
      faults: [],
      repFaults: [[], [], [], [], []],
      judged: true,
    });
    expect(readLatestFormCheckBadge(now)).toBeNull();

    // Recent valid faulted entry (rank 2 = -38 penalty on 2 of 4 reps => avg 81 -> solid)
    saveFormCheck({
      at: '2026-10-19T10:00:00.000Z',
      exercise: 'סקוואט',
      source: 'live',
      reps: 4,
      result: '4 חזרות',
      faults: ['depth'],
      repFaults: [[], [], ['depth'], ['depth']],
      judged: true,
    });
    // Newer warmup should be ignored in favor of the judged working set
    saveFormCheck({
      at: '2026-10-20T10:00:00.000Z',
      exercise: 'דדליפט',
      source: 'live',
      reps: 5,
      result: 'חימום',
      faults: [],
      repFaults: [[], [], [], [], []],
      judged: true,
      warmup: true,
    });

    expect(readLatestFormCheckBadge(now)).toEqual({
      score: 81,
      exercise: 'סקוואט',
      grade: 'solid',
      at: '2026-10-19T10:00:00.000Z',
    });
  });
});
