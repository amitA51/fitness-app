import {
  Bell,
  ChevronLeft,
  CloudCheck,
  Crown,
  Database,
  Eye,
  ShieldCheck,
  User,
  UserCircle,
} from 'lucide-react';
import { useEffect, useState } from 'react';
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
import { SettingsGroup } from './settings/components/SettingsGroup';
import { useCloudSync } from './settings/hooks/useCloudSync';
import { useSettingsState } from './settings/hooks/useSettingsState';
import { useSignOutGuard } from './settings/hooks/useSignOutGuard';
import { AccountSection } from './settings/sections/AccountSection';
import { BackupSection } from './settings/sections/BackupSection';
import { BlockedUsersSection } from './settings/sections/BlockedUsersSection';
import { CloudSyncDirectional } from './settings/sections/CloudSyncDirectional';
import { CloudSyncSection } from './settings/sections/CloudSyncSection';
import { CoachSection } from './settings/sections/CoachSection';
import { DangerZoneSection } from './settings/sections/DangerZoneSection';
import { DataAboutSection } from './settings/sections/DataAboutSection';
import { GuidanceSection } from './settings/sections/GuidanceSection';
import { HealthSection } from './settings/sections/HealthSection';
import { LegalLinksSection } from './settings/sections/LegalLinksSection';
import { NotificationsSection } from './settings/sections/NotificationsSection';
import { ProfileEditSection } from './settings/sections/ProfileEditSection';
import { ProfileSection } from './settings/sections/ProfileSection';
import { StravaSection } from './settings/sections/StravaSection';
import { ThemeSection } from './settings/sections/ThemeSection';
import { UnsyncedChangesSection } from './settings/sections/UnsyncedChangesSection';
import { WeeklyReportSection } from './settings/sections/WeeklyReportSection';
import { WorkoutPrefsSection } from './settings/sections/WorkoutPrefsSection';

// ============================================================================
// MAIN SETTINGS PAGE (thin orchestrator)
// ============================================================================
// FIVE top-level groups, ordered by how often people change them (T-142):
//   1 חשבון · 2 הפרופיל שלי · 3 אימון והתראות · 4 תצוגה ונגישות · 5 נתונים ופרטיות
// Guest vs signed-in: cloud-only controls are not rendered for guests.
// Desktop (>= 1024px): clean two-column layout inside `.page-shell.page-shell--wide`
// pairing a sticky category index beside the bounded settings column.

const SETTINGS_NAV_GROUPS = [
  { title: 'חשבון', icon: UserCircle },
  { title: 'הפרופיל שלי', icon: User },
  { title: 'אימון והתראות', icon: Bell },
  { title: 'תצוגה ונגישות', icon: Eye },
  { title: 'נתונים ופרטיות', icon: Database },
] as const;

