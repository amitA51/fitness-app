import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AIProvider, resetAIProvider, setAIProvider } from '../../../../services/ai/core';
import type { AiAvailability } from '../../../../services/ai/useAiAvailability';
import { AiMealParser } from '../AiMealParser';

const authState = vi.hoisted(() => ({
  clearGuest: vi.fn(),
}));
const availabilityState = vi.hoisted<AiAvailability>(() => ({
  available: true,
  reason: 'ok',
  isGuest: false,
  isOffline: false,
}));

vi.mock('../../../../contexts/AuthContext', () => ({
  useAuth: () => ({
    user: availabilityState.isGuest ? null : { id: 'u1' },
    clearGuest: authState.clearGuest,
  }),
}));

vi.mock('../../../../services/ai/useAiAvailability', () => ({
  useAiAvailability: () => ({ ...availabilityState }),
}));

describe('AiMealParser', () => {
  beforeEach(() => {
    localStorage.clear();
    authState.clearGuest.mockClear();
    availabilityState.available = true;
    availabilityState.reason = 'ok';
    availabilityState.isGuest = false;
    availabilityState.isOffline = false;
  });

  afterEach(() => {
    resetAIProvider();
  });

  it('shows a clear unavailable message when no remote AI provider is configured', () => {
    resetAIProvider();
    availabilityState.available = false;
    availabilityState.reason = 'unconfigured';
    availabilityState.isGuest = true;
    render(<AiMealParser onAddFoods={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/ניתוח ארוחות ב-AI אינו זמין כרגע/)).toBeInTheDocument();
  });

  it('prompts a guest to sign in instead of asking for AI consent', () => {
    availabilityState.available = false;
    availabilityState.reason = 'guest';
    availabilityState.isGuest = true;
    render(<AiMealParser onAddFoods={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByText(/פירוק ארוחות ב-AI זמין בחשבון מחובר/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'התחברות או הרשמה' }));
    expect(authState.clearGuest).toHaveBeenCalledTimes(1);
  });

  it('requires explicit AI consent first, then parses and adds foods', async () => {
    const mockProvider: AIProvider = {
      isAvailable: () => true,
      chat: vi.fn().mockResolvedValue(
        JSON.stringify({
          items: [
            {
              name: 'חזה עוף צלוי',
              servingSize: '200 גרם',
              calories: 330,
              protein: 62,
              carbs: 0,
              fat: 7,
              fiber: 0,
            },
          ],
        })
      ),
    };
    setAIProvider(mockProvider);

    const onAddFoods = vi.fn();
    const onClose = vi.fn();
    render(<AiMealParser onAddFoods={onAddFoods} onClose={onClose} />);

    // First-time disclosure gate (Apple 5.1.2(i))
    expect(screen.getByText(/הטקסט שתקלידו יישלח לשירות AI חיצוני/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'אישור והמשך' }));

    // Now input + parse flow appears
    const input = screen.getByLabelText('תארו מה אכלתם');
    fireEvent.change(input, { target: { value: '200 גרם חזה עוף' } });
    fireEvent.click(screen.getByRole('button', { name: 'חישוב ערכים' }));

    expect(await screen.findByText('חזה עוף צלוי')).toBeInTheDocument();
    // Play Store generative-AI disclosure footer renders alongside parsed output
    expect(screen.getByText(/התשובה נכתבה בבינה מלאכותית/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'הוספת הכול ליומן' }));
    await waitFor(() => {
      expect(onAddFoods).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(onAddFoods.mock.calls[0]?.[0]?.[0]?.name).toBe('חזה עוף צלוי');
  });
});
