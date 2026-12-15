// ============================================================================
// PushRationaleCard — the in-app "why" BEFORE iOS shows its permission prompt.
// ----------------------------------------------------------------------------
// Mounted at the moments a notification obviously helps: the trainee opening
// "המאמן שלי", the coach opening messages. Renders nothing unless this is the
// iOS app, the user is signed in, and they have not answered yet (or said
// "לא עכשיו" more than two weeks ago). For a user who already said yes it
// renders nothing and quietly re-registers the device (no prompt).
// ============================================================================

import { BellRing } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  acceptPushRationale,
  declinePushRationale,
  refreshPushRegistration,
  shouldOfferPushRationale,
} from '../../services/push/nativePush';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';

export type PushRationaleAudience = 'trainee' | 'coach';

const TITLE: Record<PushRationaleAudience, string> = {
  trainee: 'רוצים לדעת מיד כשהמאמן כותב לכם?',
  coach: 'רוצים לדעת מיד כשמתאמן כותב לכם?',
};

export function PushRationaleCard({ audience }: { audience: PushRationaleAudience }) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    void refreshPushRegistration();
    void shouldOfferPushRationale().then((offer) => {
      if (alive) setVisible(offer);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!visible) return null;

  const enable = async () => {
    setBusy(true);
    try {
      await acceptPushRationale();
    } finally {
      setBusy(false);
      setVisible(false);
    }
  };

  const notNow = () => {
    declinePushRationale();
    setVisible(false);
  };

  return (
    <section aria-labelledby="push-rationale-title" className="mb-4" dir="rtl" lang="he">
      <Card variant="elevated">
        <div className="flex items-start gap-3">
          <BellRing
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0"
            style={{ color: 'var(--fs-accent-text)' }}
          />
          <div className="min-w-0 flex-1">
            <h2 id="push-rationale-title" className="text-base font-bold text-ink">
              {TITLE[audience]}
            </h2>
            <p className="mt-1 text-sm text-muted">
              נשלח לכם התראה כשמגיעה הודעה חדשה, גם כשהאפליקציה סגורה. ההתראה רק אומרת שיש הודעה,
              בלי התוכן שלה.
            </p>
            <p className="mt-1 text-xs text-muted">
              אחרי האישור כאן, האייפון ישאל אם לאפשר התראות.
            </p>
          </div>
        </div>
        <div className="mt-4 flex gap-2">
          <Button
            variant="primary"
            className="min-h-[44px] flex-1"
            onClick={enable}
            loading={busy}
            disabled={busy}
          >
            הפעלת התראות
          </Button>
          <Button variant="ghost" className="min-h-[44px] flex-1" onClick={notNow} disabled={busy}>
            לא עכשיו
          </Button>
        </div>
      </Card>
    </section>
  );
}

export default PushRationaleCard;
