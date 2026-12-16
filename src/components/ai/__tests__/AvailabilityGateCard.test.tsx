import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AvailabilityGateCard } from '../chat/AvailabilityGateCard';

describe('AvailabilityGateCard', () => {
  it('promotes guest sign-in CTA to primary button and renders 3 capability previews', () => {
    const onSignIn = vi.fn();
    render(
      <AvailabilityGateCard
        icon="login"
        title="מאמן AI אישי"
        body="שיחה עם מאמן כושר שמכיר את האימונים, העומס, השיאים וההתאוששות שלכם זמינה בחשבון מחובר."
        onSignIn={onSignIn}
      />
    );

    const cta = screen.getByRole('button', { name: 'התחברות או הרשמה' });
    expect(cta.className).toContain('btn-primary');
    expect(cta.className).not.toContain('cta-secondary');

    const capabilitiesList = screen.getByRole('list', { name: 'יכולות מאמן AI' });
    const items = within(capabilitiesList).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent('בניית תוכנית ואימונים מותאמים לציוד ולזמן');
    expect(items[1]).toHaveTextContent('ניתוח התקדמות, עומסים והתאוששות מהיומן');
    expect(items[2]).toHaveTextContent('תשובות מיידיות על טכניקה ותרגילים חלופיים');

    fireEvent.click(cta);
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });

  it('omits sign-in CTA and guest capability list for unavailable / offline states', () => {
    render(
      <AvailabilityGateCard
        icon="unavailable"
        title="מאמן ה-AI אינו זמין כרגע"
        body="שירות ה-AI לא זמין כרגע בחיבור זה. נסו שוב מאוחר יותר."
      />
    );

    expect(screen.queryByRole('button', { name: 'התחברות או הרשמה' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'יכולות מאמן AI' })).not.toBeInTheDocument();
  });
});
