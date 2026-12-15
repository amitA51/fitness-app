// Coach home "דורשים טיפול היום" must name the same trainees, in the same words,
// as the roster: a trainee who trains but skips most planned workouts is at
// risk by the roster's rule, though only 2 days passed since their last workout.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

const client = (id: string, name: string) => ({
  id: `link-${id}`,
  clientId: id,
  status: 'active',
  clientProfile: { displayName: name },
});
const analytics = (days: number) => ({
  level: days >= 14 ? 'inactive' : days >= 8 ? 'at_risk' : 'active',
  daysSinceActivity: days,
  sessionsLast7: days < 7 ? 1 : 0,
  sessionsLast30: 4,
  lastActivityAt: null,
  weeklyVolume: [],
});
const standing = (bucket: string, reason: string) => ({
  bucket,
  reason,
  adherence7: { due: 0, completed: 0, percent: null },
  adherence30: { due: 0, completed: 0, percent: null },
  programEnd: null,
});

const ROSTER = [
  {
    client: client('noa', 'נועה'),
    analytics: analytics(2),
    standing: standing('at_risk', '3 מתוך 10 אימונים בחודש'),
  },
  { client: client('dan', 'דן'), analytics: analytics(1), standing: standing('on_track', '') },
];

vi.mock('../../../services/coach/relationshipService', () => ({
  listClients: vi.fn(async () => ROSTER.map((r) => r.client)),
  getSeatUsage: vi.fn(async () => ({ used: 2, limit: 5, full: false })),
}));
vi.mock('../../../services/coach/coachAnalytics', async (orig) => ({
  ...(await orig<typeof import('../../../services/coach/coachAnalytics')>()),
  getClientsRoster: vi.fn(async () => ROSTER),
  getScheduledTodayByClient: vi.fn(async () => ({})),
}));
vi.mock('../../../services/coach/messageService', () => ({
  getUnreadCountByClient: vi.fn(async () => ({})),
}));
vi.mock('../../../services/coach/checkInService', () => ({
  getRecentCheckInFlags: vi.fn(async () => new Set()),
}));
vi.mock('../../../contexts/CoachContext', () => ({
  useCoach: () => ({ coachProfile: null, loading: false }),
}));
vi.mock('../../../hooks/useUnreadMessages', () => ({ useUnreadMessages: () => 0 }));

import CoachHome from '../CoachHome';

describe('CoachHome attention list', () => {
  it('flags the roster at-risk trainee with the roster reason, and not the on-track one', async () => {
    render(
      <MemoryRouter>
        <CoachHome />
      </MemoryRouter>
    );
    expect(await screen.findByText('3 מתוך 10 אימונים בחודש')).toBeInTheDocument();
    expect(screen.getByText('נועה')).toBeInTheDocument();
    expect(screen.queryByText('דן')).not.toBeInTheDocument();
  });
});
