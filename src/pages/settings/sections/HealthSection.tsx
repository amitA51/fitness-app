import { HeartPulse, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import {
  type HealthImportResult,
  type HealthStatus,
  connectHealth,
  disconnectHealth,
  getHealthStatus,
  healthPlatform,
  importHealth,
} from '../../../services/health/healthImport';
import type { HealthPlatform } from '../../../services/health/healthMapping';
import { openExternalLink } from '../../../utils/externalLink';
import { logger } from '../../../utils/logger';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';

// ============================================================================
// SETTINGS · APPLE HEALTH / HEALTH CONNECT — the watch's workouts, read-only.
// ============================================================================
// Only in the Android and iPhone apps: the web has no health store, so there
// this renders nothing at all. One switch connects (the store's own permission
// sheet) and disconnects (stop importing; what came in stays).

const STORE_NAME: Record<HealthPlatform, string> = {
  ios: 'Apple Health',
  android: 'Health Connect',
};

/** Android 8–13 need Google's Health Connect app; 14+ have it built in. */
const HEALTH_CONNECT_PLAY_URL =
  'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';

const bodyText = {
  fontFamily: 'var(--font-hebrew)',
  fontSize: '13px',
  color: 'var(--fs-muted)',
  lineHeight: 1.5,
} as const;

function formatWhen(epochMs: number | null): string | null {
  if (!epochMs) return null;
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('he-IL', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** One line on what an import did. Exported for the tests. */
export function importResultText(
  r: HealthImportResult,
  platform: HealthPlatform,
  firstImport: boolean
): string {
  if (r.error) return 'הייבוא נכשל. נסו שוב בעוד כמה דקות.';
  const parts: string[] = [];
  if (r.imported === 1) parts.push('נכנס אימון אחד.');
  else if (r.imported > 1) parts.push(`נכנסו ${r.imported} אימונים.`);
  if (r.updated === 1) parts.push('אימון קיים קיבל נתונים מהשעון.');
  else if (r.updated > 1) parts.push(`${r.updated} אימונים קיימים קיבלו נתונים מהשעון.`);
  if (r.weighIn) parts.push('נוספה שקילה.');
  if (parts.length > 0) return parts.join(' ');
  // HealthKit never says whether reading was allowed; an empty first import is
  // the one hint the user gets that the permission sheet was declined.
  if (firstImport && platform === 'ios') {
    return 'לא נמצאו אימונים בחודש האחרון. אם חסמתם את הגישה, פתחו בהגדרות האייפון: בריאות, גישה לנתונים ומכשירים.';
  }
  return 'אין אימונים חדשים.';
}

export function HealthSection() {
  const platform = healthPlatform();
  if (!platform) return null;
  return <HealthCard platform={platform} />;
}

function HealthCard({ platform }: { platform: HealthPlatform }) {
  const name = STORE_NAME[platform];
  const [status, setStatus] = useState<HealthStatus | null>(null);
  const [busy, setBusy] = useState<'connect' | 'import' | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setStatus(await getHealthStatus());
    } catch (err) {
      logger.sync.warn('health: status check failed', err);
    }
  }, []);

  useEffect(() => {
    void refresh();
    // Back from the Play Store or the store's settings: availability and
    // permissions may have changed.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const runImport = async () => {
    const firstImport = status?.lastImportAt == null;
    setBusy('import');
    setMessage(null);
    try {
      const result = await importHealth();
      setMessage(importResultText(result, platform, firstImport));
    } catch (err) {
      logger.sync.warn('health: import from settings failed', err);
      setMessage('הייבוא נכשל. נסו שוב בעוד כמה דקות.');
    } finally {
      setBusy(null);
      await refresh();
    }
  };

  const toggle = async () => {
    if (status?.connected) {
      disconnectHealth();
      setStatus((s) => (s ? { ...s, connected: false } : s));
      setMessage(null);
      return;
    }
    setBusy('connect');
    setMessage(null);
    const res = await connectHealth();
    setBusy(null);
    if (!res.ok) {
      if (res.error === 'denied') {
        setMessage(`אשרו את הגישה לאימונים בחלון של ${name} ונסו שוב.`);
      } else if (res.error === 'unavailable') {
        await refresh();
      } else {
        setMessage('החיבור נכשל. נסו שוב.');
      }
      return;
    }
    setStatus((s) => (s ? { ...s, connected: true } : s));
    // Just connected: bring in the last month now.
    await runImport();
  };

  const connected = status?.connected === true;
  const lastImport = formatWhen(status?.lastImportAt ?? null);

  return (
    <div className="mb-5">
      <SectionLabel>{name}</SectionLabel>
      <SettingsCard>
        <div className="flex items-center gap-3 ps-4 pe-4 py-3.5 min-h-[52px]">
          <IconBox tone={connected ? 'accent' : 'surface'}>
            <HeartPulse size={15} aria-hidden="true" />
          </IconBox>
          <span className="flex-1 flex flex-col" style={{ fontFamily: 'var(--font-hebrew)' }}>
            <span style={{ fontSize: '15px', fontWeight: 500, color: 'var(--fs-ink)' }}>
              אימונים מהשעון
            </span>
            <span style={{ fontSize: '13px', color: 'var(--fs-muted)' }}>
              אירובי עם דופק, מרחק וקלוריות, וגם משקל
            </span>
          </span>
          {status === null ? (
            <SkeletonBox className="w-[52px] h-8" />
          ) : (
            status.available && (
              <SettingsToggle
                checked={connected}
                onChange={() => void toggle()}
                label={`ייבוא מ-${name}`}
                disabled={busy !== null}
              />
            )
          )}
        </div>

        {status && !status.available && (
          <>
            <Divider />
            <div
              style={{
                padding: '12px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              {platform === 'android' ? (
                <>
                  <p style={bodyText}>
                    כדי לייבא אימונים מהשעון צריך את האפליקציה Health Connect של Google.
                  </p>
                  <Button
                    variant="secondary"
                    fullWidth
                    shape="sharp"
                    onClick={() => void openExternalLink(HEALTH_CONNECT_PLAY_URL)}
                  >
                    התקנת Health Connect
                  </Button>
                </>
              ) : (
                <p style={bodyText}>Apple Health לא זמין במכשיר הזה.</p>
              )}
            </div>
          </>
        )}

        {connected && (
          <>
            <Divider />
            <div
              style={{
                padding: '12px 16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <p style={bodyText}>
                {lastImport ? (
                  <>
                    ייבוא אחרון: <bdi dir="ltr">{lastImport}</bdi>
                  </>
                ) : (
                  'עוד לא היה ייבוא.'
                )}
              </p>
              <Button
                variant="secondary"
                fullWidth
                shape="sharp"
                icon={<RefreshCw size={14} aria-hidden="true" />}
                loading={busy === 'import'}
                loadingLabel="מייבאים..."
                disabled={busy !== null}
                onClick={() => void runImport()}
              >
                ייבוא עכשיו
              </Button>
            </div>
          </>
        )}

        <div aria-live="polite" style={message ? { padding: '0 16px 12px' } : undefined}>
          {message && <p style={{ ...bodyText, color: 'var(--fs-ink)' }}>{message}</p>}
        </div>
      </SettingsCard>
    </div>
  );
}

export default HealthSection;
