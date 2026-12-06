// @vitest-environment node

import { act, fireEvent, render } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { builtinEnvironments } from 'vitest/environments';
import {
  FLUSH_WORKOUT_DRAFT_EVENT,
  PWAUpdatePrompt,
  WORKOUT_LIFECYCLE_EVENT,
  isActiveSessionInProgress,
} from '../PWAUpdatePrompt';

type SwFlag = [boolean, (value: boolean) => void];

// Vitest config intentionally omits VitePWA; running in node (SSR transformMode)
// lets Vite pass the unresolved virtual module through to vi.mock, while
// builtinEnvironments.jsdom provides the DOM globals needed for rendering.
let jsdomEnv: Awaited<ReturnType<typeof builtinEnvironments.jsdom.setup>> | null = null;

beforeAll(async () => {
  jsdomEnv = await builtinEnvironments.jsdom.setup(globalThis, {});
});

afterAll(async () => {
  await jsdomEnv?.teardown(globalThis);
  jsdomEnv = null;
});

const pwaState = vi.hoisted(() => ({
  needRefresh: false,
  setNeedRefresh: vi.fn(),
  updateServiceWorker: vi.fn(async (_reloadPage?: boolean) => {}),
}));

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    needRefresh: [pwaState.needRefresh, pwaState.setNeedRefresh] as SwFlag,
    offlineReady: [false, vi.fn()] as SwFlag,
    updateServiceWorker: (reloadPage?: boolean) => pwaState.updateServiceWorker(reloadPage),
  }),
}));

const ACTIVE_WORKOUT_KEY = 'active_workout_v3_state';
const CARDIO_LIVE_KEY = 'cardio_live_v1';

const activeWorkoutDraft = JSON.stringify({
  finalized: false,
  exercises: [{ id: 'ex-1', name: 'סקוואט', sets: [] }],
});

describe('isActiveSessionInProgress', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('returns false on a non-workout route with no active drafts', () => {
    expect(isActiveSessionInProgress()).toBe(false);
  });

  it('returns true on /workout, /cardio/live, and /cardio/log routes', () => {
    for (const path of ['/workout', '/workout/active', '/cardio/live', '/cardio/log']) {
      window.history.pushState({}, '', path);
      expect(isActiveSessionInProgress()).toBe(true);
    }
  });

  it('returns true when active_workout_v3_state holds an active workout with exercises', () => {
    localStorage.setItem(ACTIVE_WORKOUT_KEY, activeWorkoutDraft);
    expect(isActiveSessionInProgress()).toBe(true);
  });

  it('returns false when workout draft is finalized, empty, or corrupt JSON', () => {
    localStorage.setItem(
      ACTIVE_WORKOUT_KEY,
      JSON.stringify({ finalized: true, exercises: [{ id: 'ex-1' }] })
    );
    expect(isActiveSessionInProgress()).toBe(false);

    localStorage.setItem(ACTIVE_WORKOUT_KEY, JSON.stringify({ finalized: false, exercises: [] }));
    expect(isActiveSessionInProgress()).toBe(false);

    localStorage.setItem(ACTIVE_WORKOUT_KEY, '{not-valid-json');
    expect(isActiveSessionInProgress()).toBe(false);
  });

  it('returns true when cardio_live_v1 snapshot is present', () => {
    localStorage.setItem(CARDIO_LIVE_KEY, JSON.stringify({ version: 1, phase: 'running' }));
    expect(isActiveSessionInProgress()).toBe(true);
  });
});

describe('PWAUpdatePrompt', () => {
  beforeEach(() => {
    pwaState.needRefresh = false;
    pwaState.setNeedRefresh.mockReset();
    pwaState.updateServiceWorker.mockReset();
    pwaState.updateServiceWorker.mockResolvedValue(undefined);
    localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  afterEach(() => {
    localStorage.clear();
    window.history.pushState({}, '', '/');
  });

  it('renders nothing when no update is waiting', () => {
    const { container } = render(<PWAUpdatePrompt />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders on non-workout routes without positive Hebrew letterSpacing', () => {
    pwaState.needRefresh = true;
    const { getByRole, getByText } = render(<PWAUpdatePrompt />);

    const label = getByText('גרסה חדשה זמינה');
    expect(label).toBeInTheDocument();
    expect(label.style.letterSpacing).toBe('');
    expect(getByRole('button', { name: 'רענון' })).toBeInTheDocument();
  });

  it('defers during /workout and surfaces immediately on popstate back to /', () => {
    window.history.pushState({}, '', '/workout');
    pwaState.needRefresh = true;

    const { container, getByText } = render(<PWAUpdatePrompt />);
    expect(container).toBeEmptyDOMElement();
    expect(pwaState.updateServiceWorker).not.toHaveBeenCalled();

    act(() => {
      window.history.pushState({}, '', '/');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });

    expect(getByText('גרסה חדשה זמינה')).toBeInTheDocument();
    expect(pwaState.updateServiceWorker).not.toHaveBeenCalled();
  });

  it('defers while a workout draft exists and surfaces on workout-lifecycle event', () => {
    localStorage.setItem(ACTIVE_WORKOUT_KEY, activeWorkoutDraft);
    pwaState.needRefresh = true;

    const { container, getByText } = render(<PWAUpdatePrompt />);
    expect(container).toBeEmptyDOMElement();

    act(() => {
      localStorage.removeItem(ACTIVE_WORKOUT_KEY);
      window.dispatchEvent(new CustomEvent(WORKOUT_LIFECYCLE_EVENT));
    });

    expect(getByText('גרסה חדשה זמינה')).toBeInTheDocument();
  });

  it('defers while cardio_live_v1 exists and surfaces on storage event', () => {
    localStorage.setItem(CARDIO_LIVE_KEY, JSON.stringify({ version: 1, phase: 'running' }));
    pwaState.needRefresh = true;

    const { container, getByText } = render(<PWAUpdatePrompt />);
    expect(container).toBeEmptyDOMElement();

    act(() => {
      localStorage.removeItem(CARDIO_LIVE_KEY);
      window.dispatchEvent(new StorageEvent('storage', { key: CARDIO_LIVE_KEY }));
    });

    expect(getByText('גרסה חדשה זמינה')).toBeInTheDocument();
  });

  it('dispatches sparkos:flush-workout-draft before calling updateServiceWorker(true)', () => {
    pwaState.needRefresh = true;
    const callOrder: string[] = [];

    const onFlush = () => {
      callOrder.push('flush');
    };
    window.addEventListener(FLUSH_WORKOUT_DRAFT_EVENT, onFlush);
    pwaState.updateServiceWorker.mockImplementation(async () => {
      callOrder.push('updateSW');
    });

    try {
      const { getByRole } = render(<PWAUpdatePrompt />);
      fireEvent.click(getByRole('button', { name: 'רענון' }));

      expect(callOrder).toEqual(['flush', 'updateSW']);
      expect(pwaState.updateServiceWorker).toHaveBeenCalledWith(true);
    } finally {
      window.removeEventListener(FLUSH_WORKOUT_DRAFT_EVENT, onFlush);
    }
  });

  it('dismisses the banner without reloading when clicking close', () => {
    pwaState.needRefresh = true;
    const { getByRole } = render(<PWAUpdatePrompt />);

    fireEvent.click(getByRole('button', { name: 'התעלם מעדכון' }));

    expect(pwaState.setNeedRefresh).toHaveBeenCalledWith(false);
    expect(pwaState.updateServiceWorker).not.toHaveBeenCalled();
  });
});
