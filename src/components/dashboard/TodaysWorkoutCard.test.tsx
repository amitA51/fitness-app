// ============================================================================
// TodaysWorkoutCard — coach-scheduled day on the trainee home
// ============================================================================
// "Start" used to wait for a full fetch of every template before navigating,
// and the card opened a Realtime channel for every signed-in user.
// ============================================================================

import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  navigate: vi.fn(),
  linkState: { coachIds: ['coach-1'] } as { coachIds: string[] } | null,
  subscribeToUserTable: vi.fn(() => () => {}),
  prepareTemplateForStart: vi.fn(async () => 'local' as const),
  markScheduleStatus: vi.fn(async (): Promise<{ error: string | null }> => ({ error: null })),
  undoScheduleSkip: vi.fn(async (): Promise<{ error: string | null }> => ({ error: null })),
  showToast: vi.fn(),
  /** Status the next schedule read returns for the one row. */
  status: 'planned' as 'planned' | 'skipped' | 'done',
}));

vi.mock('../ui/GlobalToast', () => ({ showToast: mocks.showToast }));

vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router-dom')>()),
  useNavigate: () => mocks.navigate,
}));
vi.mock('../../services/supabaseAuth', () => ({ getCurrentUser: async () => ({ id: 'user-1' }) }));
vi.mock('../../services/coach/messageService', () => ({
  getCoachLinkState: async () => mocks.linkState,
}));
vi.mock('../../services/coach/realtime', () => ({
  subscribeToUserTable: mocks.subscribeToUserTable,
}));
vi.mock('../../services/coach/scheduleService', () => ({
  getTodaysScheduledWorkouts: async () => [
    {
      id: 'w1',
      coachId: 'coach-1',
      userId: 'user-1',
      templateId: 't1',
      assignmentId: null,
      scheduledDate: '2026-10-22',
      title: 'רגליים',
      status: mocks.status,
      sessionId: null,
      completedAt: null,
    },
  ],
  markScheduleStatus: mocks.markScheduleStatus,
  undoScheduleSkip: mocks.undoScheduleSkip,
}));
vi.mock('../../services/supabaseSyncOrchestrator', () => ({
  prepareTemplateForStart: mocks.prepareTemplateForStart,
}));

import { COACH_LINK_STATE_EVENT } from '../../services/coach/coachLinkEvents';
import { TodaysWorkoutCard } from './TodaysWorkoutCard';

const renderCard = () =>
  render(
    <MemoryRouter>
      <TodaysWorkoutCard />
    </MemoryRouter>
  );

beforeEach(() => {
  vi.clearAllMocks();
  mocks.linkState = { coachIds: ['coach-1'] };
  mocks.status = 'planned';
  mocks.prepareTemplateForStart.mockResolvedValue('local');
  mocks.markScheduleStatus.mockImplementation(async () => {
    mocks.status = 'skipped';
    return { error: null };
  });
  mocks.undoScheduleSkip.mockImplementation(async () => {
    mocks.status = 'planned';
    return { error: null };
  });
});

/** The action of the "דילגתם על האימון" toast, as the user would tap it. */
const undoAction = (): (() => void) => {
  const call = mocks.showToast.mock.calls.find(([text]) => text === 'דילגתם על האימון');
  const options = call?.[1] as { action?: { label: string; onClick: () => void } } | undefined;
  if (!options?.action) throw new Error('no undo offered');
  expect(options.action.label).toBe('ביטול');
  return options.action.onClick;
};

