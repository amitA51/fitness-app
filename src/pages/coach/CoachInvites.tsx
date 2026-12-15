// ============================================================================
// COACH INVITES — create / share / revoke invites
// ============================================================================

import { Copy, MessageCircle, QrCode, RotateCcw, Share2, Trash2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { showToast } from '../../components/ui/GlobalToast';
import { Input } from '../../components/ui/Input';
import { Sheet } from '../../components/ui/Sheet';
import {
  createInvite,
  getSeatUsage,
  inviteLink,
  inviteMessage,
  listInvites,
  revokeInvite,
  whatsAppInviteUrl,
} from '../../services/coach';
import type { CoachInvite, InviteStatus } from '../../types/coach';
import { openExternalLink } from '../../utils/externalLink';
import {
  CoachPage,
  ListSkeleton,
  Section,
  SectionError,
  formatDate,
  useAsyncData,
} from './_shared';

// Invite status → Hebrew (never surface the raw English enum in the meta line).
const INVITE_STATUS_LABEL: Record<InviteStatus, string> = {
  pending: 'ממתינה',
  accepted: 'התקבלה',
  revoked: 'בוטלה',
  expired: 'פגה',
};

/** Sort pending invites to the top, preserving created_at desc within each band. */
const sortPendingFirst = (invites: CoachInvite[]): CoachInvite[] =>
  [...invites].sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending'));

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

  const sorted = useMemo(() => sortPendingFirst(invites), [invites]);
  // The newest pending invite gets its own card with the WhatsApp button, so
  // the step after "create" is obvious; every other invite is a list row.
  const featured = useMemo(() => sorted.find((inv) => inv.status === 'pending') ?? null, [sorted]);
  const others = useMemo(() => sorted.filter((inv) => inv.id !== featured?.id), [sorted, featured]);

  // Shared create path for the form and the per-row "recreate" action. The
  // server now also enforces seats on insert (trg_enforce_invite_seat_limit) —
  // map its typed rejection to a specific message, not the generic failure.
  const createWith = async (label?: string) => {
    if (seats.full) return; // a full coach must not mint codes that fail at accept-time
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

  // Copy only the short code (for dictating in person / typing on /my-coach).
  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      showToast('הקוד הועתק', 'success');
    } catch {
      showToast('ההעתקה נכשלה', 'error');
    }
  };

  // Native share sheet (already used elsewhere in the app); falls back to copy.
  // The text carries the link AND the code, for a trainee who installs first.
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

  // WhatsApp's own link opens the app (or WhatsApp Web) with the message typed.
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

  // Hide the seat subtitle until the real limit resolves (avoid a '0/0' flash)
  // and while no seat is used (no "0/5" to a coach with nobody yet); wrap the
  // count in an LTR bdi so the slash/number group can't reorder in RTL.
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
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-muted)',
              marginBottom: 10,
            }}
          >
            הגעתם לתקרת המושבים (<bdi dir="ltr">{seats.limit}</bdi> מתאמנים). נסו להגדיל את התקרה
            בעתיד כשמסלולים בתשלום יהיו זמינים, או פנו לתמיכה.
          </p>
        )}
        {!seats.full && !loading && !error && invites.length === 0 && (
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              lineHeight: 1.6,
              color: 'var(--fs-muted)',
              margin: '0 0 10px',
            }}
          >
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
          // Once an invite is waiting to be sent, sending it is the main step;
          // a further code is the secondary one.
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
          <div
            style={{
              padding: 18,
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-2xl)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--fs-muted)',
              }}
            >
              קוד ההזמנה
            </div>
            <button
              type="button"
              dir="ltr"
              onClick={() => copyCode(featured.code)}
              aria-label={`העתקת הקוד ${featured.code}`}
              className="block min-h-[44px] rounded-[var(--radius-md)] active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: '0.04em',
                color: 'var(--fs-heading)',
                background: 'none',
                border: 'none',
                padding: 0,
                cursor: 'pointer',
              }}
            >
              {featured.code}
            </button>
            <div
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
                color: 'var(--fs-muted)',
                overflowWrap: 'anywhere',
              }}
            >
              {featured.email && (
                <>
                  <bdi>{featured.email}</bdi> ·{' '}
                </>
              )}
              בתוקף עד <bdi dir="ltr">{formatDate(featured.expiresAt)}</bdi>
            </div>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                lineHeight: 1.6,
                color: 'var(--fs-muted)',
                margin: '10px 0 12px',
              }}
            >
              בהודעה יש קישור וקוד. מי שפותח את הקישור מצטרף אליכם.
            </p>
            <Button
              variant="primary"
              fullWidth
              icon={<MessageCircle size={18} aria-hidden="true" />}
              onClick={() => sendWhatsApp(featured.code)}
              style={{ minHeight: 48 }}
            >
              שליחה בוואטסאפ
            </Button>
            <div className="flex items-center gap-2 mt-2">
              <PendingInviteActions
                onQr={() => setQrInvite(featured)}
                onShare={() => void share(featured.code)}
                onCopy={() => void copy(featured.code)}
                onRevoke={() => setRevokeId(featured.id)}
              />
            </div>
          </div>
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
              // Phones: the code + its line take the full width and the icon
              // actions sit on a second row, so four 44px buttons no longer
              // squeeze the label/email. From `sm` up there is room for one row.
              <div
                key={inv.id}
                className="px-4 py-3 mb-2 sm:flex sm:items-center sm:gap-3"
                style={{
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-xl)',
                  boxShadow: 'var(--elevation-1)',
                }}
              >
                <div className="min-w-0 sm:flex-1">
                  <button
                    type="button"
                    dir="ltr"
                    onClick={() => copyCode(inv.code)}
                    aria-label={`העתקת הקוד ${inv.code}`}
                    className="block min-h-[44px] rounded-[var(--radius-md)] active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 18,
                      fontWeight: 700,
                      letterSpacing: '-0.01em',
                      color: 'var(--fs-heading)',
                      textAlign: 'start',
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                    }}
                  >
                    {inv.code}
                  </button>
                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      color: 'var(--fs-muted)',
                      // A long email has no spaces to wrap at; without this it ran
                      // under the four action buttons beside it.
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {inv.email ? <bdi>{inv.email}</bdi> : 'קוד משותף'} ·{' '}
                    {INVITE_STATUS_LABEL[inv.status] ?? inv.status} · תוקף{' '}
                    <bdi dir="ltr">{formatDate(inv.expiresAt)}</bdi>
                  </div>
                </div>
                <div className="flex items-center gap-2 mt-2 sm:mt-0">
                  {inv.status === 'pending' ? (
                    <PendingInviteActions
                      onQr={() => setQrInvite(inv)}
                      onShare={() => void share(inv.code)}
                      onCopy={() => void copy(inv.code)}
                      onRevoke={() => setRevokeId(inv.id)}
                    />
                  ) : (
                    // Expired/revoked/accepted rows are re-creatable in one tap —
                    // a fresh code with the same label (disabled when seats are full).
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="יצירת הזמנה חדשה מהזמנה זו"
                      disabled={seats.full || busy}
                      onClick={() => void createWith(inv.email ?? undefined)}
                      className="shrink-0"
                    >
                      <RotateCcw size={16} aria-hidden="true" />
                    </Button>
                  )}
                </div>
              </div>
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

      {/* QR sheet — in-person onboarding: the trainee scans the invite link. */}
      <Sheet
        isOpen={qrInvite !== null}
        onClose={() => setQrInvite(null)}
        title="סריקת הזמנה"
        footer={
          qrInvite && (
            <Button variant="primary" fullWidth onClick={() => copy(qrInvite.code)}>
              העתקת הקישור
            </Button>
          )
        }
      >
        {qrInvite && (
          <div className="flex flex-col items-center gap-4 py-2">
            {/* Fixed black-on-white, NOT theme tokens: QR scanners need maximal
                contrast and a light quiet zone in both light and dark modes. */}
            <div
              role="img"
              aria-label={`קוד QR להזמנה ${qrInvite.code}`}
              style={{
                background: '#ffffff',
                padding: 16,
                lineHeight: 0,
                borderRadius: 'var(--radius-xl)',
                border: '1px solid var(--color-border)',
              }}
            >
              <QRCodeSVG
                value={inviteLink(qrInvite.code)}
                size={208}
                bgColor="#ffffff"
                fgColor="#0d1516"
                level="M"
                aria-hidden="true"
              />
            </div>
            <div
              dir="ltr"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 20,
                fontWeight: 700,
                letterSpacing: '-0.01em',
                color: 'var(--fs-heading)',
              }}
            >
              {qrInvite.code}
            </div>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                textAlign: 'center',
                margin: 0,
                lineHeight: 1.6,
              }}
            >
              המתאמן סורק את הקוד עם המצלמה ומגיע ישירות למסך ההצטרפות.
            </p>
          </div>
        )}
      </Sheet>
    </CoachPage>
  );
}

/** The four icon actions of a pending invite (QR, share, copy link, revoke), 44px each. */
function PendingInviteActions({
  onQr,
  onShare,
  onCopy,
  onRevoke,
}: {
  onQr: () => void;
  onShare: () => void;
  onCopy: () => void;
  onRevoke: () => void;
}) {
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="הצגת קוד QR"
        onClick={onQr}
        className="shrink-0"
      >
        <QrCode size={16} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="שיתוף ההזמנה"
        onClick={onShare}
        className="shrink-0"
      >
        <Share2 size={16} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="העתקת הקישור"
        onClick={onCopy}
        className="shrink-0"
      >
        <Copy size={16} aria-hidden="true" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label="ביטול ההזמנה"
        onClick={onRevoke}
        className="shrink-0"
      >
        <Trash2 size={16} aria-hidden="true" />
      </Button>
    </>
  );
}
