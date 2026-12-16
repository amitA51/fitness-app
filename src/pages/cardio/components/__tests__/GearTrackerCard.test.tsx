import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addShoe } from '../../../../services/running/gearTracker';
import { buildCardioSession } from '../../../../utils/cardio/session';
import { GearTrackerCard } from '../GearTrackerCard';

const runOn = (isoDate: string, km: number) =>
  buildCardioSession({
    activity: 'run',
    startTime: `${isoDate}T08:00:00`,
    durationSec: Math.round(km * 320),
    distanceKm: km,
  });

describe('GearTrackerCard', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('renders a calm minimal empty state and lets the user add a shoe inline', () => {
    render(<GearTrackerCard sessions={[]} />);

    expect(screen.getByText('הוסיפו נעלי ריצה למעקב קילומטראז׳')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'הוספה' }));
    const dialog = screen.getByRole('dialog', { name: 'הוספת נעלי ריצה' });

    // Empty name triggers inline validation
    fireEvent.click(within(dialog).getByRole('button', { name: 'שמירת נעליים' }));
    expect(within(dialog).getByRole('alert')).toHaveTextContent('נא להזין שם דגם לנעליים.');

    fireEvent.change(within(dialog).getByLabelText('שם הדגם'), {
      target: { value: 'Pegasus 41' },
    });
    fireEvent.change(within(dialog).getByLabelText('מותג (לא חובה)'), {
      target: { value: 'Nike' },
    });
    fireEvent.change(within(dialog).getByLabelText('קילומטראז׳ התחלתי'), {
      target: { value: '248' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'שמירת נעליים' }));

    expect(screen.getByText('Pegasus 41')).toBeInTheDocument();
    expect(screen.getByText('Nike')).toBeInTheDocument();
    expect(screen.getByText('248 / 600')).toBeInTheDocument();
    expect(screen.getByText('41%')).toBeInTheDocument();
    expect(screen.getByText('מצב תקין')).toBeInTheDocument();
  });

  it('accumulates km from logged runs on/after addedAt and shows amber (>80%) & coral (>95%) states', () => {
    addShoe({
      name: 'Endorphin Speed 4',
      brand: 'Saucony',
      startingKm: 490,
      maxKm: 600,
      addedAt: '2026-10-01',
    });

    // 490 + 10 = 500 / 600 -> 83% -> amber warn
    const { rerender } = render(<GearTrackerCard sessions={[runOn('2026-10-05', 10)]} />);
    expect(screen.getByText('500 / 600')).toBeInTheDocument();
    expect(screen.getByText('83%')).toBeInTheDocument();
    expect(screen.getByText('מתקרבות להחלפה')).toBeInTheDocument();

    // 490 + 10 + 80 = 580 / 600 -> 97% -> coral replace alert
    rerender(<GearTrackerCard sessions={[runOn('2026-10-05', 10), runOn('2026-10-12', 80)]} />);
    expect(screen.getByText('580 / 600')).toBeInTheDocument();
    expect(screen.getByText('97%')).toBeInTheDocument();
    expect(screen.getByText('הגיע הזמן להחליף נעליים')).toBeInTheDocument();

    const fill = document.querySelector('.cardio-gear-bar-fill') as HTMLElement;
    expect(fill).toBeTruthy();
    expect(fill).toHaveAttribute('data-status', 'replace');
    expect(fill.style.transform).toContain('scaleX(');
  });

  it('supports editing, retiring into archive, and deleting a shoe with confirmation', () => {
    addShoe({
      name: 'Nimbus 26',
      startingKm: 100,
      maxKm: 600,
      addedAt: '2026-10-01',
    });

    render(<GearTrackerCard sessions={[]} />);

    // Open edit modal and retire the shoe
    fireEvent.click(screen.getByRole('button', { name: 'עריכת Nimbus 26' }));
    const editDialog = screen.getByRole('dialog', { name: 'עריכת נעלי ריצה' });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'הוצאה לגמלאות' }));

    // Retired toggle appears and expands archive
    const retiredToggle = screen.getByRole('button', { name: /נעליים שיצאו לגמלאות \(1\)/ });
    fireEvent.click(retiredToggle);
    expect(screen.getByText('Nimbus 26')).toBeInTheDocument();

    // Open retired shoe and delete with 2-step confirmation
    fireEvent.click(screen.getByRole('button', { name: 'עריכה' }));
    const deleteDialog = screen.getByRole('dialog', { name: 'עריכת נעלי ריצה' });
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'מחיקת נעליים' }));
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'כן, למחוק' }));

    expect(screen.getByText('הוסיפו נעלי ריצה למעקב קילומטראז׳')).toBeInTheDocument();
  });
});
