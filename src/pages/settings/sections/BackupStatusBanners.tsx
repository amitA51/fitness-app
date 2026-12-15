import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  HardDrive,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import type { StorageHealth } from '../../../services/storagePersistence';
import '../settings.css';
import type { RestorePushFailure, StorageUsageDisplay } from './backupSectionUtils';

export function RestorePushFailedBanner({
  failure,
  retrying,
  onRetry,
}: {
  failure: RestorePushFailure;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-2xl p-4 space-y-3"
      style={{
        background: 'var(--color-error-muted)',
        border: '1px solid var(--color-error)',
      }}
    >
      <div className="flex items-start gap-2.5">
        <AlertTriangle
          size={18}
          aria-hidden="true"
          style={{ color: 'var(--color-error-fg)', flexShrink: 0, marginTop: 2 }}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 700,
              color: 'var(--fs-ink)',
            }}
          >
            השחזור במכשיר הושלם (
            <span dir="ltr" className="kinetic-number">
              {failure.records}
            </span>{' '}
            רשומות), אך ההעלאה לענן נכשלה
          </p>
          <p
            style={{
              margin: 0,
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              lineHeight: 1.5,
              color: 'var(--fs-muted)',
            }}
          >
            הנתונים שמורים במכשיר. לחצו על ״העלאה לענן״ כשיש חיבור כדי לגבות אותם גם בחשבון שלכם.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          size="sm"
          isLoading={retrying}
          icon={<CloudUpload size={15} aria-hidden="true" />}
          onClick={onRetry}
        >
          העלאה לענן
        </Button>
        <Button
          variant="ghost"
          size="sm"
          icon={<RefreshCw size={14} aria-hidden="true" />}
          onClick={() => window.location.reload()}
        >
          רענון דף
        </Button>
      </div>
    </div>
  );
}

export function BackupStatusStrips({
  lastBackupLabel,
  storageHealth,
  storageUsageDisplay,
  requestingPersist,
  onRequestPersist,
}: {
  lastBackupLabel: string | null;
  storageHealth: StorageHealth | null;
  storageUsageDisplay: StorageUsageDisplay | null;
  requestingPersist: boolean;
  onRequestPersist: () => void;
}) {
  return (
    <>
      <div
        className="flex items-center justify-between gap-2 px-4 py-2.5 text-xs"
        style={{
          background: 'color-mix(in srgb, var(--fs-surface-2) 45%, transparent)',
          borderBottom: '1px solid var(--fs-surface-2)',
          color: 'var(--fs-muted)',
          fontFamily: 'var(--font-body)',
        }}
      >
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2
            size={14}
            aria-hidden="true"
            style={{ color: lastBackupLabel ? 'var(--fs-accent-text)' : 'var(--fs-muted)' }}
          />
          {lastBackupLabel ? 'גיבוי אחרון במכשיר' : 'עדיין לא נשמר גיבוי מקומי במכשיר'}
        </span>
        {lastBackupLabel && (
          <span
            dir="ltr"
            className="kinetic-number font-semibold"
            style={{ color: 'var(--fs-ink)', fontSize: 12 }}
          >
            {lastBackupLabel}
          </span>
        )}
      </div>

      {storageHealth && (
        <div
          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
          style={{
            background: storageUsageDisplay?.isHigh ? 'var(--color-warning-muted)' : 'transparent',
            borderBottom: '1px solid var(--fs-surface-2)',
            color: 'var(--fs-muted)',
            fontFamily: 'var(--font-body)',
          }}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            {storageHealth.persisted ? (
              <ShieldCheck
                size={14}
                aria-hidden="true"
                style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
              />
            ) : (
              <HardDrive
                size={14}
                aria-hidden="true"
                style={{
                  color: storageUsageDisplay?.isHigh ? 'var(--color-error-fg)' : 'var(--fs-muted)',
                  flexShrink: 0,
                }}
              />
            )}
            <span>
              {storageHealth.persisted ? 'אחסון קבוע פעיל' : 'אחסון מקומי זמני'}
              {storageUsageDisplay && (
                <>
                  {' · '}
                  <span
                    dir="ltr"
                    className="kinetic-number"
                    style={{
                      color: storageUsageDisplay.isHigh ? 'var(--color-error-fg)' : 'var(--fs-ink)',
                      fontWeight: 600,
                    }}
                  >
                    {storageUsageDisplay.used.value} {storageUsageDisplay.used.unit} /{' '}
                    {storageUsageDisplay.quota.value} {storageUsageDisplay.quota.unit}
                  </span>
                  {storageUsageDisplay.pct !== null && (
                    <>
                      {' ('}
                      <span dir="ltr" className="kinetic-number">
                        {storageUsageDisplay.pct}%
                      </span>
                      {')'}
                    </>
                  )}
                </>
              )}
            </span>
          </span>

          {!storageHealth.persisted && (
            <button
              type="button"
              onClick={onRequestPersist}
              disabled={requestingPersist}
              className="settings-inline-link-btn focus-ring"
            >
              הגנה ממחיקה
            </button>
          )}
        </div>
      )}
    </>
  );
}
