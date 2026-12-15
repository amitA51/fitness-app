import React from 'react';

/** Isolates the opt-in AI debrief card so standalone tests without AuthProvider or AI runtime errors never fail the detail page. */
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
