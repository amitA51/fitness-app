// ============================================================================
// T-142 — Settings: what a GUEST sees vs a SIGNED-IN account, and the order.
// ============================================================================
// Before T-142 a guest was shown cloud controls that could not work: a
// "סנכרון מלא" card with a disabled button, two disabled one-way sync buttons,
// a public-profile expander that opened onto "available after sign-in", an
// always-empty blocked-users card, and an account-deletion card whose only
// content said it was unavailable. The account card's sign-in entry is the one
// place a guest is told what an account adds.
//
// Sections are stubbed to markers (their own behaviour is tested beside them);
// AdvancedSection is REAL so the disclosure behaviour is what ships.
// ============================================================================

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppAdminState } from '../../hooks/useIsAppAdmin';

const adminState: AppAdminState = { isAdmin: false, loading: false };
vi.mock('../../hooks/useIsAppAdmin', () => ({ useIsAppAdmin: () => adminState }));

const auth = vi.hoisted(() => ({ email: null as string | null }));

vi.mock('../settings/hooks/useSettingsState', () => ({
  useSettingsState: () => ({
    authEmail: auth.email,
    setAuthEmail: vi.fn(),
    profile: {},
    updateProfile: vi.fn(),
    commitProfile: vi.fn(),
    profileSaved: false,
    workoutPrefs: {},
    commitWorkout: vi.fn(),
    workoutSaved: false,
    notificationConfig: {},
    toggleNotification: vi.fn(),
    notificationsSaved: false,
    pushEnabled: false,
    togglePush: vi.fn(),
    weeklyReport: '',
    setWeeklyReport: vi.fn(),
    copiedReport: false,
    setCopiedReport: vi.fn(),
  }),
}));

vi.mock('../settings/hooks/useCloudSync', () => ({
  useCloudSync: () => ({
    cloudConnected: true,
    isSyncingUp: false,
    isSyncingDown: false,
    isSyncingAll: false,
    syncMessage: null,
    pendingSyncCount: 0,
    lastSyncTime: null,
    handleSyncToCloud: vi.fn(),
    handlePullFromCloud: vi.fn(),
    handleSyncAll: vi.fn(),
  }),
}));

vi.mock('../../lib/supabase', () => ({ isSupabaseConfigured: () => true }));
vi.mock('../../services/settingsService', () => ({ deleteAllUserData: vi.fn() }));
vi.mock('../../services/supabaseAuth', () => ({ signOut: vi.fn() }));
vi.mock('../../utils/logger', () => ({
  logger: { app: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } },
}));
vi.mock('../../components/ui/PageHeader', () => ({ default: () => null }));
vi.mock('../../components/ui/ConfirmDialog', () => ({ ConfirmDialog: () => null }));

// Marker stubs. `vi.mock` is hoisted and needs literal paths, so one per line.
vi.mock('../settings/sections/AccountSection', () => ({
  AccountSection: () => <div data-testid="account" />,
}));
vi.mock('../settings/sections/BackupSection', () => ({
  BackupSection: () => <div data-testid="backup" />,
}));
vi.mock('../settings/sections/BlockedUsersSection', () => ({
  BlockedUsersSection: () => <div data-testid="blocked" />,
}));
vi.mock('../settings/sections/CloudSyncDirectional', () => ({
  CloudSyncDirectional: () => <div data-testid="sync-directional" />,
}));
vi.mock('../settings/sections/CloudSyncSection', () => ({
  CloudSyncSection: () => <div data-testid="sync" />,
}));
vi.mock('../settings/sections/CoachSection', () => ({
  CoachSection: () => <div data-testid="coach" />,
}));
vi.mock('../settings/sections/DangerZoneSection', () => ({
  DangerZoneSection: () => <div data-testid="danger" />,
}));
vi.mock('../settings/sections/DataAboutSection', () => ({ DataAboutSection: () => null }));
vi.mock('../settings/sections/GuidanceSection', () => ({
  GuidanceSection: () => <div data-testid="guidance" />,
}));
vi.mock('../settings/sections/LegalLinksSection', () => ({
  LegalLinksSection: () => <div data-testid="legal" />,
}));
vi.mock('../settings/sections/NotificationsSection', () => ({
  NotificationsSection: ({ signedIn }: { signedIn?: boolean }) => (
    <div data-testid="notifications" data-signed-in={String(Boolean(signedIn))} />
  ),
}));
vi.mock('../settings/sections/ProfileEditSection', () => ({
  ProfileEditSection: () => <div data-testid="public-profile" />,
}));
vi.mock('../settings/sections/ProfileSection', () => ({
  ProfileSection: () => <div data-testid="profile" />,
}));
vi.mock('../settings/sections/StravaSection', () => ({
  StravaSection: () => <div data-testid="strava" />,
}));
vi.mock('../settings/sections/ThemeSection', () => ({
  ThemeSection: () => <div data-testid="theme" />,
}));
vi.mock('../settings/sections/UnsyncedChangesSection', () => ({
  UnsyncedChangesSection: () => <div data-testid="unsynced" />,
}));
vi.mock('../settings/sections/WeeklyReportSection', () => ({
  WeeklyReportSection: () => <div data-testid="weekly" />,
}));
vi.mock('../settings/sections/WorkoutPrefsSection', () => ({
  WorkoutPrefsSection: () => <div data-testid="workout" />,
}));