export default function Settings() {
  const { hash, key: locationKey } = useLocation();
  const reducedMotion = useReducedMotion();
  const state = useSettingsState();
  const cloudSync = useCloudSync();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [backupOpenSignal, setBackupOpenSignal] = useState(0);
  const [activeCategory, setActiveCategory] = useState<string>(SETTINGS_NAV_GROUPS[0].title);

  // Track which top-level SettingsGroup is closest to the top of the viewport on desktop.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const elements: Array<{ title: string; el: HTMLElement }> = [];
    for (const { title } of SETTINGS_NAV_GROUPS) {
      const el = document.getElementById(`settings-group-${encodeURIComponent(title)}`);
      if (el) elements.push({ title, el });
    }
    if (elements.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const first = visible[0];
        if (!first) return;
        const match = elements.find((item) => item.el === first.target);
        if (match) setActiveCategory(match.title);
      },
      { rootMargin: '-12% 0px -68% 0px', threshold: 0 }
    );
    for (const { el } of elements) observer.observe(el);
    return () => observer.disconnect();
  }, []);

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

  const handleDeleteAllData = async () => {
    setDeleteError(null);
    try {
      await deleteAllUserData();
      window.location.reload();
    } catch (err) {
      logger.app.error('handleDeleteAllData: deleteAllUserData threw', err);
      setDeleteError('מחיקת הנתונים נכשלה. ייתכן שחלק מהנתונים לא נמחקו — נסו שוב.');
    }
  };

  return (
    <div
      className="min-h-screen min-h-[100dvh] ambient-mesh ambient-mesh-soft"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
      <PageHeader title="הגדרות" eyebrow="התאמות אישיות וסנכרון" size="large" />

      <div className="page-shell page-shell--wide pt-6">
        <div className="lg:grid lg:grid-cols-12 lg:gap-8 lg:items-start">
          {/* Desktop sticky category outline (hidden on mobile; no extra h2 or aria-expanded) */}
          <aside
            aria-label="ניווט בקטגוריות ההגדרות"
            className="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-24 space-y-4"
          >
            <div
              className="rounded-2xl p-3"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
              }}
            >
              <p
                className="px-3 pt-1 pb-2 text-xs font-bold"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-hebrew)' }}
              >
                קטגוריות
              </p>
              <nav className="flex flex-col gap-0.5">
                {SETTINGS_NAV_GROUPS.map(({ title, icon: Icon }) => {
                  const isActive = activeCategory === title;
                  return (
                    <a
                      key={title}
                      href={`#settings-group-${encodeURIComponent(title)}`}
                      onClick={() => setActiveCategory(title)}
                      aria-current={isActive ? 'location' : undefined}
                      className="relative flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm transition-[background-color,border-color,color,transform] duration-150 hover:bg-[var(--fs-overlay-hover)] active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                      style={{
                        background: isActive
                          ? 'color-mix(in srgb, var(--fs-accent) 12%, transparent)'
                          : 'transparent',
                        border: isActive
                          ? '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)'
                          : '1px solid transparent',
                        color: isActive ? 'var(--fs-heading)' : 'var(--fs-ink-muted)',
                        fontWeight: isActive ? 600 : 500,
                        fontFamily: 'var(--font-hebrew)',
                        minHeight: 44,
                        textDecoration: 'none',
                      }}
                    >
                      {isActive && (
                        <span
                          aria-hidden="true"
                          style={{
                            position: 'absolute',
                            insetInlineStart: 2,
                            top: 9,
                            bottom: 9,
                            width: 3,
                            borderRadius: 999,
                            background: 'var(--fs-accent)',
                          }}
                        />
                      )}
                      <Icon
                        size={16}
                        aria-hidden="true"
                        style={{
                          color: isActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                          flexShrink: 0,
                        }}
                      />
                      <span>{title}</span>
                    </a>
                  );
                })}
              </nav>
            </div>

            <div
              className="rounded-2xl p-4 space-y-2"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
              }}
            >
              <div className="flex items-center gap-2">
                {cloudConnected ? (
                  <CloudCheck
                    size={16}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                  />
                ) : (
                  <ShieldCheck
                    size={16}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
                  />
                )}
                <span
                  className="text-sm font-semibold"
                  style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-hebrew)' }}
                >
                  {cloudConnected ? 'הסנכרון לענן פעיל' : 'מצב מקומי במכשיר'}
                </span>
              </div>
              <p
                className="text-xs leading-relaxed"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-hebrew)' }}
              >
                {cloudConnected ? (
                  cloudSync.pendingSyncCount > 0 ? (
                    <>
                      ממתינים לסנכרון:{' '}
                      <span dir="ltr" className="kinetic-number">
                        {cloudSync.pendingSyncCount}
                      </span>{' '}
                      שינויים.
                    </>
                  ) : (
                    'כל האימונים וההגדרות מגובים בחשבון שלכם.'
                  )
                ) : (
                  'הנתונים נשמרים מקומית. אפשר להתחבר או לייצא גיבוי JSON בכל עת.'
                )}
              </p>
            </div>
          </aside>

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
                  row whose destination bounces the tapper straight back home. */}
              {!appAdminLoading && isAppAdmin && (
                <Link
                  to="/paywall"
                  className="active:scale-[0.98] motion-reduce:active:scale-100 transition-[transform,background-color] duration-150 focus-ring"
                  aria-label="פרימיום — הצטרפות לרשימת ההמתנה"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    marginBottom: 20,
                    padding: '14px 16px',
                    minHeight: 44,
                    background: 'color-mix(in srgb, var(--fs-accent) 6%, var(--fs-surface))',
                    border:
                      '1px solid color-mix(in srgb, var(--fs-accent) 55%, var(--color-border))',
                    borderRadius: 'var(--radius-asymmetric)',
                    boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
                    textDecoration: 'none',
                  }}
                >
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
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
            <SettingsGroup title="הפרופיל שלי">
              <ProfileSection
                profile={state.profile}
                updateProfile={state.updateProfile}
                commitProfile={state.commitProfile}
                profileSaved={state.profileSaved}
              />

              {signedIn && (
                <AdvancedSection id="settings-public-profile" label="פרופיל ציבורי">
                  <ProfileEditSection />
                </AdvancedSection>
              )}
            </SettingsGroup>

            {/* ── 3 · אימון והתראות ─────────────────────────────────────────── */}
            <SettingsGroup title="אימון והתראות">
              <WorkoutPrefsSection
                workoutPrefs={state.workoutPrefs}
                commitWorkout={state.commitWorkout}
                workoutSaved={state.workoutSaved}
              />

              <NotificationsSection
                notificationConfig={state.notificationConfig}
                toggleNotification={state.toggleNotification}
                notificationsSaved={state.notificationsSaved}
                pushEnabled={state.pushEnabled}
                togglePush={state.togglePush}
                signedIn={signedIn}
              />

              {isSupabaseConfigured() && cloudConnected && <StravaSection />}
              <HealthSection />
            </SettingsGroup>

            {/* ── 4 · תצוגה ונגישות ─────────────────────────────────────────── */}
            <SettingsGroup title="תצוגה ונגישות">
              <ThemeSection showLabel={false} />
              <PWAInstallCard />

              {/* Direct /accessibility entry outside collapsed disclosures (IS 5568) */}
              <Link
                to="/accessibility"
                className="active:scale-[0.98] motion-reduce:active:scale-100 hover:bg-[var(--fs-surface-2)] transition-[transform,background-color] duration-150 focus-ring"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  marginBottom: 20,
                  padding: '14px 16px',
                  minHeight: 52,
                  background: 'var(--fs-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-asymmetric)',
                  boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-subtle)',
                  textDecoration: 'none',
                }}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-8 h-8 rounded-[10px] flex items-center justify-center shrink-0"
                    style={{
                      background: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      color: 'var(--fs-accent-text)',
                    }}
                  >
                    <Eye size={16} />
                  </span>
                  <span className="flex flex-col min-w-0">
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontWeight: 600,
                        fontSize: 15,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      הצהרת נגישות
                    </span>
                    <span
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 13,
                        color: 'var(--fs-muted)',
                      }}
                    >
                      התאמות נגישות, מקלדת ותקן ישראלי{' '}
                      <span dir="ltr" className="kinetic-number">
                        5568
                      </span>
                    </span>
                  </span>
                </span>
                <ChevronLeft
                  size={18}
                  aria-hidden="true"
                  className="ltr:rotate-180 shrink-0"
                  style={{ color: 'var(--fs-muted)' }}
                />
              </Link>

              <AdvancedSection id="settings-display-advanced">
                <GuidanceSection />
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
        onConfirm={() => {
          setShowSignOutConfirm(false);
          void performSignOut();
        }}
        onCancel={() => setShowSignOutConfirm(false)}
      />
    </div>
  );
}
