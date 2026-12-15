// ============================================================================
// COACH HOME — the coach's command center (their "/" home screen).
// Attention triage, quick links, aggregate overview. The full searchable
// roster lives on /coach/clients (CoachClients).
// ============================================================================

import {
  Check,
  ChevronLeft,
  ClipboardList,
  Dumbbell,
  LineChart,
  MessageSquare,
  UserPlus,
  Users,
} from 'lucide-react';
import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { FadeIn } from '../../components/motion/FadeIn';
import { Button } from '../../components/ui/Button';
import { useCoach } from '../../contexts/CoachContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useUnreadMessages } from '../../hooks/useUnreadMessages';
import {
  type RosterEntry,
  type TodayScheduleCount,
  applyCheckInReadiness,
  getClientsRoster,
  getSeatUsage,
  listClients,
  withFallbackNames,
} from '../../services/coach';
import { triggerHapticIntensity } from '../../utils/haptics';
import { deriveTriageCategory } from './QuickReplyBar';
import { CoachPage, ListSkeleton, Section, SectionError, useAsyncData } from './_shared';
import {
  AttentionRow,
  OverviewStat,
  QuickLink,
  RowSignalChips,
  useRosterSignals,
} from './rosterPrimitives';

/** Max rows shown in the "awaiting reply" triage bucket on the home screen. */
const AWAITING_REPLY_CAP = 3;

