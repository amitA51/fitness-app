import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CardioActivity } from '../../../../types';
import { CardioEntryForm, type CardioFormValues } from '../CardioEntryForm';

function Harness({
  initial,
  onSubmit = vi.fn(),
  weightKg = 70,
}: {
  initial: CardioActivity;
  onSubmit?: (v: CardioFormValues) => void;
  weightKg?: number | null;
}) {
  const [activity, setActivity] = useState<CardioActivity>(initial);
  return (
    <CardioEntryForm
      activity={activity}
      onActivityChange={setActivity}
      showWhen={false}
      weightKg={weightKg}
      submitLabel="שמירה"
      saving={false}
      saveError={null}
      onSubmit={onSubmit}
    />
  );
}

const openMore = () => fireEvent.click(screen.getByRole('button', { name: 'פרטים נוספים' }));
const minutes = () => screen.getByRole('textbox', { name: 'דקות' });
const distanceInput = () => screen.queryByLabelText(/^מרחק/);

describe('CardioEntryForm — fields per activity', () => {
  it('asks a run for distance up front', () => {
    render(<Harness initial="run" />);
    expect(screen.getByLabelText('מרחק')).toBeInTheDocument();
  });

  it('never asks yoga or padel for a distance, not even under "more details"', () => {
    for (const activity of ['yoga', 'padel'] as const) {
      const { unmount } = render(<Harness initial={activity} />);
      expect(distanceInput()).toBeNull();
      openMore();
      expect(distanceInput()).toBeNull();
      // Max heart rate is the advanced field every activity keeps.
      expect(screen.getByLabelText('דופק מרבי')).toBeInTheDocument();
      unmount();
    }
  });

  it('tucks an optional distance (SUP) behind "more details"', () => {
    render(<Harness initial="sup" />);
    expect(distanceInput()).toBeNull();
    openMore();
    expect(screen.getByLabelText('מרחק (לא חובה)')).toBeInTheDocument();
  });

  it('keeps incline for the treadmill only, behind "more details"', () => {
    const { unmount } = render(<Harness initial="treadmill" />);
    expect(screen.queryByLabelText('שיפוע')).toBeNull();
    openMore();
    expect(screen.getByLabelText('שיפוע')).toBeInTheDocument();
    unmount();
    render(<Harness initial="tennis" />);
    openMore();
    expect(screen.queryByLabelText('שיפוע')).toBeNull();
  });

  it('shows average heart rate and calories in the form, with our estimate as the placeholder', () => {
    render(<Harness initial="yoga" />);
    expect(screen.getByLabelText('דופק ממוצע (לא חובה)')).toBeInTheDocument();
    const kcal = screen.getByLabelText('קלוריות (לא חובה)');
    expect(kcal).not.toHaveAttribute('placeholder');
    fireEvent.change(minutes(), { target: { value: '60' } });
    // Yoga, general: 2.3 MET × 70 kg × 1 h.
    expect(kcal).toHaveAttribute('placeholder', '161');
    expect(screen.getByText('השאירו ריק ונשתמש בהערכה')).toBeInTheDocument();
  });

  it('shows no pace line for a sport without distance', () => {
    render(<Harness initial="padel" />);
    fireEvent.change(minutes(), { target: { value: '90' } });
    expect(screen.queryByText(/^קצב/)).toBeNull();
    expect(screen.queryByText(/^מהירות/)).toBeNull();
  });
});

describe('CardioEntryForm — activity picker', () => {
  it('opens on the most-used six and reveals the four groups on demand', () => {
    render(<Harness initial="run" />);
    const picker = screen.getByRole('group', { name: 'פעילות' });
    expect(within(picker).getAllByRole('button', { pressed: false }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { name: 'משחקים וספורט' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'כל הפעילויות' }));
    for (const title of ['ריצה והליכה', 'אופניים ומים', 'סטודיו וכוח', 'משחקים וספורט']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    }
  });

  it('switching from a run to yoga drops the typed distance on save', () => {
    const onSubmit = vi.fn();
    render(<Harness initial="run" onSubmit={onSubmit} />);
    fireEvent.change(screen.getByLabelText('מרחק'), { target: { value: '5' } });
    fireEvent.change(minutes(), { target: { value: '45' } });
    fireEvent.click(screen.getByRole('button', { name: 'יוגה' }));
    expect(screen.getAllByRole('button', { name: 'יוגה' })[0]).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(distanceInput()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'שמירה' }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    const values = onSubmit.mock.calls[0]?.[0] as CardioFormValues;
    expect(values.durationSec).toBe(45 * 60);
    expect(values.distanceKm).toBeNull();
  });
});
