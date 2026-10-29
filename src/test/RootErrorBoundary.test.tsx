import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RootErrorBoundary } from '../errors/RootErrorBoundary';

vi.mock('../lib/sentryLazy', () => ({
  captureException: vi.fn(),
}));

describe('RootErrorBoundary', () => {
  it('renders children when no error', () => {
    render(
      <RootErrorBoundary>
        <div>Test Content</div>
      </RootErrorBoundary>
    );

    expect(screen.getByText('Test Content')).toBeInTheDocument();
  });

  it('renders error UI when child throws', () => {
    const ThrowError = () => {
      throw new Error('Test error');
    };

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <RootErrorBoundary>
        <ThrowError />
      </RootErrorBoundary>
    );

    expect(screen.getByText('אירעה שגיאה קריטית')).toBeInTheDocument();
    // Gender-neutral plural register (copy audit, report 04).
    expect(screen.getByText('נסו שוב')).toBeInTheDocument();
    expect(screen.getByText('רענון הדף')).toBeInTheDocument();

    consoleSpy.mockRestore();
  });

  it('calls captureException when error occurs', async () => {
    const { captureException } = await import('../lib/sentryLazy');
    const ThrowError = () => {
      throw new Error('Sentry test error');
    };

    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    render(
      <RootErrorBoundary>
        <ThrowError />
      </RootErrorBoundary>
    );

    expect(captureException).toHaveBeenCalledWith(
      expect.any(Error),
      expect.objectContaining({
        contexts: expect.objectContaining({
          react: expect.objectContaining({
            componentStack: expect.any(String),
          }),
        }),
      })
    );

    consoleSpy.mockRestore();
  });
});
