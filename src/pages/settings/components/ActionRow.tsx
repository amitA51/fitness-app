// ============================================================================
// ActionRow — a full-width "icon + label" button row inside a SettingsCard.
// ============================================================================
// Extracted verbatim from the old ExportSection's local `ExportRow` when that
// section was split into `BackupSection` (מתקדם) and `WeeklyReportSection`
// (top level), so both share one row definition instead of copy-pasting it.
//
// `textAlign: 'start'` keeps the label edge-anchored in both RTL and LTR.

import { ChevronLeft } from 'lucide-react';
import type React from 'react';
import '../settings.css';
import { IconBox } from './IconBox';

export function ActionRow({
  icon,
  label,
  onClick,
  disabled = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className="settings-action-row">
      <IconBox>{icon}</IconBox>
      <span
        className="flex-1"
        style={{
          fontFamily: 'var(--font-hebrew)',
          fontSize: '15px',
          fontWeight: 500,
          color: 'var(--fs-ink)',
          textAlign: 'start',
        }}
      >
        {label}
      </span>
      <ChevronLeft
        size={16}
        aria-hidden="true"
        className="shrink-0 ltr:rotate-180"
        style={{ color: 'var(--fs-muted)', opacity: 0.7 }}
      />
    </button>
  );
}

export default ActionRow;
