import { Activity, Link2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useReducer } from 'react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import {
  type StravaStatus,
  disconnectStrava,
  fetchStravaStatus,
  startStravaConnect,
} from '../../../services/strava/stravaApi';
import {
  STRAVA_PENDING_KEY,
  rememberStravaLinked,
  syncStrava,
} from '../../../services/strava/stravaSync';
import { openExternalLink } from '../../../utils/externalLink';
import { logger } from '../../../utils/logger';
import { isNativePlatform } from '../../../utils/platform';
import { PUBLIC_SITE_ORIGIN } from '../../../utils/publicSite';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';

// ============================================================================
// SETTINGS · STRAVA — Garmin → Strava → the app.
// ============================================================================

/** A connect started here is awaited this long (Strava login + approval). */
const PENDING_MS = 30 * 60 * 1000;

const bodyText = {
  fontFamily: 'var(--font-hebrew)',
  fontSize: '13px',
  color: 'var(--fs-muted)',
  lineHeight: 1.5,
} as const;

type LoadState = 'loading' | 'ready' | 'error' | 'not_configured';
type BusyState = 'connect' | 'sync' | 'disconnect' | null;

interface StravaSectionState {
  load: LoadState;
  status: StravaStatus | null;
  busy: BusyState;
  message: string | null;
  confirmOpen: boolean;
}

type StravaAction =
  | { type: 'set_busy'; busy: BusyState; message?: string | null }
  | { type: 'clear_connect_busy' }
  | { type: 'set_load_error'; load: 'not_configured' | 'error' }
  | { type: 'status_ready'; status: StravaStatus }
  | { type: 'sync_finished'; lastSyncAt: string; connected: boolean; message: string | null }
  | { type: 'sync_failed'; message: string }
  | { type: 'set_confirm'; open: boolean }
  | { type: 'disconnect_done'; ok: boolean };

const INITIAL_STATE: StravaSectionState = {
  load: 'loading',
  status: null,
  busy: null,
  message: null,
  confirmOpen: false,
};

function stravaReducer(state: StravaSectionState, action: StravaAction): StravaSectionState {
  switch (action.type) {
    case 'set_busy':
      return {
        ...state,
        busy: action.busy,
        message: action.message !== undefined ? action.message : state.message,
      };
    case 'clear_connect_busy':
      return state.busy === 'connect' ? { ...state, busy: null } : state;
    case 'set_load_error':
      return {
        ...state,
        busy: state.busy === 'connect' ? null : state.busy,
        load: action.load,
      };
    case 'status_ready':
      return {
        ...state,
        busy: state.busy === 'connect' ? null : state.busy,
        status: action.status,
        load: 'ready',
      };
    case 'sync_finished':
      return {
        ...state,
        busy: null,
        message: action.message,
        status: state.status
          ? { ...state.status, lastSyncAt: action.lastSyncAt, connected: action.connected }
          : state.status,
      };
    case 'sync_failed':
      return { ...state, busy: null, message: action.message };
    case 'set_confirm':
      return { ...state, confirmOpen: action.open };
    case 'disconnect_done':
      if (!action.ok) {
        return { ...state, busy: null, confirmOpen: false, message: 'הניתוק נכשל. נסו שוב.' };
      }
      return {
        ...state,
        busy: null,
        confirmOpen: false,
        message: null,
        status: state.status
          ? { ...state.status, connected: false, athleteName: null }
          : state.status,
      };
  }
}

function importedText(n: number): string {
  if (n === 0) return 'אין אימונים חדשים';
  if (n === 1) return 'נכנס אימון אחד';
  return `נכנסו ${n} אימונים`;
}