export default function CoachHome() {
  const navigate = useNavigate();
  const { coachProfile, loading: coachLoading } = useCoach();
  const {
    data: rows,
    loading,
    error,
    reload,
  } = useAsyncData<RosterEntry[]>(
    () =>
      listClients('active')
        .then(withFallbackNames)
        .then((clients) => getClientsRoster(clients)),
    []
  );
  const { data: seats } = useAsyncData(() => getSeatUsage(), { used: 0, limit: 0, full: false });
  const unread = useUnreadMessages();
  // A coach with nobody linked yet gets the getting-started card and nothing
  // else: no quick links to empty screens, no second invite button, no "0/5".
  const hasClients = rows.length > 0;

  // Command-center signals: unread-per-client, recent check-ins, today's plan.
  // ONE batched fetch per source via the shared hook (no N+1); while loading,
  // the schedule-dependent overview stats render a placeholder (not a hard 0)
  // and the per-row chips stay hidden so the page never flashes "0 planned".
  const clientIds = useMemo(() => rows.map((r) => r.client.clientId), [rows]);
  const { signals, signalsLoading } = useRosterSignals(clientIds);

  // Incorporate latest check-in low-readiness triage without a duplicate query.
  const mergedRows = useMemo(
    () =>
      !signalsLoading && signals.lowReadinessIds.size > 0
        ? applyCheckInReadiness(rows, signals.lowReadinessIds)
        : rows,
    [rows, signalsLoading, signals.lowReadinessIds]
  );

  // Top 3 of the roster's "בסיכון" and "צריך תשומת לב" trainees, in the
  // roster's order (getClientsRoster sorts at risk first). The same groups and
  // reason line as /coach/clients: a trainee who trains but skips most planned
  // workouts, reports low readiness/fatigue, or whose program is ending is
  // flagged here too, not only by days without a workout.
  const attentionRows = useMemo(
    () => mergedRows.filter((r) => r.standing.bucket !== 'on_track').slice(0, 3),
    [mergedRows]
  );
  const needsAttentionCount = useMemo(
    () => mergedRows.filter((r) => r.standing.bucket !== 'on_track').length,
    [mergedRows]
  );

  // "Awaiting reply" bucket: clients with unread messages waiting on the coach —
  // ranked ABOVE the staleness list because answering is the highest-frequency
  // triage action. Reuses the already-fetched unread signal (no new query),
  // sorted by unread desc and capped at 3. A client can also be in the staleness
  // list below — each bucket answers a different question.
  const awaitingReplyRows = useMemo(
    () =>
      mergedRows
        .map((r) => ({ row: r, unread: signals.unreadByClient[r.client.clientId] ?? 0 }))
        .filter((x) => x.unread > 0)
        .sort((a, b) => b.unread - a.unread)
        .slice(0, AWAITING_REPLY_CAP),
    [mergedRows, signals.unreadByClient]
  );

  // "Planned for today" = full scheduled-today denominator (still-planned OR
  // already-done), so "כבר התאמנו" reads as a subset of it (a progress pair)
  // instead of the two counts contradicting once everyone finishes.
  const dueToday = useMemo(
    () => Object.values(signals.scheduledToday).filter((c) => c.planned > 0 || c.done > 0).length,
    [signals.scheduledToday]
  );
  const trainedToday = useMemo(
    () => Object.values(signals.scheduledToday).filter((c) => c.done > 0).length,
    [signals.scheduledToday]
  );

  // Celebration haptic: fire ONCE when any attention row has trained today,
  // instead of one buzz per WinChip on passive render (which felt like a stutter).
  const anyAttentionTrained = useMemo(
    () =>
      !signalsLoading &&
      attentionRows.some((r) => (signals.scheduledToday[r.client.clientId]?.done ?? 0) > 0),
    [signalsLoading, attentionRows, signals.scheduledToday]
  );
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (anyAttentionTrained && !reducedMotion) triggerHapticIntensity('light');
  }, [anyAttentionTrained, reducedMotion]);

  // Hide the seat subtitle until it is meaningful — avoids a "0/0 מושבים" flash
  // before getSeatUsage resolves, and a "0/5" to a coach with nobody yet; the
  // digits render LTR inside the RTL header.
  const seatSubtitle =
    seats.limit > 0 && seats.used > 0 ? (
      <>
        <bdi dir="ltr">
          {seats.used}/{seats.limit}
        </bdi>{' '}
        מושבים
      </>
    ) : undefined;

  if (coachLoading) {
    return (
      <CoachPage title="מרכז המאמן" hideBack>
        <ListSkeleton rows={4} />
      </CoachPage>
    );
  }

  return (
    <CoachPage
      title={coachProfile?.businessName || 'מרכז המאמן'}
      subtitle={seatSubtitle}
      hideBack
      actions={
        hasClients ? (
          <Button
            variant="primary"
            size="icon"
            aria-label="הזמנת מתאמן"
            onClick={() => navigate('/coach/invites')}
            className="shrink-0"
          >
            <UserPlus size={18} aria-hidden="true" />
          </Button>
        ) : undefined
      }
    >
      {loading ? (
        <Section title="דורשים טיפול היום">
          <ListSkeleton rows={3} />
        </Section>
      ) : error ? (
        <Section title="דורשים טיפול היום">
          <SectionError onRetry={reload} />
        </Section>
      ) : rows.length === 0 ? (
        <CoachEmptyState
          onInvite={() => navigate('/coach/invites')}
          onBuildProgram={() => navigate('/coach/programs')}
        />
      ) : (
        <div className="lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
          {/* Primary 8/12 triage column */}
          <div className="lg:col-span-8 min-w-0">
            {/* ממתינים לתשובה — answering a message is the highest-frequency triage
                action, so this bucket sits ABOVE the staleness list. Hidden while
                the unread signal is in flight (so it never flashes then collapses)
                and when nobody is waiting. */}
            {!signalsLoading && awaitingReplyRows.length > 0 && (
              <Section title="ממתינים לתשובה">
                {awaitingReplyRows.map(({ row, unread: rowUnread }) => (
                  <AttentionRowWithSignals
                    key={`reply-${row.client.id}`}
                    row={row}
                    unread={rowUnread}
                    hasRecentCheckIn={signals.recentCheckIns.has(row.client.clientId)}
                    lowReadiness={
                      row.standing.lowReadiness || signals.lowReadinessIds.has(row.client.clientId)
                    }
                    highFatigue={row.standing.highFatigue || row.analytics.highFatigue}
                    today={signals.scheduledToday[row.client.clientId]}
                    signalsLoading={signalsLoading}
                    onOpenClient={() => navigate(`/coach/clients/${row.client.clientId}`)}
                    onMessage={() =>
                      navigate(`/coach/messages/${row.client.clientId}`, {
                        state: { triageContext: deriveTriageCategory(row.standing, row.analytics) },
                      })
                    }
                  />
                ))}
              </Section>
            )}

            {/* דורשים טיפול היום */}
            <Section title="דורשים טיפול היום">
              {attentionRows.length === 0 ? (
                <AllActiveState />
              ) : (
                <>
                  {attentionRows.map((row) => (
                    <AttentionRowWithSignals
                      key={row.client.id}
                      row={row}
                      unread={signals.unreadByClient[row.client.clientId] ?? 0}
                      hasRecentCheckIn={signals.recentCheckIns.has(row.client.clientId)}
                      lowReadiness={
                        row.standing.lowReadiness ||
                        signals.lowReadinessIds.has(row.client.clientId)
                      }
                      highFatigue={row.standing.highFatigue || row.analytics.highFatigue}
                      today={signals.scheduledToday[row.client.clientId]}
                      signalsLoading={signalsLoading}
                      onOpenClient={() => navigate(`/coach/clients/${row.client.clientId}`)}
                      onMessage={() =>
                        navigate(`/coach/messages/${row.client.clientId}`, {
                          state: {
                            triageContext: deriveTriageCategory(row.standing, row.analytics),
                          },
                        })
                      }
                    />
                  ))}
                  {needsAttentionCount > 3 && (
                    <Button
                      variant="ghost"
                      fullWidth
                      onClick={() =>
                        navigate('/coach/clients', { state: { filter: 'needs_attention' } })
                      }
                      className="mt-1"
                    >
                      <bdi dir="ltr">+{needsAttentionCount - 3}</bdi> נוספים שדורשים טיפול
                    </Button>
                  )}
                </>
              )}
            </Section>
          </div>

          {/* Sticky 4/12 command rail */}
          <aside
            className="lg:col-span-4 lg:sticky lg:top-6 min-w-0"
            aria-label="סקירה ופעולות מהירות"
          >
            {/* Aggregate overview — clickable stats pre-filter /coach/clients */}
            <Section title="סקירה כללית">
              <div className="grid grid-cols-3 gap-2">
                <OverviewStat
                  label="מתוכננים להיום"
                  value={dueToday}
                  color="var(--fs-accent-text)"
                  indicator="due"
                  loading={signalsLoading}
                  onClick={() => navigate('/coach/clients', { state: { filter: 'due_today' } })}
                />
                <OverviewStat
                  label="כבר התאמנו"
                  value={trainedToday}
                  color="var(--fs-accent-text)"
                  indicator="trained"
                  loading={signalsLoading}
                  onClick={() => navigate('/coach/clients', { state: { filter: 'trained_today' } })}
                />
                <OverviewStat
                  label="דורשים תשומת לב"
                  value={needsAttentionCount}
                  color="var(--fs-warn)"
                  onClick={() =>
                    navigate('/coach/clients', { state: { filter: 'needs_attention' } })
                  }
                />
              </div>
            </Section>

            {/* Quick links — 4-col grid including תוכניות */}
            <Section title="קיצורי דרך">
              <div className="grid grid-cols-4 gap-2">
                <QuickLink
                  icon={<UserPlus size={18} aria-hidden="true" />}
                  label="הזמנות"
                  onClick={() => navigate('/coach/invites')}
                />
                <QuickLink
                  icon={<Users size={18} aria-hidden="true" />}
                  label="קבוצות"
                  onClick={() => navigate('/coach/groups')}
                />
                <QuickLink
                  icon={<ClipboardList size={18} aria-hidden="true" />}
                  label="תוכניות"
                  onClick={() => navigate('/coach/programs')}
                />
                <QuickLink
                  icon={<MessageSquare size={18} aria-hidden="true" />}
                  label="הודעות"
                  onClick={() => navigate('/coach/messages')}
                  badge={unread}
                />
              </div>
            </Section>

            {/* Jump to the full roster */}
            <Section>
              <Button
                variant="secondary"
                fullWidth
                onClick={() => navigate('/coach/clients')}
                aria-label="לכל המתאמנים"
              >
                <span className="inline-flex items-center gap-2">
                  כל המתאמנים
                  <ChevronLeft size={16} aria-hidden="true" />
                </span>
              </Button>
            </Section>
          </aside>
        </div>
      )}
    </CoachPage>
  );
}

