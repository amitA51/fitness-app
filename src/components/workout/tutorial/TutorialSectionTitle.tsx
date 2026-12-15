// TutorialSectionTitle — shared section heading inside ExerciseTutorial panels.

import type React from 'react';

export function TutorialSectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3
      className="font-semibold text-sm mt-0 mb-2.5"
      style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-muted)' }}
    >
      {children}
    </h3>
  );
}
