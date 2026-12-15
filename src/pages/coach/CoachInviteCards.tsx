// ============================================================================
// COACH INVITES — featured invite card, invite list row & QR modal sheet
// ============================================================================

import { Copy, MessageCircle, QrCode, RotateCcw, Share2, Trash2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from '../../components/ui/Button';
import { Sheet } from '../../components/ui/Sheet';
import { inviteLink } from '../../services/coach/inviteService';
import type { CoachInvite, InviteStatus } from '../../types/coach';
import { formatDate } from './_sharedUtils';

const INVITE_STATUS_LABEL: Record<InviteStatus, string> = {
  pending: 'ממתינה',
  accepted: 'התקבלה',
  revoked: 'בוטלה',
  expired: 'פגה',
};

/** The four icon actions of a pending invite (QR, share, copy link, revoke), 44px each. */
export function PendingInviteActions({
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
        type="button"
        variant="ghost"
        size="icon"
        aria-label="הצגת קוד QR"
        onClick={onQr}
        className="shrink-0"
      >
        <QrCode size={16} aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="שיתוף ההזמנה"
        onClick={onShare}
        className="shrink-0"
      >
        <Share2 size={16} aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="העתקת הקישור"
        onClick={onCopy}
        className="shrink-0"
      >
        <Copy size={16} aria-hidden="true" />
      </Button>
      <Button
        type="button"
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

export function FeaturedInviteCard({
  invite,
  onCopyCode,
  onWhatsApp,
  onQr,
  onShare,
  onCopyLink,
  onRevoke,
}: {
  invite: CoachInvite;
  onCopyCode: () => void;
  onWhatsApp: () => void;
  onQr: () => void;
  onShare: () => void;
  onCopyLink: () => void;
  onRevoke: () => void;
}) {
  return (
    <div className="p-[18px] bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-2xl)] shadow-[var(--shadow-card)]">
      <div className="font-body text-xs font-semibold text-[var(--fs-muted)]">קוד ההזמנה</div>
      <button
        type="button"
        dir="ltr"
        onClick={onCopyCode}
        aria-label={`העתקת הקוד ${invite.code}`}
        className="focus-ring block min-h-[44px] p-0 bg-transparent border-0 cursor-pointer font-mono text-[28px] font-bold tracking-[0.04em] text-[var(--fs-heading)] rounded-[var(--radius-md)] active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150"
      >
        {invite.code}
      </button>
      <div className="font-mono text-xs text-[var(--fs-muted)] [overflow-wrap:anywhere]">
        {invite.email && (
          <>
            <bdi>{invite.email}</bdi> ·{' '}
          </>
        )}
        בתוקף עד <bdi dir="ltr">{formatDate(invite.expiresAt)}</bdi>
      </div>
      <p className="mt-2.5 mb-3 font-body text-[13px] leading-[1.6] text-[var(--fs-muted)]">
        בהודעה יש קישור וקוד. מי שפותח את הקישור מצטרף אליכם.
      </p>
      <Button
        type="button"
        variant="primary"
        fullWidth
        onClick={onWhatsApp}
        className="min-h-[48px]"
      >
        <MessageCircle size={18} aria-hidden="true" />
        שליחה בוואטסאפ
      </Button>
      <div className="flex items-center gap-2 mt-2">
        <PendingInviteActions
          onQr={onQr}
          onShare={onShare}
          onCopy={onCopyLink}
          onRevoke={onRevoke}
        />
      </div>
    </div>
  );
}

export function InviteListRow({
  invite,
  seatsFull,
  busy,
  onCopyCode,
  onQr,
  onShare,
  onCopyLink,
  onRevoke,
  onRecreate,
}: {
  invite: CoachInvite;
  seatsFull: boolean;
  busy: boolean;
  onCopyCode: () => void;
  onQr: () => void;
  onShare: () => void;
  onCopyLink: () => void;
  onRevoke: () => void;
  onRecreate: () => void;
}) {
  return (
    <div className="px-4 py-3 mb-2 sm:flex sm:items-center sm:gap-3 bg-[var(--fs-surface)] border border-[var(--color-border)] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)]">
      <div className="min-w-0 sm:flex-1">
        <button
          type="button"
          dir="ltr"
          onClick={onCopyCode}
          aria-label={`העתקת הקוד ${invite.code}`}
          className="focus-ring block min-h-[44px] p-0 bg-transparent border-0 cursor-pointer text-start font-mono text-lg font-bold tracking-[-0.01em] text-[var(--fs-heading)] rounded-[var(--radius-md)] active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150"
        >
          {invite.code}
        </button>
        <div className="font-mono text-xs text-[var(--fs-muted)] [overflow-wrap:anywhere]">
          {invite.email ? <bdi>{invite.email}</bdi> : 'קוד משותף'} ·{' '}
          {INVITE_STATUS_LABEL[invite.status] ?? invite.status} · תוקף{' '}
          <bdi dir="ltr">{formatDate(invite.expiresAt)}</bdi>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-2 sm:mt-0">
        {invite.status === 'pending' ? (
          <PendingInviteActions
            onQr={onQr}
            onShare={onShare}
            onCopy={onCopyLink}
            onRevoke={onRevoke}
          />
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="יצירת הזמנה חדשה מהזמנה זו"
            disabled={seatsFull || busy}
            onClick={onRecreate}
            className="shrink-0"
          >
            <RotateCcw size={16} aria-hidden="true" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function InviteQrSheet({
  invite,
  onClose,
  onCopyLink,
}: {
  invite: CoachInvite | null;
  onClose: () => void;
  onCopyLink: (code: string) => void;
}) {
  return (
    <Sheet
      isOpen={invite !== null}
      onClose={onClose}
      title="סריקת הזמנה"
      footer={
        invite && (
          <Button type="button" variant="primary" fullWidth onClick={() => onCopyLink(invite.code)}>
            העתקת הקישור
          </Button>
        )
      }
    >
      {invite && (
        <div className="flex flex-col items-center gap-4 py-2">
          {/* Fixed black-on-white, NOT theme tokens: QR scanners need maximal contrast. */}
          <figure
            aria-label={`קוד QR להזמנה ${invite.code}`}
            className="m-0 p-4 leading-none bg-white rounded-[var(--radius-xl)] border border-[var(--color-border)]"
          >
            <QRCodeSVG
              value={inviteLink(invite.code)}
              size={208}
              bgColor="#ffffff"
              fgColor="#0d1516"
              level="M"
              aria-hidden="true"
            />
          </figure>
          <div
            dir="ltr"
            className="font-mono text-xl font-bold tracking-[-0.01em] text-[var(--fs-heading)]"
          >
            {invite.code}
          </div>
          <p className="m-0 font-body text-[13px] text-[var(--fs-muted)] text-center leading-[1.6]">
            המתאמן סורק את הקוד עם המצלמה ומגיע ישירות למסך ההצטרפות.
          </p>
        </div>
      )}
    </Sheet>
  );
}
