import { CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import { type StravaCallError, finishStravaConnect } from '../../services/strava/stravaApi';
import { rememberStravaLinked } from '../../services/strava/stravaSync';
import { logger } from '../../utils/logger';

// ============================================================================
// /strava/callback — where Strava sends the user after "Authorize".
// ============================================================================
// Rendered before every auth gate (see AppRouter): on an iPhone this page opens
// in Safari, where the installed app's login does not exist. The one-time
// `state` from the URL is what ties the link to the account, so no login is
// needed here. The installed app notices the new link when it comes back to
// the foreground.

type Outcome = 'working' | 'done' | 'cancelled' | StravaCallError;

interface ParsedCallback {
  initialOutcome: Outcome;
  code: string | null;
  state: string | null;
  scope: string;
}

const FAILURE_TEXT: Partial<Record<Outcome, string>> = {
  cancelled: 'החיבור בוטל, כי לא אישרתם אותו ב-Strava.',
  scope:
    'כדי לייבא אימונים צריך לאשר ב-Strava גישה לפעילויות. התחילו שוב מההגדרות והשאירו את התיבה מסומנת.',
  expired: 'הקישור כבר לא בתוקף. התחילו שוב מההגדרות באפליקציה.',
  offline: 'אין חיבור לאינטרנט. התחברו ונסו שוב מההגדרות באפליקציה.',
};

const GENERIC_FAILURE = 'החיבור נכשל. נסו שוב מההגדרות באפליקציה.';

function parseCallbackParams(): ParsedCallback {
  if (typeof window === 'undefined') {
    return { initialOutcome: 'invalid', code: null, state: null, scope: '' };
  }
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  const scope = params.get('scope') ?? '';
  if (params.get('error')) {
    return { initialOutcome: 'cancelled', code: null, state: null, scope };
  }
  if (!code || !state) {
    return { initialOutcome: 'invalid', code: null, state: null, scope };
  }
  return { initialOutcome: 'working', code, state, scope };
}

export default function StravaCallbackPage() {
  const [callbackData] = useState<ParsedCallback>(parseCallbackParams);
  const [outcome, setOutcome] = useState<Outcome>(callbackData.initialOutcome);
  const started = useRef(false);

  useEffect(() => {
    // StrictMode mounts twice in development; the code can be spent only once.
    if (started.current) return;
    started.current = true;

    // A reload must not resend a spent code.
    window.history.replaceState(null, '', window.location.pathname);

    if (callbackData.initialOutcome !== 'working' || !callbackData.code || !callbackData.state) {
      return;
    }

    finishStravaConnect(callbackData.code, callbackData.state, callbackData.scope)
      .then((res) => {
        if (res.ok) {
          rememberStravaLinked(true);
          setOutcome('done');
        } else {
          setOutcome(res.error);
        }
      })
      .catch((err: unknown) => {
        logger.sync.error('strava: finishing the connect failed', err);
        setOutcome('failed');
      });
  }, [callbackData]);

  const done = outcome === 'done';
  const Icon = done ? CheckCircle2 : XCircle;

  return (
    <main
      id="main-content"
      dir="rtl"
      lang="he"
      className="min-h-screen min-h-[100dvh] flex items-center justify-center px-5 py-8"
      style={{ background: 'var(--fs-bg)' }}
    >
      <div
        className="w-full flex flex-col items-center gap-4 text-center"
        style={{
          maxWidth: 400,
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-asymmetric)',
          boxShadow: 'var(--shadow-card)',
          padding: '28px 24px',
        }}
      >
        {outcome === 'working' ? (
          <output aria-live="polite" className="flex flex-col items-center gap-3">
            <LoadingSpinner />
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 16,
                fontWeight: 600,
                color: 'var(--fs-ink)',
              }}
            >
              מחברים את Strava…
            </span>
          </output>
        ) : (
          <>
            <div
              aria-hidden="true"
              className="flex items-center justify-center size-14"
              style={{
                borderRadius: 'var(--radius-asymmetric)',
                background: done ? 'var(--fs-accent)' : 'var(--color-error-muted)',
                color: done ? 'var(--color-ink-on-accent)' : 'var(--color-error)',
              }}
            >
              <Icon size={28} />
            </div>
            <h1
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 22,
                color: 'var(--fs-ink)',
                margin: 0,
              }}
            >
              {done ? 'החיבור ל-Strava הצליח' : 'החיבור ל-Strava לא הצליח'}
            </h1>
            <p
              role={done ? undefined : 'alert'}
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 15,
                lineHeight: 1.6,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              {done
                ? 'האימונים שלכם ייכנסו לאפליקציה תוך דקה. אפשר לסגור את הדף הזה ולחזור לאפליקציה.'
                : (FAILURE_TEXT[outcome] ?? GENERIC_FAILURE)}
            </p>
            <Button variant="primary" fullWidth onClick={() => window.location.assign('/settings')}>
              {done ? 'פתיחת האפליקציה' : 'חזרה להגדרות'}
            </Button>
          </>
        )}
      </div>
    </main>
  );
}
