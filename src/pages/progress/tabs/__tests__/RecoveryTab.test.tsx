import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type RecoveryLog, getLegacyRecoveryScore } from '../../../../services/bodyStatsService';
import { calculateTrainingLoad } from '../../../../services/trainingLoadService';
import { RecoveryTab } from '../RecoveryTab';
import { pickLatestRecoveryLog, recoveryGaugeLabel } from '../recoveryHelpers';

const makeLog = (overrides: Partial<RecoveryLog> = {}): RecoveryLog => ({
  id: 'rec-default',
  date: '2026-04-20',
  createdAt: '2026-04-20T08:00:00.000Z',
  sleepHours: 7,
  sleepQuality: 4,
  sorenessLevel: 4,
  energyLevel: 4,
  stressLevel: 4,
  tightAreas: [],
  ...overrides,
});

describe('pickLatestRecoveryLog', () => {
  it('returns null for an empty history', () => {
    expect(pickLatestRecoveryLog([])).toBeNull();
  });

  it('picks the newest log by date even when history is sorted ascending (oldest first)', () => {
    const oldest = makeLog({ id: 'old', date: '2026-04-18', sleepHours: 5 });
    const middle = makeLog({ id: 'mid', date: '2026-04-20', sleepHours: 6.5 });
    const newest = makeLog({ id: 'new', date: '2026-04-22', sleepHours: 8.5 });

    expect(pickLatestRecoveryLog([oldest, middle, newest])?.id).toBe('new');
    expect(pickLatestRecoveryLog([newest, oldest, middle])?.id).toBe('new');
  });

  it('breaks same-day ties using updatedAt / createdAt', () => {
    const morning = makeLog({
      id: 'morning',
      date: '2026-04-22',
      createdAt: '2026-04-22T07:00:00.000Z',
    });
    const evening = makeLog({
      id: 'evening',
      date: '2026-04-22',
      createdAt: '2026-04-22T07:00:00.000Z',
      updatedAt: '2026-04-22T19:00:00.000Z',
    });

    expect(pickLatestRecoveryLog([morning, evening])?.id).toBe('evening');
  });
});

describe('RecoveryTab', () => {
  it('passes the NEWEST history log (not history[0]) to ReadinessReadingCard when todayRecovery is null', () => {
    const oldest = makeLog({
      id: 'oldest',
      date: '2026-04-18',
      createdAt: '2026-04-18T08:00:00.000Z',
      sleepHours: 4.5,
      energyLevel: 1,
      sorenessLevel: 1,
      stressLevel: 1,
    });
    const newest = makeLog({
      id: 'newest',
      date: '2026-04-25',
      createdAt: '2026-04-25T08:00:00.000Z',
      sleepHours: 8.5,
      energyLevel: 5,
      sorenessLevel: 4,
      stressLevel: 5,
    });
    const history = [oldest, newest]; // ascending order, matching getRecoveryLogsByDateRange
    const load = calculateTrainingLoad([], history, {
      now: new Date('2026-04-26T12:00:00.000Z'),
    });

    render(
      <RecoveryTab
        todayRecovery={null}
        recoveryScore={null}
        weeklyRecovery={{
          avgSleep: 6.5,
          avgEnergy: 3,
          avgSoreness: 2.5,
          avgStress: 3,
          avgScore: 60,
        }}
        history={history}
        trainingLoad={load}
        onAdd={vi.fn()}
      />
    );

    const tray = screen.getByRole('group', { name: 'מדדי התאוששות אחרונים' });
    expect(tray).toHaveTextContent('8.5/8 שע׳');
    expect(tray).not.toHaveTextContent('4.5/8 שע׳');
    expect(tray).toHaveTextContent('לחץ');
  });

  it('renders all four breakdown cells including stress inside the recovery hero card', () => {
    const today = makeLog({
      id: 'today',
      date: '2026-04-26',
      sleepHours: 8,
      sleepQuality: 4,
      energyLevel: 4,
      sorenessLevel: 3,
      stressLevel: 5,
    });
    const score = getLegacyRecoveryScore(today);
    const load = calculateTrainingLoad([], [today], {
      now: new Date('2026-04-26T12:00:00.000Z'),
    });

    render(
      <RecoveryTab
        todayRecovery={today}
        recoveryScore={score}
        weeklyRecovery={{
          avgSleep: 8,
          avgEnergy: 4,
          avgSoreness: 3,
          avgStress: 5,
          avgScore: score.score,
        }}
        history={[today]}
        trainingLoad={load}
        onAdd={vi.fn()}
      />
    );

    const tray = screen.getByRole('group', { name: 'פירוט התאוששות' });
    expect(tray).toHaveTextContent('שינה');
    expect(tray).toHaveTextContent('8 שע׳');
    expect(tray).toHaveTextContent('אנרגיה');
    expect(tray).toHaveTextContent('כאב שרירים');
    expect(tray).toHaveTextContent('לחץ');
    expect(tray).toHaveTextContent(`${score.stressScore}%`);
    expect(tray.className).toContain('pg-recovery-tray');
  });

  it('aligns gauge sublabel with takeaway thresholds so score 75 reads מוכנות גבוהה (never בינונית)', () => {
    expect(recoveryGaugeLabel(90)).toBe('מוכנות מצוינת');
    expect(recoveryGaugeLabel(75)).toBe('מוכנות גבוהה');
    expect(recoveryGaugeLabel(70)).toBe('מוכנות גבוהה');
    expect(recoveryGaugeLabel(60)).toBe('מוכנות בינונית');
    expect(recoveryGaugeLabel(30)).toBe('נדרשת מנוחה');

    const today = makeLog({
      id: 'today-75',
      date: '2026-04-26',
      sleepHours: 7.8,
      sleepQuality: 4,
      energyLevel: 4,
      sorenessLevel: 4,
      stressLevel: 4,
    });
    const score = getLegacyRecoveryScore(today);
    expect(score.score).toBe(75);
    const load = calculateTrainingLoad([], [today], {
      now: new Date('2026-04-26T12:00:00.000Z'),
    });

    render(
      <RecoveryTab
        todayRecovery={today}
        recoveryScore={score}
        weeklyRecovery={{
          avgSleep: 7.8,
          avgEnergy: 4,
          avgSoreness: 4,
          avgStress: 4,
          avgScore: 75,
        }}
        history={[today]}
        trainingLoad={load}
        onAdd={vi.fn()}
      />
    );

    expect(screen.getByText(/הגוף מוכן לאימון אינטנסיבי/)).toBeInTheDocument();
    expect(screen.getAllByText('מוכנות גבוהה').length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText('בינונית')).toBeNull();
  });
});
