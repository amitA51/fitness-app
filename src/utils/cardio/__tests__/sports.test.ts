import { describe, expect, it } from 'vitest';
import {
  CARDIO_ACTIVITIES,
  CARDIO_GROUPS,
  DEFAULT_TOP_ACTIVITIES,
  buildCardioSession,
  cardioActivityConfig,
  cardioDiscipline,
  cardioDistance,
  cardioEffortOf,
  cardioMet,
  cardioPace,
  estimateCardioCalories,
  mostUsedActivities,
  totalsByActivity,
  weeklyCardio,
} from '..';
import type { CardioActivity, WorkoutSession } from '../../../types';

const NEW_SPORTS: readonly CardioActivity[] = [
  'yoga',
  'pilates',
  'stretching',
  'dance',
  'crossfit',
  'combat',
  'padel',
  'tennis',
  'soccer',
  'basketball',
  'climbing',
  'sup',
  'kayak',
  'surf',
  'ski',
];

const session = (
  activity: CardioActivity,
  durationSec: number,
  distanceKm: number | null,
  at: Date
): WorkoutSession =>
  buildCardioSession({ activity, startTime: at.toISOString(), durationSec, distanceKm });

describe('the activity table', () => {
  it('has a config, a group and a MET value for every new sport', () => {
    const groups = new Set(CARDIO_GROUPS.map((g) => g.id));
    for (const id of NEW_SPORTS) {
      const config = cardioActivityConfig(id);
      expect(config.id).toBe(id);
      expect(groups.has(config.group)).toBe(true);
      expect(cardioMet(id)).toBeGreaterThan(0);
    }
  });

  it('keeps every catalog name and id unique', () => {
    const ids = CARDIO_ACTIVITIES.map((a) => a.id);
    const names = CARDIO_ACTIVITIES.map((a) => a.catalogName);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(names).size).toBe(names.length);
  });

  it('puts something in each of the four groups', () => {
    expect(CARDIO_GROUPS.map((g) => g.title)).toEqual([
      'ריצה והליכה',
      'אופניים ומים',
      'סטודיו וכוח',
      'משחקים וספורט',
    ]);
    for (const g of CARDIO_GROUPS) {
      expect(CARDIO_ACTIVITIES.some((a) => a.group === g.id)).toBe(true);
    }
  });

  it('asks no distance where it means nothing, optional where it sometimes does', () => {
    for (const id of ['yoga', 'padel', 'combat', 'tennis', 'soccer'] as const) {
      expect(cardioActivityConfig(id).distance).toBe('none');
      expect(cardioActivityConfig(id).paceStyle).toBe('none');
    }
    expect(cardioActivityConfig('sup').distance).toBe('optional');
    expect(cardioActivityConfig('ski').distance).toBe('optional');
    expect(cardioActivityConfig('run').distance).toBe('main');
    // distanceMatters stays the "main" flag the older screens read.
    for (const a of CARDIO_ACTIVITIES) expect(a.distanceMatters).toBe(a.distance === 'main');
  });

  it('counts the new sports as "other", never as running', () => {
    for (const id of NEW_SPORTS) expect(cardioDiscipline(id, 12)).toBe('other');
  });
});

describe('MET calories (Compendium of Physical Activities, 2024)', () => {
  it('yoga, general (02175): 2.3 MET × 70 kg × 1 h = 161 kcal', () => {
    expect(estimateCardioCalories({ activity: 'yoga', durationSec: 3600, weightKg: 70 })).toBe(161);
  });

  it('padel, casual like paddleball (15500): 6.0 MET × 80 kg × 1.5 h = 720 kcal', () => {
    expect(estimateCardioCalories({ activity: 'padel', durationSec: 5400, weightKg: 80 })).toBe(
      720
    );
  });

  it('tennis, competitive when it was hard (15676): 8.0 MET × 70 kg × 1 h = 560 kcal', () => {
    expect(
      estimateCardioCalories({ activity: 'tennis', durationSec: 3600, weightKg: 70, effort: 8 })
    ).toBe(560);
  });

  it('grades a class by effort: power yoga costs more than a gentle one', () => {
    expect(cardioMet('yoga', { effort: 8 })).toBeGreaterThan(cardioMet('yoga', { effort: 2 }));
  });

  it('ignores a distance for a sport without one', () => {
    // A watch may report 3 km for a padel game; the MET does not change.
    expect(
      estimateCardioCalories({ activity: 'padel', durationSec: 3600, weightKg: 70, distanceKm: 3 })
    ).toBe(estimateCardioCalories({ activity: 'padel', durationSec: 3600, weightKg: 70 }));
  });
});