describe('TodaysWorkoutCard', () => {
  it('marks the workout skipped and offers to undo it', async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: 'דלגו על רגליים' }));

    await waitFor(() => expect(mocks.markScheduleStatus).toHaveBeenCalledWith('w1', 'skipped'));
    expect(await screen.findByText('דולג')).toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        'דילגתם על האימון',
        expect.objectContaining({ variant: 'info', duration: 6000 })
      )
    );
    expect(mocks.undoScheduleSkip).not.toHaveBeenCalled();
  });

  it('undo puts the workout back to planned', async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: 'דלגו על רגליים' }));
    await screen.findByText('דולג');
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalled());

    act(() => undoAction()());

    await waitFor(() => expect(mocks.undoScheduleSkip).toHaveBeenCalledWith('w1'));
    // Start and skip are offered again.
    expect(await screen.findByRole('button', { name: 'התחילו את רגליים' })).toBeEnabled();
    expect(screen.queryByText('דולג')).toBeNull();
  });

  it('says so when the undo did not reach the server', async () => {
    mocks.undoScheduleSkip.mockResolvedValueOnce({ error: 'network' });
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: 'דלגו על רגליים' }));
    await screen.findByText('דולג');
    await waitFor(() => expect(mocks.showToast).toHaveBeenCalled());

    act(() => undoAction()());

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        'ביטול הדילוג לא נשמר. בדקו את החיבור ונסו שוב.',
        'error'
      )
    );
    expect(screen.getByText('דולג')).toBeInTheDocument();
  });

  it('says so when the skip did not reach the server', async () => {
    // markScheduleStatus answers a failed write with { error }, it does not throw.
    mocks.markScheduleStatus.mockResolvedValueOnce({ error: 'network' });
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: 'דלגו על רגליים' }));

    await waitFor(() =>
      expect(mocks.showToast).toHaveBeenCalledWith(
        'הדילוג לא נשמר. בדקו את החיבור ונסו שוב.',
        'error'
      )
    );
    // The row is still offered: start and skip are both there to try again.
    expect(screen.getByRole('button', { name: 'דלגו על רגליים' })).toBeEnabled();
    // No undo is offered for a skip that never happened.
    expect(mocks.showToast).not.toHaveBeenCalledWith('דילגתם על האימון', expect.anything());
  });
  it('starts at once when the workout is ready', async () => {
    const user = userEvent.setup();
    renderCard();

    await user.click(await screen.findByRole('button', { name: 'התחילו את רגליים' }));

    expect(mocks.prepareTemplateForStart).toHaveBeenCalledWith('t1');
    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/workout/t1'));
  });

  it('shows an inline error with a retry when the workout cannot be loaded', async () => {
    const user = userEvent.setup();
    mocks.prepareTemplateForStart.mockRejectedValueOnce(new Error('did not settle'));
    renderCard();

    await user.click(await screen.findByRole('button', { name: 'התחילו את רגליים' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'לא הצלחנו לטעון את האימון. בדקו את החיבור ונסו שוב.'
    );
    expect(mocks.navigate).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'נסו שוב' }));

    await waitFor(() => expect(mocks.navigate).toHaveBeenCalledWith('/workout/t1'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('subscribes to schedule changes only for a trainee with a coach', async () => {
    renderCard();
    await screen.findByText('רגליים');
    await waitFor(() =>
      expect(mocks.subscribeToUserTable).toHaveBeenCalledWith(
        'workout_schedule',
        'user-1',
        expect.any(Function)
      )
    );
  });

  it('opens no channel when nobody can change the schedule', async () => {
    mocks.linkState = { coachIds: [] };
    renderCard();
    await screen.findByText('רגליים');
    // Give the post-load subscription step a chance to run.
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(mocks.subscribeToUserTable).not.toHaveBeenCalled();
  });

  it('opens the schedule channel when a coach link appears after the first load', async () => {
    mocks.linkState = { coachIds: [] };
    renderCard();
    await screen.findByText('רגליים');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(mocks.subscribeToUserTable).not.toHaveBeenCalled();

    // An invite accepted on this device (or a failed probe that now has an answer).
    mocks.linkState = { coachIds: ['coach-1'] };
    act(() => {
      window.dispatchEvent(new Event(COACH_LINK_STATE_EVENT));
    });

    await waitFor(() =>
      expect(mocks.subscribeToUserTable).toHaveBeenCalledWith(
        'workout_schedule',
        'user-1',
        expect.any(Function)
      )
    );
  });

  it('closes the channel when the coach link ends', async () => {
    const unsubscribe = vi.fn();
    mocks.subscribeToUserTable.mockReturnValueOnce(unsubscribe);
    renderCard();
    await waitFor(() => expect(mocks.subscribeToUserTable).toHaveBeenCalledOnce());

    mocks.linkState = { coachIds: [] };
    act(() => {
      window.dispatchEvent(new Event(COACH_LINK_STATE_EVENT));
    });

    await waitFor(() => expect(unsubscribe).toHaveBeenCalledOnce());
  });
});
