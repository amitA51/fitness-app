import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { emitProgramProgressUpdated } from '../../services/dataEvents';
import { ProgramCard } from './ProgramCard';

// ProgramCard resolves synchronously on first paint from compact metadata plus
// localStorage progress — eliminating mount skeleton flash / CLS while never
// importing the 339 kB generated exercise catalog.

const PROGRESS_KEY = 'bbt_program_progress_v1';

afterEach(() => {
  localStorage.clear();
});

const renderCard = () =>
  render(
    <MemoryRouter>
      <ProgramCard />
    </MemoryRouter>
  );

describe('ProgramCard — synchronous metadata-only rendering', () => {
  it('renders the not-started invitation synchronously with no aria-busy skeleton or silent enrollment', () => {
    const { container } = renderCard();

    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(
      screen.getByRole('button', { name: 'התחלת תוכנית האימון בת 12 השבועות' })
    ).toBeInTheDocument();
    expect(localStorage.getItem(PROGRESS_KEY)).toBeNull();
  });

  it('renders the active state synchronously when progress is saved', () => {
    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        programId: 'bbt',
        startedAt: new Date().toISOString(),
        currentWeek: 1,
        currentDayIndex: 0,
        completed: [],
        pending: null,
        status: 'active',
      })
    );

    const { container } = renderCard();

    expect(container.querySelector('[aria-busy="true"]')).toBeNull();
    expect(screen.getByRole('region', { name: 'תוכנית האימון' })).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'התקדמות בתוכנית האימון' })).toHaveAttribute(
      'aria-valuenow',
      '0'
    );
    expect(screen.getByRole('button', { name: 'המשך לתוכנית האימון' })).toBeInTheDocument();
  });

  it('renders the completed state and refreshes live when program progress updates', () => {
    renderCard();
    expect(
      screen.getByRole('button', { name: 'התחלת תוכנית האימון בת 12 השבועות' })
    ).toBeInTheDocument();

    localStorage.setItem(
      PROGRESS_KEY,
      JSON.stringify({
        programId: 'bbt',
        startedAt: new Date().toISOString(),
        currentWeek: 12,
        currentDayIndex: 4,
        completed: [],
        pending: null,
        status: 'completed',
      })
    );

    act(() => {
      emitProgramProgressUpdated();
    });

    expect(screen.getByRole('region', { name: 'תוכנית האימון' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'פתיחת תוכנית האימון' })).toBeInTheDocument();
  });
});
