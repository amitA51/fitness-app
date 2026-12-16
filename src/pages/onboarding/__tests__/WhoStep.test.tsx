import { fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'framer-motion';
import { describe, expect, it, vi } from 'vitest';
import { WhoStep } from '../steps/WhoStep';
import { DEFAULT_ONBOARDING, type OnboardingData } from '../types';

function renderWhoStep(overrides: Partial<OnboardingData> = {}, onChange = vi.fn()) {
  const data: OnboardingData = { ...DEFAULT_ONBOARDING, ...overrides };
  return {
    onChange,
    ...render(
      <LazyMotion features={domAnimation}>
        <WhoStep data={data} onChange={onChange} />
      </LazyMotion>
    ),
  };
}

describe('WhoStep solo-first hierarchy', () => {
  it('elevates the solo persona with the recommended pill above the quiet coaching separator', () => {
    renderWhoStep();

    const soloBtn = screen.getByRole('button', { name: /מתאמן\/ת לבד/ });
    const invitedBtn = screen.getByRole('button', { name: /יש לי מאמן/ });
    const coachBtn = screen.getByRole('button', { name: /אני מאמן\/ת/ });
    const separatorLabel = screen.getByText('עובדים עם מאמן או מאמנים אחרים?');

    expect(soloBtn).toHaveTextContent('מומלץ לשימוש אישי');
    expect(soloBtn).toHaveAttribute('aria-pressed', 'false');
    expect(invitedBtn).toHaveAttribute('aria-pressed', 'false');
    expect(coachBtn).toHaveAttribute('aria-pressed', 'false');

    // Solo appears before the separator, and coaching options appear after it.
    expect(
      soloBtn.compareDocumentPosition(separatorLabel) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      separatorLabel.compareDocumentPosition(invitedBtn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      separatorLabel.compareDocumentPosition(coachBtn) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it('calls onChange for each persona and shows invite input / coach hint when selected', () => {
    const onChange = vi.fn();
    const { rerender } = renderWhoStep({}, onChange);

    fireEvent.click(screen.getByRole('button', { name: /מתאמן\/ת לבד/ }));
    expect(onChange).toHaveBeenCalledWith({ persona: 'solo' });

    fireEvent.click(screen.getByRole('button', { name: /יש לי מאמן/ }));
    expect(onChange).toHaveBeenCalledWith({ persona: 'invited' });

    fireEvent.click(screen.getByRole('button', { name: /אני מאמן\/ת/ }));
    expect(onChange).toHaveBeenCalledWith({ persona: 'coach' });

    rerender(
      <LazyMotion features={domAnimation}>
        <WhoStep data={{ ...DEFAULT_ONBOARDING, persona: 'invited' }} onChange={onChange} />
      </LazyMotion>
    );
    const inviteInput = screen.getByLabelText('קוד ההזמנה');
    fireEvent.change(inviteInput, { target: { value: 'ab12cd' } });
    expect(onChange).toHaveBeenCalledWith({ inviteCode: 'AB12CD' });

    rerender(
      <LazyMotion features={domAnimation}>
        <WhoStep data={{ ...DEFAULT_ONBOARDING, persona: 'coach' }} onChange={onChange} />
      </LazyMotion>
    );
    expect(screen.getByText(/חשבון מאמן נפתח באישור הצוות/)).toBeInTheDocument();
  });
});
