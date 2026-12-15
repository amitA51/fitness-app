import React from 'react';

/**
 * Isolates the optional AI debrief card so a missing AuthProvider in standalone
 * tests or runtime AI errors can never disrupt the summary modal.
 */
export class DebriefErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError(): { hasError: boolean } {
    return { hasError: true };
  }
  render(): React.ReactNode {
    return this.state.hasError ? null : this.props.children;
  }
}
