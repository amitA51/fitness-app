// ============================================================================
// "/" (RoleHome) never waits on the role reads and is Personal-First by default.
//
// Every account — including coach accounts — lands directly on Dashboard unless
// the user is a coach AND has explicitly enabled the Coach Workspace shell pref.
// ============================================================================

import { render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setCoachWorkspaceEnabled } from '../services/coach/coachWorkspacePrefs';

let coachState = { isCoach: false, loading: true };

vi.mock('../contexts/CoachContext', () => ({
  CoachProvider: ({ children }: { children: unknown }) => children,
  useCoach: () => coachState,
}));

vi.mock('../pages/Dashboard', () => ({
  default: () => <div>DASHBOARD</div>,
}));

import { RoleHome } from '../AppRouter';

function renderHome() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Suspense fallback={<div>LAZY</div>}>
        <Routes>
          <Route path="/" element={<RoleHome />} />
          <Route path="/coach" element={<div>COACH HOME</div>} />
        </Routes>
      </Suspense>
    </MemoryRouter>
  );
}

beforeEach(() => {
  localStorage.clear();
  coachState = { isCoach: false, loading: true };
});

describe('RoleHome', () => {
  it('renders the Dashboard while the role is still loading for a non-coach cached role', async () => {
    coachState = { isCoach: false, loading: true };

    renderHome();

    expect(await screen.findByText('DASHBOARD')).toBeInTheDocument();
    expect(screen.queryByText('COACH HOME')).not.toBeInTheDocument();
  });

  it('keeps a coach account on personal Dashboard by default (Personal-First Solo Mode)', async () => {
    coachState = { isCoach: true, loading: false };

    renderHome();

    expect(await screen.findByText('DASHBOARD')).toBeInTheDocument();
    expect(screen.queryByText('COACH HOME')).not.toBeInTheDocument();
  });

  it('sends a coach straight to /coach only when Coach Workspace mode is enabled', () => {
    coachState = { isCoach: true, loading: true };
    setCoachWorkspaceEnabled(true);

    renderHome();

    expect(screen.getByText('COACH HOME')).toBeInTheDocument();
    expect(screen.queryByText('DASHBOARD')).not.toBeInTheDocument();
  });

  it('renders the Dashboard for a trainee even if Coach Workspace pref is set in storage', async () => {
    coachState = { isCoach: false, loading: false };
    setCoachWorkspaceEnabled(true);

    renderHome();

    expect(await screen.findByText('DASHBOARD')).toBeInTheDocument();
    expect(screen.queryByText('COACH HOME')).not.toBeInTheDocument();
  });
});
