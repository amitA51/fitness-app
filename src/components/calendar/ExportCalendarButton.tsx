/**
 * ExportCalendarButton — Fresh Steel / Obsidian design system
 *
 * Self-contained button that builds and downloads an .ics calendar file
 * from a list of IcsEvent objects. No OAuth, no secrets — pure RFC-5545.
 *
 * Props:
 *   events   — array of IcsEvent to export (button disabled when empty)
 *   filename — suggested download filename (default: "schedule")
 *   label    — override the Hebrew button label
 */

import { Check, Download } from 'lucide-react';
import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type IcsEvent, buildIcsCalendar, downloadIcs } from '../../utils/icsExport';
import './calendar.css';

// ============================================================================
// Types
// ============================================================================

interface ExportCalendarButtonProps {
  events: IcsEvent[];
  filename?: string;
  label?: string;
}

// ============================================================================
// Component
// ============================================================================

/**
 * ExportCalendarButton
 *
 * Best surface to mount:
 *   - Coach schedule view (src/pages/coach or a CoachScheduleSection) — feed it
 *     ScheduledWorkout[] mapped to IcsEvent[] (scheduledDate → start, title →
 *     title, id → uid).
 *   - Trainee "My Schedule" panel — feed getMySchedule() results the same way.
 *   - Reminders list — feed Reminder[] mapped to IcsEvent[] where schedule.date
 *     / schedule.time provide the start instant.
 */
export const ExportCalendarButton: React.FC<ExportCalendarButtonProps> = ({
  events,
  filename = 'schedule',
  label,
}) => {
  const [justDownloaded, setJustDownloaded] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  const isEmpty = !Array.isArray(events) || events.length === 0;

  useEffect(
    () => () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    },
    []
  );

  const exportCalendar = useCallback(() => {
    if (isEmpty) return;
    const content = buildIcsCalendar(events);
    downloadIcs(filename, content);
    // Brief visual confirmation — resets after 2 s
    setJustDownloaded(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setJustDownloaded(false);
    }, 2000);
  }, [events, filename, isEmpty]);

  const buttonLabel = label ?? (justDownloaded ? 'היומן יוצא בהצלחה' : 'ייצוא ליומן');
  const ariaLabel = isEmpty ? 'ייצוא ליומן: אין אירועים לייצא' : buttonLabel;

  return (
    <button
      type="button"
      onClick={exportCalendar}
      disabled={isEmpty}
      aria-label={ariaLabel}
      data-confirmed={justDownloaded ? 'true' : undefined}
      className="export-calendar-btn focus-ring"
    >
      {justDownloaded ? (
        <Check size={18} aria-hidden="true" className="export-calendar-btn__icon" />
      ) : (
        <Download size={18} aria-hidden="true" className="export-calendar-btn__icon" />
      )}
      <span>{buttonLabel}</span>
    </button>
  );
};

export default ExportCalendarButton;
