import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { type RecoveryLog, calculateRecoveryScore } from '../../../services/recoveryScoring';
import { QuickReadinessSheet } from '../QuickReadinessSheet';
import { deriveSleepQuality } from '../quickReadinessHelpers';

describe('QuickReadinessSheet', () => {
  it('computes and dynamically updates the live readiness preview score via calculateRecoveryScore as the athlete taps', () => {
    render(<QuickReadinessSheet isOpen onClose={vi.fn()} onSave={vi.fn(async () => undefined)} />);

    const dialog = screen.getByRole('dialog', { name: 'דיווח מוכנות יומי' });
    expect(dialog).toBeInTheDocument();

    const expectedInitial = calculateRecoveryScore({
      id: 'p',
      date: '2026-10-20',
      createdAt: '',
      sleepHours: 7.5,
      sleepQuality: deriveSleepQuality(7.5),
      energyLevel: 3,
      sorenessLevel: 3,
      stressLevel: 3,
      tightAreas: [],
    }).overall;

    expect(
      screen.getByRole('status', { name: new RegExp(`ציון מוכנות משוער ${expectedInitial}`) })
    ).toBeInTheDocument();

    // Tap 8.5h sleep, energy=5, soreness=5, stress=5
    fireEvent.click(screen.getByRole('button', { name: '8.5 שעות שינה' }));
    fireEvent.click(screen.getByRole('button', { name: /אנרגיה: 5 מתוך 5/ }));
    fireEvent.click(screen.getByRole('button', { name: /רעננות שרירים: 5 מתוך 5/ }));
    fireEvent.click(screen.getByRole('button', { name: /רמת לחץ: 5 מתוך 5/ }));

    const expectedHigh = calculateRecoveryScore({
      id: 'p',
      date: '2026-10-20',
      createdAt: '',
      sleepHours: 8.5,
      sleepQuality: deriveSleepQuality(8.5),
      energyLevel: 5,
      sorenessLevel: 5,
      stressLevel: 5,
      tightAreas: [],
    }).overall;

    expect(
      screen.getByRole('status', { name: new RegExp(`ציון מוכנות משוער ${expectedHigh}`) })
    ).toBeInTheDocument();
    expect(screen.getByText('מוכנות מצוינת')).toBeInTheDocument();
  });

  it('supports sleep ±0.5 stepper clamped strictly between 4 and 12 hours', () => {
    render(<QuickReadinessSheet isOpen onClose={vi.fn()} onSave={vi.fn(async () => undefined)} />);

    const minusBtn = screen.getByRole('button', { name: 'הפחתת חצי שעת שינה' });
    const plusBtn = screen.getByRole('button', { name: 'הוספת חצי שעת שינה' });

    // Pick 5.5 then decrement 3 times to reach floor 4
    fireEvent.click(screen.getByRole('button', { name: '5.5 שעות שינה' }));
    fireEvent.click(minusBtn);
    fireEvent.click(minusBtn);
    fireEvent.click(minusBtn);
    expect(minusBtn).toBeDisabled();

    // Pick 8.5 then increment 7 times to reach ceiling 12
    fireEvent.click(screen.getByRole('button', { name: '8.5 שעות שינה' }));
    for (let i = 0; i < 7; i++) {
      fireEvent.click(plusBtn);
    }
    expect(plusBtn).toBeDisabled();
  });

  it('persists the exact selected readiness payload on 1-tap save and uses explicit type="button" on every control', async () => {
    const onSave = vi.fn(async () => undefined);
    render(<QuickReadinessSheet isOpen onClose={vi.fn()} onSave={onSave} />);

    // Verify explicit type="button" on every button inside the sheet
    for (const btn of screen.getAllByRole('button')) {
      expect(btn).toHaveAttribute('type', 'button');
    }

    fireEvent.click(screen.getByRole('button', { name: '6.5 שעות שינה' }));
    fireEvent.click(screen.getByRole('button', { name: /אנרגיה: 4 מתוך 5/ }));
    fireEvent.click(screen.getByRole('button', { name: /רעננות שרירים: 2 מתוך 5/ }));
    fireEvent.click(screen.getByRole('button', { name: /רמת לחץ: 5 מתוך 5/ }));

    fireEvent.click(screen.getByRole('button', { name: 'שמירת דיווח מוכנות' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        sleepHours: 6.5,
        sleepQuality: deriveSleepQuality(6.5),
        energyLevel: 4,
        sorenessLevel: 2,
        stressLevel: 5,
        tightAreas: [],
      })
    );
  });

  it('pre-populates from initialLog when updating today and preserves existing tightAreas and notes', async () => {
    const onSave = vi.fn(async () => undefined);
    const existing: RecoveryLog = {
      id: 'rec-today',
      date: '2026-10-20',
      createdAt: '2026-10-20T07:00:00.000Z',
      sleepHours: 8,
      sleepQuality: 5,
      energyLevel: 4,
      sorenessLevel: 3,
      stressLevel: 4,
      tightAreas: ['כתפיים'],
      notes: 'ישנתי טוב',
    };

    render(<QuickReadinessSheet isOpen initialLog={existing} onClose={vi.fn()} onSave={onSave} />);

    expect(screen.getByRole('dialog', { name: 'עדכון מוכנות יומי' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /אנרגיה: 4 מתוך 5/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );

    fireEvent.click(screen.getByRole('button', { name: /אנרגיה: 5 מתוך 5/ }));
    fireEvent.click(screen.getByRole('button', { name: 'עדכון דיווח מוכנות' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        sleepHours: 8,
        sleepQuality: 5,
        energyLevel: 5,
        sorenessLevel: 3,
        stressLevel: 4,
        tightAreas: ['כתפיים'],
        notes: 'ישנתי טוב',
      })
    );
  });

  it('renders an inline alert when saving fails', async () => {
    const onSave = vi.fn(async () => {
      throw new Error('IDB failure');
    });

    render(<QuickReadinessSheet isOpen onClose={vi.fn()} onSave={onSave} />);
    fireEvent.click(screen.getByRole('button', { name: 'שמירת דיווח מוכנות' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'שמירת דיווח המוכנות נכשלה. נסו שוב.'
    );
  });
});