function formatWhen(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('he-IL', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const isMobileDevice = (): boolean =>
  typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);

export function StravaSection() {
  const [state, dispatch] = useReducer(stravaReducer, INITIAL_STATE);

  const runImport = useCallback(async () => {
    dispatch({ type: 'set_busy', busy: 'sync', message: 'מייבאים מ-Strava...' });
    let result: Awaited<ReturnType<typeof syncStrava>>;
    try {
      result = await syncStrava();
    } catch (err) {
      logger.sync.warn('strava: import from settings failed', err);
      dispatch({ type: 'sync_failed', message: 'הייבוא נכשל. נסו שוב בעוד כמה דקות.' });
      return;
    }

    const lastSyncAt = new Date().toISOString();
    if (!result.connected) {
      dispatch({ type: 'sync_finished', lastSyncAt, connected: false, message: null });
      return;
    }

    let message: string;
    if (result.error === 'strava_rate_limited') {
      message = 'Strava עמוסה כרגע. הייבוא ימשיך לבד בעוד שעה.';
    } else if (result.error) {
      message = 'הייבוא נכשל. נסו שוב בעוד כמה דקות.';
    } else {
      message = importedText(result.imported);
    }
    dispatch({ type: 'sync_finished', lastSyncAt, connected: true, message });
  }, []);

  const refresh = useCallback(async () => {
    const res = await fetchStravaStatus();
    if (!res.ok) {
      dispatch({
        type: 'set_load_error',
        load: res.error === 'not_configured' ? 'not_configured' : 'error',
      });
      return;
    }
    dispatch({ type: 'status_ready', status: res });
    rememberStravaLinked(res.connected);
    const pending = Number(localStorage.getItem(STRAVA_PENDING_KEY)) > Date.now();
    if (res.connected && pending) {
      localStorage.removeItem(STRAVA_PENDING_KEY);
      void runImport();
    }
  }, [runImport]);

  useEffect(() => {
    void refresh();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const connect = async () => {
    dispatch({ type: 'set_busy', busy: 'connect', message: null });
    const native = isNativePlatform();
    const res = await startStravaConnect(
      `${native ? PUBLIC_SITE_ORIGIN : window.location.origin}/strava/callback`,
      native || isMobileDevice()
    );
    if (!res.ok) {
      dispatch({
        type: 'set_busy',
        busy: null,
        message:
          res.error === 'invalid'
            ? 'אי אפשר לחבר מכאן. פתחו את האפליקציה בדפדפן ונסו שוב.'
            : 'לא הצלחנו לפתוח את Strava. נסו שוב.',
      });
      return;
    }
    localStorage.setItem(STRAVA_PENDING_KEY, String(Date.now() + PENDING_MS));
    if (native) {
      await openExternalLink(res.url);
      return;
    }
    window.location.assign(res.url);
  };

  const disconnect = async () => {
    dispatch({ type: 'set_busy', busy: 'disconnect' });
    const res = await disconnectStrava();
    if (!res.ok) {
      logger.sync.warn('strava: disconnect failed', res.error);
      dispatch({ type: 'disconnect_done', ok: false });
      return;
    }
    rememberStravaLinked(false);
    dispatch({ type: 'disconnect_done', ok: true });
  };

  const connected = state.load === 'ready' && state.status?.connected === true;
  const lastSync = formatWhen(state.status?.lastSyncAt ?? null);

  return (
    <div className="mb-5">
      <SectionLabel>Strava</SectionLabel>
      <SettingsCard>
        <div className="flex items-center gap-3 ps-4 pe-4 py-3.5 min-h-[52px]">
          <IconBox tone={connected ? 'accent' : 'surface'}>
            {connected ? (
              <Link2 size={15} aria-hidden="true" />
            ) : (
              <Activity size={15} aria-hidden="true" />
            )}
          </IconBox>
          {state.load === 'loading' ? (
            <SkeletonBox className="flex-1 h-4" />
          ) : (
            <span className="flex-1 flex flex-col" style={{ fontFamily: 'var(--font-hebrew)' }}>
              <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--fs-ink)' }}>
                {connected ? 'מחובר ל-Strava' : 'ייבוא אימונים מ-Strava'}
              </span>
              {connected && state.status?.athleteName && (
                <span style={{ fontSize: '13px', color: 'var(--fs-muted)' }}>
                  בחשבון של <bdi>{state.status.athleteName}</bdi>
                </span>
              )}
            </span>
          )}
        </div>
        <Divider />

        <div className="px-4 py-3 flex flex-col gap-2.5">
          {state.load === 'not_configured' && (
            <p style={bodyText}>החיבור ל-Strava עוד לא הופעל בשרת.</p>
          )}
          {state.load === 'error' && (
            <>
              <p style={bodyText}>לא הצלחנו לבדוק את החיבור ל-Strava.</p>
              <Button variant="secondary" fullWidth shape="sharp" onClick={() => void refresh()}>
                נסו שוב
              </Button>
            </>
          )}
          {state.load === 'ready' && !connected && (
            <>
              <p style={bodyText}>
                ריצות, הליכות, רכיבות ושחייה מהשעון ייכנסו לכאן לבד, כולל כל ההיסטוריה. בשעון Garmin
                צריך לחבר קודם את Garmin Connect ל-Strava.
              </p>
              <Button
                variant="primary"
                fullWidth
                shape="sharp"
                loading={state.busy === 'connect'}
                loadingLabel="פותחים את Strava..."
                onClick={() => void connect()}
              >
                חיבור ל-Strava
              </Button>
            </>
          )}
          {connected && (
            <>
              <p style={bodyText}>
                אימונים חדשים נכנסים לבד כשפותחים את האפליקציה.
                {lastSync && (
                  <>
                    {' '}
                    בדיקה אחרונה: <bdi dir="ltr">{lastSync}</bdi>
                  </>
                )}
              </p>
              <Button
                variant="secondary"
                fullWidth
                shape="sharp"
                icon={<RefreshCw size={14} aria-hidden="true" />}
                loading={state.busy === 'sync'}
                loadingLabel="מייבאים..."
                disabled={state.busy !== null}
                onClick={() => void runImport()}
              >
                ייבוא עכשיו
              </Button>
              <Button
                variant="ghost"
                fullWidth
                shape="sharp"
                disabled={state.busy !== null}
                onClick={() => dispatch({ type: 'set_confirm', open: true })}
              >
                ניתוק
              </Button>
            </>
          )}
          <div aria-live="polite">
            {state.message && (
              <p style={{ ...bodyText, color: 'var(--fs-ink)' }}>{state.message}</p>
            )}
          </div>
        </div>
      </SettingsCard>

      <ConfirmDialog
        isOpen={state.confirmOpen}
        title="לנתק את Strava?"
        description="אימונים שכבר נכנסו יישארו באפליקציה. אימונים חדשים כבר לא ייכנסו."
        confirmLabel="ניתוק"
        cancelLabel="ביטול"
        variant="danger"
        isPending={state.busy === 'disconnect'}
        pendingLabel="מנתקים..."
        onConfirm={() => void disconnect()}
        onCancel={() => dispatch({ type: 'set_confirm', open: false })}
      />
    </div>
  );
}

export default StravaSection;
