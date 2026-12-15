// ============================================================================
// COACH INVITES — create / share / revoke invites
// ============================================================================

import { useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { showToast } from '../../components/ui/GlobalToast';
import { Input } from '../../components/ui/Input';
import {
  createInvite,
  inviteLink,
  inviteMessage,
  listInvites,
  revokeInvite,
  whatsAppInviteUrl,
} from '../../services/coach/inviteService';
import { getSeatUsage } from '../../services/coach/relationshipService';
import type { CoachInvite } from '../../types/coach';
import { openExternalLink } from '../../utils/externalLink';
import { FeaturedInviteCard, InviteListRow, InviteQrSheet } from './CoachInviteCards';
import { CoachPage, ListSkeleton, Section, SectionError } from './_shared';
import { useAsyncData } from './useAsyncData';

/** Sort pending invites to the top, preserving created_at desc within each band. */
function sortPendingFirst(invites: readonly CoachInvite[]): CoachInvite[] {
  const pending: CoachInvite[] = [];
  const rest: CoachInvite[] = [];
  for (const inv of invites) {
    if (inv.status === 'pending') pending.push(inv);
    else rest.push(inv);
  }
  return [...pending, ...rest];
}

export default function CoachInvites() {
  const {
    data: invites,
    loading,
    error,
    reload,
  } = useAsyncData<CoachInvite[]>(() => listInvites(), []);
  const { data: seats, reload: reloadSeats } = useAsyncData(() => getSeatUsage(), {
    used: 0,
    limit: 0,
    full: false,
  });
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [revokeId, setRevokeId] = useState<string | null>(null);
  const [qrInvite, setQrInvite] = useState<CoachInvite | null>(null);

  const { featured, others } = useMemo(() => {
    const sorted = sortPendingFirst(invites);
    const first = sorted[0]?.status === 'pending' ? sorted[0] : null;
    return {
      featured: first,
      others: first ? sorted.slice(1) : sorted,
    };
  }, [invites]);

  const createWith = async (label?: string) => {
    if (seats.full) return;
    setBusy(true);
    try {
      await createInvite(label);
      setEmail('');
      reload();
      reloadSeats();
      showToast('הזמנה נוצרה', 'success');
    } catch (e) {
      if (e instanceof Error && e.message === 'seat_limit') {
        showToast('הגעתם לתקרת המושבים — אי אפשר ליצור הזמנה חדשה', 'error');
        reloadSeats();
      } else {
        showToast('יצירת ההזמנה נכשלה', 'error');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = () => createWith(email || undefined);

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(inviteLink(code));
      showToast('הקישור הועתק', 'success');
    } catch {
      showToast('ההעתקה נכשלה', 'error');
    }
  };

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast('הקוד הועתק', 'success');
    } catch {
      showToast('ההעתקה נכשלה', 'error');
    }
  };

  const share = async (code: string) => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'הזמנה לאימון', text: inviteMessage(code) });
        return;
      } catch {
        // User cancelled or share unavailable — fall through to clipboard.
      }
    }
    await copy(code);
  };

  const sendWhatsApp = (code: string) => {
    void openExternalLink(whatsAppInviteUrl(code));
  };

  const confirmRevoke = async () => {
    if (!revokeId) return;
    const { error: revokeError } = await revokeInvite(revokeId);
    setRevokeId(null);
    if (revokeError) {
      showToast('ביטול ההזמנה נכשל', 'error');
      return;
    }
    reload();
    showToast('ההזמנה בוטלה', 'success');
  };

  const seatSubtitle =
    seats.limit > 0 && seats.used > 0 ? (
      <>
        <bdi dir="ltr">
          {seats.used}/{seats.limit}
        </bdi>{' '}
        מושבים
      </>
    ) : undefined;

  return (
    <CoachPage title="הזמנות" subtitle={seatSubtitle}>
      <Section title="הזמנה חדשה">
        {seats.full && (
          <p className="font-body text-[13px] text-[var(--fs-muted)] mt-0 mb-2.5">
            הגעתם לתקרת המושבים (<bdi dir="ltr">{seats.limit}</bdi> מתאמנים). נסו להגדיל את התקרה
            בעתיד כשמסלולים בתשלום יהיו זמינים, או פנו לתמיכה.
          </p>
        )}
        {!seats.full && !loading && !error && invites.length === 0 && (
          <p className="font-body text-[13px] leading-[1.6] text-[var(--fs-muted)] mt-0 mb-2.5">
            צרו קוד ושלחו אותו למתאמן בוואטסאפ. ההצטרפות לוקחת פחות מדקה.
          </p>
        )}
        <div className="mb-2">
          <Input
            label="שם או תזכורת (אופציונלי)"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="למשל: דני מהבוקר"
            aria-label="שם או תזכורת למתאמן"
            disabled={seats.full}
          />
        </div>
        <Button
          type="button"
          variant={featured ? 'secondary' : 'primary'}
          fullWidth
          isLoading={busy}
          disabled={seats.full}
          onClick={handleCreate}
        >
          יצירת קוד הזמנה
        </Button>
      </Section>

      {featured && !loading && !error && (
        <Section title="שליחה למתאמן">
          <FeaturedInviteCard
            invite={featured}
            onCopyCode={() => void copyCode(featured.code)}
            onWhatsApp={() => sendWhatsApp(featured.code)}
            onQr={() => setQrInvite(featured)}
            onShare={() => void share(featured.code)}
            onCopyLink={() => void copy(featured.code)}
            onRevoke={() => setRevokeId(featured.id)}
          />
        </Section>
      )}

      {(loading || error || others.length > 0) && (
        <Section title={featured ? 'הזמנות קודמות' : 'הזמנות שנוצרו'}>
          {loading ? (
            <ListSkeleton rows={3} />
          ) : error ? (
            <SectionError onRetry={reload} />
          ) : (
            others.map((inv) => (
              <InviteListRow
                key={inv.id}
                invite={inv}
                seatsFull={seats.full}
                busy={busy}
                onCopyCode={() => void copyCode(inv.code)}
                onQr={() => setQrInvite(inv)}
                onShare={() => void share(inv.code)}
                onCopyLink={() => void copy(inv.code)}
                onRevoke={() => setRevokeId(inv.id)}
                onRecreate={() => void createWith(inv.email ?? undefined)}
              />
            ))
          )}
        </Section>
      )}

      <ConfirmDialog
        isOpen={revokeId !== null}
        variant="danger"
        title="ביטול הזמנה"
        description="הקוד יפסיק לעבוד מיידית. לא ניתן לשחזר הזמנה שבוטלה."
        confirmLabel="ביטול ההזמנה"
        cancelLabel="חזרה"
        onConfirm={confirmRevoke}
        onCancel={() => setRevokeId(null)}
      />

      <InviteQrSheet
        invite={qrInvite}
        onClose={() => setQrInvite(null)}
        onCopyLink={(code) => void copy(code)}
      />
    </CoachPage>
  );
}
