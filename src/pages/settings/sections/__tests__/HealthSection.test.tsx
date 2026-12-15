// ============================================================================
// HealthSection — Apple Health / Health Connect in Settings
// ============================================================================
// Pins: nothing at all on the web; on a phone one switch, a one-line summary of
// what comes in, the last import time and "ייבוא עכשיו"; a missing Health
// Connect gets an install button instead of a dead switch.

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { HealthImportResult, HealthStatus } from '../../../../services/health/healthImport';

const health = vi.hoisted(() => ({
  platform: null as 'ios' | 'android' | null,
  getHealthStatus: vi.fn(),
  connectHealth: vi.fn(),
  disconnectHealth: vi.fn(),
  importHealth: vi.fn(),
}));
vi.mock('../../../../services/health/healthImport', () => ({
  healthPlatform: () => health.platform,
  getHealthStatus: () => health.getHealthStatus(),
  connectHealth: () => health.connectHealth(),
  disconnectHealth: () => health.disconnectHealth(),
  importHealth: () => health.importHealth(),
}));
const openExternalLink = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../../../utils/externalLink', () => ({ openExternalLink }));

import { HealthSection } from '../HealthSection';
import { importResultText } from '../healthSectionUtils';

const status = (over: Partial<HealthStatus> = {}): HealthStatus => ({
  platform: 'ios',
  available: true,
  connected: false,
  lastImportAt: null,
  ...over,
});

const result = (over: Partial<HealthImportResult> = {}): HealthImportResult => ({
  imported: 0,
  updated: 0,
  weighIn: false,
  ...over,
});

const theSwitch = () => screen.getByRole('switch');

beforeEach(() => {
  vi.clearAllMocks();
  health.platform = 'ios';
  health.getHealthStatus.mockResolvedValue(status());
  health.connectHealth.mockResolvedValue({ ok: true });
  health.importHealth.mockResolvedValue(result());
});

describe('HealthSection', () => {
  it('renders nothing at all on the web', () => {
    health.platform = null;
    const { container } = render(<HealthSection />);
    expect(container.innerHTML).toBe('');
    expect(health.getHealthStatus).not.toHaveBeenCalled();
  });

  it('on an iPhone: one switch off, the store name and what comes in', async () => {
    render(<HealthSection />);
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-checked', 'false'));
    expect(theSwitch()).toHaveAccessibleName('ייבוא מ-Apple Health');
    expect(screen.getByText('Apple Health')).toBeInTheDocument();
    expect(screen.getByText('אירובי עם דופק, מרחק וקלוריות, וגם משקל')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /ייבוא עכשיו/ })).not.toBeInTheDocument();
  });

  it('connected: last import time and "ייבוא עכשיו", which runs the import', async () => {
    health.platform = 'android';
    health.getHealthStatus.mockResolvedValue(
      status({
        platform: 'android',
        connected: true,
        lastImportAt: Date.parse('2026-10-28T06:00:00Z'),
      })
    );
    health.importHealth.mockResolvedValue(result({ imported: 2, weighIn: true }));
    render(<HealthSection />);
    const button = await screen.findByRole('button', { name: /ייבוא עכשיו/ });
    expect(screen.getByText('Health Connect')).toBeInTheDocument();
    expect(screen.getByText(/ייבוא אחרון/)).toBeInTheDocument();
    await userEvent.click(button);
    expect(health.importHealth).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('נכנסו 2 אימונים. נוספה שקילה.')).toBeInTheDocument();
  });

  it('turning the switch on asks the store, then imports right away', async () => {
    health.getHealthStatus
      .mockResolvedValueOnce(status())
      .mockResolvedValue(status({ connected: true, lastImportAt: Date.now() }));
    health.importHealth.mockResolvedValue(result({ imported: 1 }));
    render(<HealthSection />);
    await waitFor(() => expect(theSwitch()).toBeInTheDocument());
    await userEvent.click(theSwitch());
    expect(health.connectHealth).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('נכנס אימון אחד.')).toBeInTheDocument();
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-checked', 'true'));
  });

  it('a refusal on Android says what to do and leaves the switch off', async () => {
    health.platform = 'android';
    health.getHealthStatus.mockResolvedValue(status({ platform: 'android' }));
    health.connectHealth.mockResolvedValue({ ok: false, error: 'denied' });
    render(<HealthSection />);
    await waitFor(() => expect(theSwitch()).toBeInTheDocument());
    await userEvent.click(theSwitch());
    expect(
      await screen.findByText('אשרו את הגישה לאימונים בחלון של Health Connect ונסו שוב.')
    ).toBeInTheDocument();
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
    expect(health.importHealth).not.toHaveBeenCalled();
  });

  it('turning the switch off disconnects without a store call', async () => {
    health.getHealthStatus.mockResolvedValue(status({ connected: true }));
    render(<HealthSection />);
    await waitFor(() => expect(theSwitch()).toHaveAttribute('aria-checked', 'true'));
    await userEvent.click(theSwitch());
    expect(health.disconnectHealth).toHaveBeenCalledTimes(1);
    expect(theSwitch()).toHaveAttribute('aria-checked', 'false');
  });

  it('no Health Connect on the phone: an install button, no switch', async () => {
    health.platform = 'android';
    health.getHealthStatus.mockResolvedValue(status({ platform: 'android', available: false }));
    render(<HealthSection />);
    const install = await screen.findByRole('button', { name: 'התקנת Health Connect' });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    await userEvent.click(install);
    expect(openExternalLink).toHaveBeenCalledWith(
      'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata'
    );
  });
});

describe('importResultText', () => {
  it('counts what came in', () => {
    expect(importResultText(result(), 'android', false)).toBe('אין אימונים חדשים.');
    expect(importResultText(result({ imported: 1 }), 'ios', false)).toBe('נכנס אימון אחד.');
    expect(importResultText(result({ imported: 3, updated: 1 }), 'ios', false)).toBe(
      'נכנסו 3 אימונים. אימון קיים קיבל נתונים מהשעון.'
    );
    expect(importResultText(result({ updated: 2 }), 'ios', false)).toBe(
      '2 אימונים קיימים קיבלו נתונים מהשעון.'
    );
  });

  it('an empty first import on an iPhone points to where the permission lives', () => {
    expect(importResultText(result(), 'ios', true)).toMatch(/בריאות, גישה לנתונים ומכשירים/);
  });

  it('a failure says so', () => {
    expect(importResultText(result({ error: 'failed' }), 'ios', false)).toBe(
      'הייבוא נכשל. נסו שוב בעוד כמה דקות.'
    );
  });
});
