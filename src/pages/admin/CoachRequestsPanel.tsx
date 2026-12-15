// ============================================================================
// ADMIN — pending coach requests (top of /admin).
//
// Trainees ask for a coach account through CoachRequestCard; the owner approves
// or rejects here. Approve runs admin_set_coach() server-side with the business
// name from the request. The database is the gate (is_app_admin() in both
// RPCs); this panel is UX only.
//
// Renders nothing while the migration is not applied (`missing`) and nothing
// when the queue is empty, so the users list stays the screen's focus.
// ============================================================================

import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { showToast } from '../../components/ui/GlobalToast';
import {
  type AdminCoachRequest,
  type CoachRequestAdminError,
  decideCoachRequest,
  listCoachRequests,
} from '../../services/coach/coachRequestService';

const dateFormat = new Intl.DateTimeFormat('he-IL', { day: 'numeric', month: 'numeric' });

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isFinite(d.getTime()) ? dateFormat.format(d) : null;
}

function decideErrorMessage(error: CoachRequestAdminError): string {
  return error === 'not_admin' ? 'אין לכם הרשאה לנהל בקשות' : 'הפעולה נכשלה. נסו שוב.';
}

export interface CoachRequestsPanelProps {
  /** Called after an approval, so the users list can show the new coach. */
  onApproved?: () => void;
}

export default function CoachRequestsPanel({ onApproved }: CoachRequestsPanelProps) {
  const [requests, setRequests] = useState<AdminCoachRequest[]>([]);
  const [error, setError] = useState<CoachRequestAdminError | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const aliveRef = useRef(true);

  const load = useCallback(async () => {
    const res = await listCoachRequests('pending');
    if (aliveRef.current) {
      if (res.ok) {
        setRequests(res.data);
        setError(null);
      } else {
        setRequests([]);
        setError(res.error);
      }
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    void load();
    return () => {
      aliveRef.current = false;
    };
  }, [load]);

  const decide = async (request: AdminCoachRequest, approve: boolean) => {
    setBusyId(request.userId);
    const res = await decideCoachRequest(request.userId, approve);
    if (aliveRef.current) {
      setBusyId(null);
      if (res.ok) {
        showToast(approve ? 'הבקשה אושרה והחשבון הוגדר כמאמן' : 'הבקשה נדחתה', 'success');
        if (approve) onApproved?.();
      } else {
        showToast(decideErrorMessage(res.error), 'error');
      }
      // Reload either way: a request decided elsewhere also drops out of the list.
      await load();
    }
  };

  // Not applied yet, or the access failure the users list below already reports.
  if (!loaded || error === 'missing' || error === 'not_admin' || error === 'unavailable') {
    return null;
  }

  if (error) {
    return (
      <section aria-labelledby="coach-requests-title" className="mb-6">
        <PanelTitle count={null} />
        <div role="alert" className="flex items-center gap-3" style={boxStyle}>
          <p style={{ ...metaStyle, flex: 1, margin: 0 }}>טעינת הבקשות נכשלה.</p>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            נסו שוב
          </Button>
        </div>
      </section>
    );
  }

  if (requests.length === 0) return null;

  return (
    <section aria-labelledby="coach-requests-title" className="mb-6">
      <PanelTitle count={requests.length} />
      <ul className="list-none p-0 m-0">
        {requests.map((r) => {
          const who = r.displayName ?? r.email ?? r.userId;
          const date = formatShortDate(r.createdAt);
          const busy = busyId === r.userId;
          return (
            <li key={r.userId} style={{ ...boxStyle, marginBottom: 10 }}>
              <div style={{ fontFamily: 'var(--font-body)', fontSize: 15, fontWeight: 600 }}>
                <bdi style={{ color: 'var(--fs-ink)' }}>{r.businessName}</bdi>
              </div>
              <div style={metaStyle}>
                <bdi>{who}</bdi>
                {date && (
                  <>
                    {' · '}
                    <span dir="ltr" className="kinetic-number">
                      {date}
                    </span>
                  </>
                )}
              </div>
              {r.email && r.displayName && (
                <bdi dir="ltr" className="block" style={monoStyle}>
                  {r.email}
                </bdi>
              )}
              {r.phone && (
                <a
                  href={`tel:${r.phone.replace(/[^0-9+]/g, '')}`}
                  dir="ltr"
                  className="focus-ring inline-flex items-center"
                  style={{
                    ...monoStyle,
                    minHeight: 44,
                    color: 'var(--fs-link)',
                    textDecoration: 'underline',
                    textUnderlineOffset: 2,
                  }}
                >
                  {r.phone}
                </a>
              )}
              {r.message && (
                <p
                  dir="auto"
                  style={{
                    ...metaStyle,
                    color: 'var(--fs-ink)',
                    margin: '6px 0 0',
                    lineHeight: 1.6,
                  }}
                >
                  {r.message}
                </p>
              )}
              <div className="flex gap-2 mt-3">
                <Button
                  variant="primary"
                  size="sm"
                  loading={busy}
                  loadingLabel="מאשר…"
                  disabled={busyId !== null && !busy}
                  aria-label={`אישור הבקשה של ${r.businessName}`}
                  onClick={() => void decide(r, true)}
                >
                  אישור
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busyId !== null}
                  aria-label={`דחיית הבקשה של ${r.businessName}`}
                  onClick={() => void decide(r, false)}
                >
                  דחייה
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function PanelTitle({ count }: { count: number | null }) {
  return (
    <h2
      id="coach-requests-title"
      style={{
        fontFamily: 'var(--font-display)',
        fontSize: 16,
        fontWeight: 700,
        color: 'var(--fs-heading)',
        margin: '0 0 12px',
      }}
    >
      בקשות לחשבון מאמן
      {count !== null && (
        <>
          {' '}
          <span dir="ltr" className="kinetic-number" style={{ color: 'var(--fs-muted)' }}>
            ({count})
          </span>
        </>
      )}
    </h2>
  );
}

const boxStyle = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-asymmetric)',
  boxShadow: 'var(--shadow-card)',
  padding: '14px 16px',
} as const;

const metaStyle = {
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  color: 'var(--fs-muted)',
} as const;

const monoStyle = {
  fontFamily: 'var(--font-mono)',
  fontSize: 12,
  color: 'var(--fs-muted)',
} as const;
