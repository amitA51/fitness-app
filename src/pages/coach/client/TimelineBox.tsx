// ============================================================================
// TimelineBox — unified activity timeline for the coach's client detail screen
// Props-driven (no fetching): merges sessions + checkIns + assignments.
// Fresh Steel / Obsidian design system
// ============================================================================

import { ClipboardCheck, Dumbbell, Send } from 'lucide-react';
import type React from 'react';
import { ActivityIcon } from '../../../components/cardio/ActivityIcon';
import type { CheckIn } from '../../../services/coach/checkInService';
import type { CardioActivity, WorkoutSession } from '../../../types';
import type { Assignment } from '../../../types/coach';
import { HE_NOUNS, pluralizeHe } from '../../../utils/pluralizeHe';
import { InlineEmpty } from '../_shared';
import { EMPTY_DASH, formatDate } from '../_sharedUtils';
import { SessionCardioLine } from './sessionCardio';
import { type CardioPiece, sessionCardioView } from './sessionCardioUtils';
import { sessionRowTitle } from './tabs/trainingUtils';

const MAX_ITEMS = 15;

const KIND_LABEL: Record<Assignment['kind'], string> = {
  program: 'תוכנית אימון',
  nutrition_target: 'יעד תזונה',
  note: 'המלצה',
  announcement: 'הודעה',
};

type SessionEvent = {
  kind: 'session';
  ts: number;
  id: string;
  title: string;
  meta: string;
  cardio: CardioPiece[];
  activity: CardioActivity | null;
};

type CheckInEvent = {
  kind: 'checkin';
  ts: number;
  id: string;
  meta: string;
  notes: string | null;
};

type AssignmentEvent = {
  kind: 'assignment';
  ts: number;
  id: string;
  title: string;
};

type TimelineEvent = SessionEvent | CheckInEvent | AssignmentEvent;

function buildTimeline(
  sessions: WorkoutSession[],
  checkIns: CheckIn[],
  assignments: Assignment[]
): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  for (const s of sessions) {
    const ts = s.startTime ? new Date(s.startTime).getTime() : new Date(s.createdAt).getTime();
    if (!Number.isFinite(ts)) continue;
    const cardio = sessionCardioView(s);
    const volume = Math.round(s.totalVolume);
    const parts: string[] = [];
    if (!cardio.cardioOnly) {
      if (volume > 0) parts.push(`${volume} ק״ג נפח`);
      if (s.exercises.length > 0) parts.push(pluralizeHe(s.exercises.length, HE_NOUNS.exercise));
    }
    events.push({
      kind: 'session',
      ts,
      id: s.id,
      title: sessionRowTitle(s, cardio.title),
      meta: parts.join(' · ') || (cardio.pieces.length > 0 ? '' : EMPTY_DASH),
      cardio: cardio.pieces,
      activity: cardio.activity,
    });
  }

  for (const ci of checkIns) {
    const ts = ci.createdAt ? new Date(ci.createdAt).getTime() : new Date(ci.date).getTime();
    if (!Number.isFinite(ts)) continue;
    const parts: string[] = [];
    if (ci.weight != null) parts.push(`${ci.weight} ק״ג`);
    if (ci.mood != null) parts.push(`מצב רוח ${ci.mood}/5`);
    if (ci.energy != null) parts.push(`אנרגיה ${ci.energy}/5`);
    events.push({
      kind: 'checkin',
      ts,
      id: ci.id,
      meta: parts.join(' · ') || formatDate(ci.date),
      notes: ci.notes?.trim() || null,
    });
  }

  for (const a of assignments) {
    const ts = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    if (!Number.isFinite(ts)) continue;
    events.push({
      kind: 'assignment',
      ts,
      id: a.id,
      title: a.title || KIND_LABEL[a.kind],
    });
  }

  return events.sort((a, b) => b.ts - a.ts).slice(0, MAX_ITEMS);
}

function IconCell({ children }: { children: React.ReactNode }) {
  return (
    <div
      aria-hidden="true"
      className="size-9 shrink-0 flex items-center justify-center bg-[var(--fs-bg)] border border-[var(--color-border)] rounded-[var(--radius-md)] text-[var(--fs-accent-text)]"
    >
      {children}
    </div>
  );
}

const EVENT_CARD_CLASS =
  'flex items-start gap-3 px-4 py-3 mb-2 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]';

function EventRow({ event }: { event: TimelineEvent }) {
  const dateStr = formatDate(new Date(event.ts).toISOString());

  if (event.kind === 'session') {
    return (
      <div className={EVENT_CARD_CLASS}>
        <IconCell>
          {event.activity ? (
            <ActivityIcon activity={event.activity} size={16} />
          ) : (
            <Dumbbell size={16} />
          )}
        </IconCell>
        <div className="flex-1 min-w-0">
          <div className="font-body text-sm font-semibold text-[var(--fs-ink)]">
            <bdi>{event.title}</bdi>
          </div>
          <div className="font-body text-xs text-[var(--fs-muted)]">
            {event.meta && <bdi>{event.meta}</bdi>}
            <SessionCardioLine pieces={event.cardio} leadingDot={event.meta !== ''} />
          </div>
        </div>
        <span
          dir="ltr"
          className="font-mono text-xs text-[var(--fs-muted)] whitespace-nowrap shrink-0"
        >
          {dateStr}
        </span>
      </div>
    );
  }

  if (event.kind === 'checkin') {
    return (
      <div className={EVENT_CARD_CLASS}>
        <IconCell>
          <ClipboardCheck size={16} />
        </IconCell>
        <div className="flex-1 min-w-0">
          <div className="font-body text-sm font-semibold text-[var(--fs-ink)]">צ׳ק-אין</div>
          <div className="font-body text-xs text-[var(--fs-muted)]">
            <bdi>{event.meta}</bdi>
          </div>
          {event.notes && (
            <p
              dir="auto"
              className="mt-1 mb-0 font-body text-[13px] text-[var(--fs-ink)] leading-[1.5] whitespace-pre-wrap break-words"
            >
              {event.notes}
            </p>
          )}
        </div>
        <span
          dir="ltr"
          className="font-mono text-xs text-[var(--fs-muted)] whitespace-nowrap shrink-0"
        >
          {dateStr}
        </span>
      </div>
    );
  }

  return (
    <div className={EVENT_CARD_CLASS}>
      <IconCell>
        <Send size={16} aria-hidden="true" className="rtl:-scale-x-100" />
      </IconCell>
      <div className="flex-1 min-w-0">
        <div className="font-body text-sm font-semibold text-[var(--fs-ink)]">שיוך נשלח</div>
        <div className="font-body text-xs text-[var(--fs-muted)]">
          <bdi>{event.title}</bdi>
        </div>
      </div>
      <span
        dir="ltr"
        className="font-mono text-xs text-[var(--fs-muted)] whitespace-nowrap shrink-0"
      >
        {dateStr}
      </span>
    </div>
  );
}

interface TimelineBoxProps {
  sessions: WorkoutSession[];
  checkIns: CheckIn[];
  assignments: Assignment[];
}

export function TimelineBox({ sessions, checkIns, assignments }: TimelineBoxProps) {
  const events = buildTimeline(sessions, checkIns, assignments);

  if (events.length === 0) {
    return <InlineEmpty>אין פעילות עדיין.</InlineEmpty>;
  }

  return (
    <div>
      {events.map((event) => (
        <EventRow key={`${event.kind}-${event.id}`} event={event} />
      ))}
    </div>
  );
}
