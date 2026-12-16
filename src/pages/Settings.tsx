import { Crown } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { PWAInstallCard } from '../components/pwa/PWAInstallCard';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import PageHeader from '../components/ui/PageHeader';
import { SectionLabel } from '../components/ui/SettingsSectionLabel';
import { useIsAppAdmin } from '../hooks/useIsAppAdmin';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { isSupabaseConfigured } from '../lib/supabase';
import { deleteAllUserData } from '../services/settingsService';
import { logger } from '../utils/logger';
import { AdvancedSection } from './progress/components/SectionCard';
import { AccessibilityLinkCard } from './settings/components/AccessibilityLinkCard';
import { SettingsDesktopSidebar } from './settings/components/SettingsDesktopSidebar';
import { SettingsGroup } from './settings/components/SettingsGroup';
import { useCloudSync } from './settings/hooks/useCloudSync';
import { useSettingsState } from './settings/hooks/useSettingsState';
import { useSignOutGuard } from './settings/hooks/useSignOutGuard';
import { AccountSection } from './settings/sections/AccountSection';
import { CoachSection } from './settings/sections/CoachSection';
import { DataAboutSection } from './settings/sections/DataAboutSection';
import { HealthSection } from './settings/sections/HealthSection';
import { NotificationsSection } from './settings/sections/NotificationsSection';
import { ProfileSection } from './settings/sections/ProfileSection';
import { ThemeSection } from './settings/sections/ThemeSection';
import { UnsyncedChangesSection } from './settings/sections/UnsyncedChangesSection';
import { WeeklyReportSection } from './settings/sections/WeeklyReportSection';
import { WorkoutPrefsSection } from './settings/sections/WorkoutPrefsSection';
import './settings/settings.css';

// Lazy-load sections housed inside collapsed disclosures or conditional integrations
// so guests and everyday Settings visits skip backup/danger/Strava/public-profile code.
const BackupSection = lazy(() =>
  import('./settings/sections/BackupSection').then((m) => ({ default: m.BackupSection }))
);
const BlockedUsersSection = lazy(() =>
  import('./settings/sections/BlockedUsersSection').then((m) => ({
    default: m.BlockedUsersSection,
  }))
);
const CloudSyncDirectional = lazy(() =>
  import('./settings/sections/CloudSyncDirectional').then((m) => ({
    default: m.CloudSyncDirectional,
  }))
);
const CloudSyncSection = lazy(() =>
  import('./settings/sections/CloudSyncSection').then((m) => ({ default: m.CloudSyncSection }))
);
const DangerZoneSection = lazy(() =>
  import('./settings/sections/DangerZoneSection').then((m) => ({ default: m.DangerZoneSection }))
);
const GuidanceSection = lazy(() =>
  import('./settings/sections/GuidanceSection').then((m) => ({ default: m.GuidanceSection }))
);
const LegalLinksSection = lazy(() =>
  import('./settings/sections/LegalLinksSection').then((m) => ({ default: m.LegalLinksSection }))
);
const ProfileEditSection = lazy(() =>
  import('./settings/sections/ProfileEditSection').then((m) => ({ default: m.ProfileEditSection }))
);
const StravaSection = lazy(() =>
  import('./settings/sections/StravaSection').then((m) => ({ default: m.StravaSection }))
);

// ============================================================================
// MAIN SETTINGS PAGE (thin orchestrator)
// ============================================================================
// FIVE top-level groups, ordered by how often people change them (T-142):
//   1 חשבון · 2 הפרופיל שלי · 3 אימון והתראות · 4 תצוגה ונגישות · 5 נתונים ופרטיות
// Guest vs signed-in: cloud-only controls are not rendered for guests.
// Desktop (>= 1024px): clean two-column layout inside `.page-shell.page-shell--wide`
// pairing a sticky category index beside the bounded settings column.