import Settings from '../Settings';

const DATA_DISCLOSURE = 'גיבוי, פרטיות ומחיקה';
const COACH_DISCLOSURE = 'מצב מאמן וליווי';

function renderSettings() {
  return render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>
  );
}

const openDataDisclosure = () =>
  userEvent.click(screen.getByRole('button', { name: DATA_DISCLOSURE }));

beforeEach(() => {
  auth.email = null;
});

describe('Settings · group order', () => {
  it('orders the groups by how often they are changed', () => {
    renderSettings();

    const headings = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual([
      'חשבון',
      'הפרופיל שלי',
      'אימון והתראות',
      'תצוגה ונגישות',
      'נתונים ופרטיות',
    ]);
  });

  it('keeps the everyday controls at top level', () => {
    renderSettings();

    for (const id of ['account', 'profile', 'workout', 'notifications', 'theme', 'weekly']) {
      expect(screen.getByTestId(id)).toBeInTheDocument();
    }
  });

  it('never hides held (unsynced) changes behind a disclosure', () => {
    renderSettings();

    expect(screen.getByTestId('unsynced')).toBeInTheDocument();
  });
});

describe('Settings · the data disclosure', () => {
  it('is collapsed by default, and its label names what is inside', () => {
    renderSettings();

    const trigger = screen.getByRole('button', { name: DATA_DISCLOSURE });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    for (const id of ['backup', 'legal', 'danger']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });

  it('holds backup, legal and the danger zone, danger zone last', async () => {
    renderSettings();
    await openDataDisclosure();
    await screen.findByTestId('backup');
    await screen.findByTestId('legal');
    await screen.findByTestId('danger');

    const panel = document.getElementById('settings-data-advanced-panel') as HTMLElement;
    const ids = Array.from(panel.querySelectorAll('[data-testid]')).map((el) =>
      el.getAttribute('data-testid')
    );
    expect(ids).toEqual(['backup', 'legal', 'danger']);
    expect(within(panel).getByText('משפטי ופרטיות')).toBeInTheDocument();
  });
});

describe('Settings · guest', () => {
  it('renders no cloud-only control', async () => {
    renderSettings();
    await openDataDisclosure();

    for (const id of ['sync', 'sync-directional', 'blocked', 'strava']) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });

  it('has no public-profile expander', () => {
    renderSettings();

    expect(screen.queryByRole('button', { name: 'פרופיל ציבורי' })).toBeNull();
  });

  it('tells the notifications section there is no account', () => {
    renderSettings();

    expect(screen.getByTestId('notifications')).toHaveAttribute('data-signed-in', 'false');
  });

  it('exposes exactly three disclosures (display, data, coach workspace)', () => {
    renderSettings();

    expect(document.querySelectorAll('button[aria-expanded]')).toHaveLength(3);
  });
});

describe('Settings · coach workspace disclosure', () => {
  it('keeps CoachSection collapsed by default so Section 1 stays free of coach clutter', () => {
    renderSettings();

    const trigger = screen.getByRole('button', { name: COACH_DISCLOSURE });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByTestId('coach')).toBeNull();
  });

  it('lazy-loads CoachSection when the מצב מאמן וליווי disclosure is expanded', async () => {
    renderSettings();

    const trigger = screen.getByRole('button', { name: COACH_DISCLOSURE });
    await userEvent.click(trigger);

    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByTestId('coach')).toBeInTheDocument();
  });
});

describe('Settings · signed in', () => {
  beforeEach(() => {
    auth.email = 'lifter@example.com';
  });

  it('puts cloud sync details and blocked users inside the data disclosure', async () => {
    renderSettings();
    expect(screen.queryByTestId('sync')).toBeNull();

    await openDataDisclosure();
    await screen.findByTestId('sync');
    await screen.findByTestId('sync-directional');
    await screen.findByTestId('backup');
    await screen.findByTestId('blocked');
    await screen.findByTestId('legal');
    await screen.findByTestId('danger');

    const panel = document.getElementById('settings-data-advanced-panel') as HTMLElement;
    const ids = Array.from(panel.querySelectorAll('[data-testid]')).map((el) =>
      el.getAttribute('data-testid')
    );
    expect(ids).toEqual(['sync', 'sync-directional', 'backup', 'blocked', 'legal', 'danger']);
  });

  it('offers the public-profile expander, collapsed', async () => {
    renderSettings();

    const trigger = screen.getByRole('button', { name: 'פרופיל ציבורי' });
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(trigger);
    expect(await screen.findByTestId('public-profile')).toBeInTheDocument();
  });

  it('shows Strava at top level when the cloud is reachable', async () => {
    renderSettings();

    expect(await screen.findByTestId('strava')).toBeInTheDocument();
    expect(screen.getByTestId('notifications')).toHaveAttribute('data-signed-in', 'true');
  });
});
