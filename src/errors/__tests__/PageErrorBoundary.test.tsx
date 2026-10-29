import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageErrorBoundary } from '../PageErrorBoundary';

// Silence the expected React error logs that come from a child throwing.
let errorSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {}) as typeof errorSpy;
});

afterEach(() => {
  errorSpy.mockRestore();
});

function Bomb(): ReactElement {
  throw new Error('kaboom');
}

describe('PageErrorBoundary', () => {
  it('renders children when no error is thrown', () => {
    render(
      <PageErrorBoundary pageLabel="Workouts">
        <div>safe content</div>
      </PageErrorBoundary>
    );
    expect(screen.getByText('safe content')).toBeInTheDocument();
  });

  it('renders fallback UI when child throws', () => {
    render(
      <PageErrorBoundary pageLabel="Workouts">
        <Bomb />
      </PageErrorBoundary>
    );

    const alert = screen.getByRole('alert');
    expect(alert).toBeInTheDocument();
    expect(alert).toHaveTextContent('Workouts');
    expect(screen.getByRole('button', { name: /נסו שוב/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /רענון הדף/ })).toBeInTheDocument();
  });

  it('invokes onReset when the retry button is clicked', async () => {
    const onReset = vi.fn();
    const user = userEvent.setup();

    render(
      <PageErrorBoundary pageLabel="Workouts" onReset={onReset}>
        <Bomb />
      </PageErrorBoundary>
    );

    await user.click(screen.getByRole('button', { name: /נסו שוב/ }));
    expect(onReset).toHaveBeenCalledTimes(1);
  });
});
