import { AlertTriangle, RefreshCcw } from 'lucide-react';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { captureException } from '../lib/sentryLazy';
import { logger } from '../utils/logger';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class RootErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    logger.app.error('RootErrorBoundary caught error', {
      message: error.message,
      stack: info.componentStack,
    });

    try {
      captureException(error, {
        contexts: {
          react: {
            componentStack: info.componentStack,
          },
        },
      });
    } catch {
      // Sentry not initialized
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        dir="rtl"
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          background: 'var(--fs-bg)',
          color: 'var(--fs-ink)',
          fontFamily: 'var(--font-hebrew, system-ui, sans-serif)',
        }}
      >
        <div
          style={{
            width: '80px',
            height: '80px',
            borderRadius: '24px',
            background: 'var(--color-error-muted)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '24px',
          }}
        >
          <AlertTriangle size={40} aria-hidden="true" style={{ color: 'var(--color-error-fg)' }} />
        </div>
        <h1
          style={{
            fontSize: '24px',
            fontWeight: 700,
            marginBottom: '12px',
            textAlign: 'center',
          }}
        >
          אירעה שגיאה קריטית
        </h1>
        <p
          style={{
            fontSize: '16px',
            color: 'var(--fs-muted)',
            maxWidth: '400px',
            textAlign: 'center',
            marginBottom: '32px',
            lineHeight: 1.5,
          }}
        >
          אירעה בעיה בלתי צפויה וייתכן שהפעולה האחרונה לא הושלמה. נסו לרענן את הדף.
        </p>
        <div style={{ display: 'flex', gap: '12px' }}>
          <button
            type="button"
            onClick={this.handleReset}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              minHeight: '44px',
              padding: '12px 24px',
              fontSize: '16px',
              fontWeight: 600,
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: 'none',
              borderRadius: 'var(--radius-full)',
              cursor: 'pointer',
            }}
          >
            <RefreshCcw size={18} aria-hidden="true" />
            נסו שוב
          </button>
          <button
            type="button"
            onClick={this.handleReload}
            style={{
              minHeight: '44px',
              padding: '12px 24px',
              fontSize: '16px',
              fontWeight: 600,
              background: 'transparent',
              color: 'var(--fs-ink)',
              border: '2px solid var(--fs-edge)',
              borderRadius: 'var(--radius-full)',
              cursor: 'pointer',
            }}
          >
            רענון הדף
          </button>
        </div>
      </div>
    );
  }
}