// ── Coach empty state ──────────────────────────────────────────────────────────
// What a coach with zero clients sees: one line saying what to do, three short
// numbered steps showing how the platform works, ONE primary action (invite)
// and a quieter second one for a coach who builds a program first. FadeIn
// honors prefers-reduced-motion.

const ONBOARD_STEPS: readonly { icon: React.ReactNode; title: string; body: string }[] = [
  {
    icon: <UserPlus size={18} aria-hidden="true" />,
    title: 'הזמינו מתאמן',
    body: 'שלחו קוד וקישור בוואטסאפ.',
  },
  {
    icon: <Dumbbell size={18} aria-hidden="true" />,
    title: 'בנו תוכנית',
    body: 'תוכנית אחת אפשר לשייך לכל מתאמן.',
  },
  {
    icon: <LineChart size={18} aria-hidden="true" />,
    title: 'עקבו אחר ההתקדמות',
    body: 'האימונים והצ׳ק-אינים של המתאמנים מגיעים אליכם.',
  },
];

function CoachEmptyState({
  onInvite,
  onBuildProgram,
}: {
  onInvite: () => void;
  onBuildProgram: () => void;
}) {
  return (
    <Section>
      <FadeIn>
        <div
          style={{
            padding: '20px 18px',
            background: 'var(--fs-surface)',
            border: '1px solid var(--color-border)',
            borderRadius: 'var(--radius-2xl)',
            boxShadow: 'var(--elevation-1)',
            marginBlockEnd: 12,
          }}
        >
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              color: 'var(--fs-heading)',
              margin: 0,
            }}
          >
            בואו נתחיל
          </h2>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-muted)',
              lineHeight: 1.6,
              margin: '6px 0 18px',
            }}
          >
            הזמינו את המתאמן הראשון. ההצטרפות לוקחת פחות מדקה.
          </p>

          <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 14 }}>
            {ONBOARD_STEPS.map((step, i) => (
              <li key={step.title} className="flex items-start gap-3">
                <span
                  aria-hidden="true"
                  style={{
                    flexShrink: 0,
                    width: 36,
                    height: 36,
                    borderRadius: 999,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--btn-primary-bg)',
                    color: 'var(--btn-primary-text)',
                  }}
                >
                  {step.icon}
                </span>
                <div className="min-w-0">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'baseline',
                      gap: 6,
                      fontFamily: 'var(--font-body)',
                      fontSize: 15,
                      fontWeight: 700,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    <span
                      dir="ltr"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 11,
                        fontWeight: 700,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      {i + 1}
                    </span>
                    {step.title}
                  </div>
                  <div
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 13,
                      color: 'var(--fs-muted)',
                      lineHeight: 1.55,
                      marginTop: 2,
                    }}
                  >
                    {step.body}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </FadeIn>

      <Button
        variant="primary"
        fullWidth
        icon={<UserPlus size={18} aria-hidden="true" />}
        onClick={onInvite}
        style={{ minHeight: 48 }}
      >
        הזמנת מתאמן
      </Button>
      <Button
        variant="ghost"
        fullWidth
        icon={<Dumbbell size={18} aria-hidden="true" />}
        onClick={onBuildProgram}
        className="mt-2"
        style={{ minHeight: 48 }}
      >
        בניית תוכנית
      </Button>
    </Section>
  );
}