describe('sports without distance', () => {
  const at = new Date('2026-10-26T08:00:00');

  it('do not store a distance, even one that was typed or imported', () => {
    const s = session('padel', 3600, 3.2, at);
    expect(s.exercises[0]?.sets[0]?.distanceKm).toBeUndefined();
  });

  it('read back as zero distance even from an older record that kept one', () => {
    const s = session('yoga', 3600, null, at);
    const ex = s.exercises[0];
    if (!ex) throw new Error('expected an exercise');
    const withDistance = { ...ex, sets: ex.sets.map((set) => ({ ...set, distanceKm: 2.5 })) };
    expect(cardioEffortOf(withDistance)?.distanceKm).toBe(0);
    expect(cardioEffortOf(withDistance)?.durationSec).toBe(3600);
  });

  it('show no distance and no pace', () => {
    expect(cardioDistance('yoga', 2)).toBeNull();
    expect(cardioPace('padel', 2, 3600)).toBeNull();
    // A SUP outing keeps its distance and speed when there is one.
    expect(cardioDistance('sup', 4)).toEqual({ value: '4', unit: 'ק״מ' });
    expect(cardioPace('sup', 4, 3600)).toEqual({ value: '4.0', unit: 'קמ״ש' });
  });

  it('add time to the week but no kilometres', () => {
    const now = new Date('2026-10-28T12:00:00');
    const [week] = weeklyCardio(
      [
        session('run', 1800, 5, new Date('2026-10-26T07:00:00')),
        session('yoga', 3600, null, new Date('2026-10-27T18:00:00')),
        session('padel', 5400, 3, new Date('2026-10-27T20:00:00')),
      ],
      1,
      now
    );
    expect(week?.distanceKm).toBe(5);
    expect(week?.durationSec).toBe(1800 + 3600 + 5400);
    expect(week?.count).toBe(3);
  });
});

describe('mostUsedActivities', () => {
  it('starts a new user on the defaults', () => {
    expect(mostUsedActivities([])).toEqual(DEFAULT_TOP_ACTIVITIES);
    expect(DEFAULT_TOP_ACTIVITIES).toHaveLength(6);
  });

  it('puts the most logged first, a tie to the more recent, padded with defaults', () => {
    const top = mostUsedActivities(['padel', 'yoga', 'padel', 'swim', 'yoga', 'tennis']);
    expect(top.slice(0, 4)).toEqual(['yoga', 'padel', 'tennis', 'swim']);
    expect(top).toHaveLength(6);
    expect(new Set(top).size).toBe(6);
    expect(top.slice(4)).toEqual(['run', 'walk']);
  });
});

describe('totalsByActivity', () => {
  it('sums per sport, the most time first', () => {
    const totals = totalsByActivity([
      { activity: 'yoga', distanceKm: 0, durationSec: 3600 },
      { activity: 'padel', distanceKm: 0, durationSec: 5400 },
      { activity: 'yoga', distanceKm: 0, durationSec: 1200 },
    ]);
    expect(totals).toEqual([
      { activity: 'padel', count: 1, distanceKm: 0, durationSec: 5400 },
      { activity: 'yoga', count: 2, distanceKm: 0, durationSec: 4800 },
    ]);
  });
});