export default function Settings() {
  const { hash, key: locationKey } = useLocation();
  const reducedMotion = useReducedMotion();
  const state = useSettingsState();
  const cloudSync = useCloudSync();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [backupOpenSignal, setBackupOpenSignal] = useState(0);

  const {
    signingOut,
    showSignOutConfirm,
    setShowSignOutConfirm,
    signOutDescription,
    handleSignOut,
    performSignOut,
  } = useSignOutGuard(() => state.setAuthEmail(null));

  const { isAdmin: isAppAdmin, loading: appAdminLoading } = useIsAppAdmin();

  const cloudConnected = cloudSync.cloudConnected && Boolean(state.authEmail);
  const signedIn = Boolean(state.authEmail);
  const syncBusy = cloudSync.isSyncingAll || cloudSync.isSyncingUp || cloudSync.isSyncingDown;

  // Deep-link support (e.g. CommandPalette → /settings#backup): force-open the
  // data disclosure even if previously collapsed, and scroll respecting motion prefs.
  const openBackupOnLoad = hash === '#backup';

  useEffect(() => {
    if (hash !== '#backup') return;
    // Reference locationKey so repeated navigations to #backup re-trigger expansion.
    void locationKey;
    setBackupOpenSignal((n) => n + 1);
  }, [hash, locationKey]);

  useEffect(() => {
    if (hash !== '#backup' || backupOpenSignal === 0) return;
    const rafId = window.requestAnimationFrame(() => {
      const target = document.getElementById('backup');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'center',
        });
      }
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [hash, backupOpenSignal, reducedMotion]);

  const handleDeleteAllData = useCallback(async () => {
    setDeleteError(null);
    try {
      await deleteAllUserData();
      window.location.reload();
    } catch (err) {
      logger.app.error('handleDeleteAllData: deleteAllUserData threw', err);
      setDeleteError('מחיקת הנתונים נכשלה. ייתכן שחלק מהנתונים לא נמחקו — נסו שוב.');
    }
  }, []);

  const handleConfirmSignOut = useCallback(() => {
    setShowSignOutConfirm(false);
    void performSignOut();
  }, [setShowSignOutConfirm, performSignOut]);

  const handleCancelSignOut = useCallback(() => {
    setShowSignOutConfirm(false);
  }, [setShowSignOutConfirm]);

  return (
    <div
      className="min-h-screen min-h-[100dvh] ambient-mesh ambient-mesh-soft"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
      <PageHeader title="הגדרות" eyebrow="התאמות אישיות וסנכרון" size="large" />

      <div className="page-shell page-shell--wide pt-6">
        <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
          <SettingsDesktopSidebar
            cloudConnected={cloudConnected}
            pendingSyncCount={cloudSync.pendingSyncCount}
          />

          {/* Main settings column — bounded by 8/9 cols so labels stay paired with controls */}
          <div className="lg:col-span-8 xl:col-span-9">
            {/* ── 1 · חשבון ─────────────────────────────────────────────────── */}
            <SettingsGroup title="חשבון">
              <AccountSection
                authEmail={state.authEmail}
                onSignOut={handleSignOut}
                signingOut={signingOut}
                showLabel={false}
              />

              {/* Admin-only: /paywall is an AdminGuard-ed scaffold. Never offer a
                  row whose destination bounces the tapper straight back home.
                  Keep inline minHeight='44px' and exact aria-label (pinned by
                  src/__tests__/settingsPaywallRow.test.tsx). */}
              {!appAdminLoading && isAppAdmin && (
                <Link
                  to="/paywall"
                  className="settings-paywall-link focus-ring"
                  aria-label="פרימיום — הצטרפות לרשימת ההמתנה"
                  style={{ minHeight: '44px' }}
                >
                  <span className="flex flex-col">
                    <span
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 15,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      פרימיום
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 13,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      הצטרפו לרשימת ההמתנה
                    </span>
                  </span>
                  <Crown
                    size={18}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                  />
                </Link>
              )}

              <CoachSection />
            </SettingsGroup>

            {/* ── 2 · הפרופיל שלי ───────────────────────────────────────────── */}
            <SettingsGroup title="הפרופיל שלי" saved={state.profileSaved}>
              <ProfileSection
                profile={state.profile}
                updateProfile={state.updateProfile}
                commitProfile={state.commitProfile}
                profileSaved={state.profileSaved}
                showLabel={false}
              />

              {signedIn && (
                <AdvancedSection id="settings-public-profile" label="פרופיל ציבורי">
                  <Suspense fallback={null}>
                    <ProfileEditSection />
                  </Suspense>
                </AdvancedSection>
              )}
            </SettingsGroup>

            {/* ── 3 · אימון והתראות ─────────────────────────────────────────── */}
            <SettingsGroup title="אימון והתראות" saved={state.workoutSaved}>
              <WorkoutPrefsSection
                workoutPrefs={state.workoutPrefs}
                commitWorkout={state.commitWorkout}
                workoutSaved={state.workoutSaved}
                showLabel={false}
              />

              <NotificationsSection
                notificationConfig={state.notificationConfig}
                toggleNotification={state.toggleNotification}
                notificationsSaved={state.notificationsSaved}
                pushEnabled={state.pushEnabled}
                togglePush={state.togglePush}
                signedIn={signedIn}
              />

              {isSupabaseConfigured() && cloudConnected && (
                <Suspense fallback={null}>
                  <StravaSection />
                </Suspense>
              )}
              <HealthSection />
            </SettingsGroup>

            {/* ── 4 · תצוגה ונגישות ─────────────────────────────────────────── */}
            <SettingsGroup title="תצוגה ונגישות">
              <ThemeSection showLabel={false} />
              <PWAInstallCard />
              <AccessibilityLinkCard />

              <AdvancedSection id="settings-display-advanced">
                <Suspense fallback={null}>
                  <GuidanceSection />
                </Suspense>
              </AdvancedSection>
            </SettingsGroup>

            {/* ── 5 · נתונים ופרטיות ────────────────────────────────────────── */}
            <SettingsGroup title="נתונים ופרטיות">
              <UnsyncedChangesSection />

              <WeeklyReportSection
                weeklyReport={state.weeklyReport}
                setWeeklyReport={state.setWeeklyReport}
                copiedReport={state.copiedReport}
                setCopiedReport={state.setCopiedReport}
              />

              <AdvancedSection
                id="settings-data-advanced"
                label="גיבוי, פרטיות ומחיקה"
                defaultOpen={openBackupOnLoad}
                openSignal={backupOpenSignal}
              >
                <Suspense fallback={null}>
                  {isSupabaseConfigured() && signedIn && (
                    <>
                      <CloudSyncSection
                        cloudConnected={cloudConnected}
                        busy={syncBusy}
                        isSyncingAll={cloudSync.isSyncingAll}
                        syncMessage={cloudSync.syncMessage}
                        pendingSyncCount={cloudSync.pendingSyncCount}
                        lastSyncTime={cloudSync.lastSyncTime}
                        onSyncAll={cloudSync.handleSyncAll}
                      />
                      <CloudSyncDirectional
                        cloudConnected={cloudConnected}
                        busy={syncBusy}
                        isSyncingUp={cloudSync.isSyncingUp}
                        isSyncingDown={cloudSync.isSyncingDown}
                        onSyncToCloud={cloudSync.handleSyncToCloud}
                        onPullFromCloud={cloudSync.handlePullFromCloud}
                      />
                    </>
                  )}

                  <div id="backup" className="scroll-mt-24">
                    <SectionLabel>גיבוי לקובץ</SectionLabel>
                    <BackupSection signedIn={signedIn} />
                  </div>

                  {signedIn && <BlockedUsersSection />}

                  <div>
                    <SectionLabel>משפטי ופרטיות</SectionLabel>
                    <LegalLinksSection />
                  </div>

                  <div
                    aria-hidden="true"
                    style={{
                      height: 1,
                      background: 'var(--color-border)',
                      margin: '8px 0',
                    }}
                  />

                  <DangerZoneSection onDeleteAll={handleDeleteAllData} />

                  {deleteError && (
                    <p
                      role="alert"
                      style={{
                        fontFamily: 'var(--font-hebrew)',
                        fontSize: '14px',
                        color: 'var(--color-error-fg)',
                        marginTop: '-12px',
                        marginBottom: '20px',
                        paddingInline: '4px',
                        lineHeight: 1.5,
                      }}
                    >
                      {deleteError}
                    </p>
                  )}
                </Suspense>
              </AdvancedSection>
            </SettingsGroup>

            <DataAboutSection />
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showSignOutConfirm}
        variant="warning"
        title="התנתקות מהחשבון"
        description={signOutDescription}
        confirmLabel="התנתקות"
        cancelLabel="ביטול"
        onConfirm={handleConfirmSignOut}
        onCancel={handleCancelSignOut}
      />
    </div>
  );
}