// ── All-active state ────────────────────────────────────────────────────────────
// Shown when no client needs attention. A SOFT, NON-blinking affirmation — a
// calm accent-tinted disc + check, not an animated "live" dot. Honors
// prefers-reduced-motion via the FadeIn primitive (renders instantly when set).
function AllActiveState() {
  return (
    <FadeIn
      className="flex items-center gap-3"
      style={{
        padding: '14px 16px',
        background: 'var(--fs-surface)',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-xl)',
        boxShadow: 'var(--elevation-1)',
      }}
    >
      <span
        aria-hidden="true"
        style={{
          flexShrink: 0,
          width: 32,
          height: 32,
          borderRadius: 999,
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
          border: '1px solid color-mix(in srgb, var(--fs-accent) 32%, var(--color-border))',
          color: 'var(--fs-accent-text)',
        }}
      >
        <Check size={18} strokeWidth={3} />
      </span>
      <div className="min-w-0">
        <div
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            fontWeight: 600,
            color: 'var(--fs-ink)',
          }}
        >
          כל המתאמנים על המסלול
        </div>
        <div
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            color: 'var(--fs-muted)',
            marginTop: 2,
          }}
        >
          אין מי שדורש טיפול כרגע
        </div>
      </div>
    </FadeIn>
  );
}

// ── AttentionRow + signals wrapper ─────────────────────────────────────────────
// Renders the chips in a thin local wrapper around rosterPrimitives.AttentionRow
// (which this screen does not own) so we never nest interactive elements.

function AttentionRowWithSignals({
  row,
  unread,
  hasRecentCheckIn,
  lowReadiness = false,
  highFatigue = false,
  today,
  signalsLoading,
  onOpenClient,
  onMessage,
}: {
  row: RosterEntry;
  unread: number;
  hasRecentCheckIn: boolean;
  lowReadiness?: boolean;
  highFatigue?: boolean;
  today?: TodayScheduleCount;
  signalsLoading: boolean;
  onOpenClient: () => void;
  onMessage: () => void;
}) {
  return (
    <div>
      {!signalsLoading && (
        <RowSignalChips
          unread={unread}
          hasRecentCheckIn={hasRecentCheckIn}
          lowReadiness={lowReadiness}
          highFatigue={highFatigue}
          today={today}
        />
      )}
      <AttentionRow
        row={row}
        standing={row.standing}
        onOpenClient={onOpenClient}
        onMessage={onMessage}
      />
    </div>
  );
}
