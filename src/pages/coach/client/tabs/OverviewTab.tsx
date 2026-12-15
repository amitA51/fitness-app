// ============================================================================
// CLIENT 360 — Overview tab (סקירה)
// ============================================================================

import { MessageSquare } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../../components/ui/Button';
import { ConfirmDialog } from '../../../../components/ui/ConfirmDialog';
import { showToast } from '../../../../components/ui/GlobalToast';
import {
  type ClientAnalytics,
  type DayAdherence,
  clientStatusMeta,
  getClientWeekAdherence,
} from '../../../../services/coach/coachAnalytics';
import { setClientStatus } from '../../../../services/coach/relationshipService';
import type { BodyWeightEntry } from '../../../../types';
import type { CoachClient } from '../../../../types/coach';
import { Section } from '../../_shared';
import { EMPTY_DASH } from '../../_sharedUtils';
import { useAsyncData } from '../../useAsyncData';
import { WeekGrid } from '../WeekGrid';
import { Stat } from '../widgets';
import { type ClientVerdict, computeVerdict, lastActivityLabel } from './overviewVerdict';

interface OverviewTabProps {
  clientId: string;
  link: CoachClient | null;
  analytics: ClientAnalytics | null;
  latestWeight: number | undefined;
  /** Body-weight entries (newest-first) — already loaded by the orchestrator. */
  weights: BodyWeightEntry[];
  /** Open the 1:1 thread with this client (the header's message action). */
  onMessage: () => void;
  /** Called after a successful status change so the orchestrator can navigate away. */
  onPaused: () => void;
  /** Called after a paused trainee is made active again, to reload the screen. */
  onResumed: () => void;
}

/** Composed verdict strip: severity dot + Hebrew sentence + relevant action. */
function VerdictStrip({ verdict, onMessage }: { verdict: ClientVerdict; onMessage: () => void }) {
  return (
    <div className="flex items-center gap-3 px-3.5 py-3 mb-3 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--shadow-card)]">
      <span
        aria-hidden="true"
        className="shrink-0 size-2 rounded-full"
        style={{ background: verdict.tone }}
      />
      <p
        dir="auto"
        className="flex-1 min-w-0 m-0 font-body text-sm font-semibold text-[var(--fs-ink)] leading-[1.4]"
      >
        {verdict.sentence}
      </p>
      {verdict.action === 'message' && (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={onMessage}
          className="shrink-0 whitespace-nowrap"
        >
          <MessageSquare size={14} aria-hidden="true" />
          שלחו הודעה
        </Button>
      )}
    </div>
  );
}

export function OverviewTab({
  clientId,
  link,
  analytics,
  latestWeight,
  weights,
  onMessage,
  onPaused,
  onResumed,
}: OverviewTabProps) {
  const [confirmPause, setConfirmPause] = useState(false);
  const [busy, setBusy] = useState(false);
  const verdict = computeVerdict(analytics, weights, link?.status);

  const adherenceQ = useAsyncData<DayAdherence[]>(
    () => getClientWeekAdherence(clientId),
    [],
    [clientId]
  );

  const pause = async () => {
    if (!link) return;
    setBusy(true);
    const { error } = await setClientStatus(link.id, 'paused');
    setBusy(false);
    setConfirmPause(false);
    if (error) {
      showToast('השהיית המתאמן נכשלה', 'error');
      return;
    }
    showToast('המתאמן הושהה', 'success');
    onPaused();
  };

  const resume = async () => {
    if (!link) return;
    setBusy(true);
    const { error } = await setClientStatus(link.id, 'active');
    setBusy(false);
    if (error) {
      showToast(
        error.includes('seat_limit_reached')
          ? 'כל המקומות תפוסים. השהו מתאמן אחר כדי לחדש.'
          : 'החידוש נכשל. נסו שוב.',
        'error'
      );
      return;
    }
    showToast('המתאמן חזר לפעיל', 'success');
    onResumed();
  };

  return (
    <>
      <VerdictStrip verdict={verdict} onMessage={onMessage} />

      <Section title="תקציר">
        <div className="grid grid-cols-2 gap-2">
          <Stat
            label="מצב"
            value={
              link?.status === 'paused'
                ? 'מושהה'
                : analytics
                  ? clientStatusMeta(analytics.level).label
                  : EMPTY_DASH
            }
            color={
              link?.status === 'paused'
                ? 'var(--fs-muted)'
                : analytics
                  ? clientStatusMeta(analytics.level).color
                  : undefined
            }
          />
          <Stat
            label="אימונים (7 ימים)"
            value={analytics ? String(analytics.sessionsLast7) : EMPTY_DASH}
          />
          <Stat label="פעילות אחרונה" value={lastActivityLabel(analytics?.daysSinceActivity)} />
          <Stat label="משקל אחרון" value={latestWeight ? `${latestWeight} ק״ג` : EMPTY_DASH} />
        </div>
      </Section>

      <Section title="השבוע במבט-על">
        <WeekGrid
          days={adherenceQ.data}
          loading={adherenceQ.loading}
          error={adherenceQ.error}
          onRetry={adherenceQ.reload}
        />
      </Section>

      {link && link.status === 'active' && (
        <Section title="ניהול">
          <Button
            type="button"
            variant="secondary"
            fullWidth
            isLoading={busy}
            onClick={() => setConfirmPause(true)}
          >
            השהיית מתאמן
          </Button>
          <ConfirmDialog
            isOpen={confirmPause}
            variant="danger"
            title="השהיית מתאמן"
            description="המתאמן יעבור למצב מושהה ולא יקבל שיוכים חדשים עד לחידוש הקשר. אפשר להחזיר אותו לפעיל בכל עת."
            confirmLabel="השהיה"
            onConfirm={pause}
            onCancel={() => setConfirmPause(false)}
          />
        </Section>
      )}

      {link && link.status === 'paused' && (
        <Section title="ניהול">
          <Button
            type="button"
            variant="primary"
            fullWidth
            isLoading={busy}
            onClick={() => void resume()}
          >
            החזרה לפעיל
          </Button>
        </Section>
      )}
    </>
  );
}

export default OverviewTab;
