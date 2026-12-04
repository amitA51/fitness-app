import { Crown } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PWAInstallCard } from '../components/pwa/PWAInstallCard';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import PageHeader from '../components/ui/PageHeader';
import { SectionLabel } from '../components/ui/SettingsSectionLabel';
import { useIsAppAdmin } from '../hooks/useIsAppAdmin';
import { isSupabaseConfigured } from '../lib/supabase';
import { SIGN_OUT_STEP_TIMEOUT_MS, settlesWithin } from '../services/authErrors';
import { deleteAllUserData } from '../services/settingsService';
import { signOut } from '../services/supabaseAuth';
import { logger } from '../utils/logger';
import { AdvancedSection } from './progress/components/SectionCard';
import { SettingsGroup } from './settings/components/SettingsGroup';
import { useCloudSync } from './settings/hooks/useCloudSync';
import { useSettingsState } from './settings/hooks/useSettingsState';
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
//
//   1 חשבון            — who you are signed in as (a guest gets the one
//                         "התחברו כדי לגבות ולסנכרן" entry here), and (coaches
//                         only) the coach business profile.
//   2 הפרופיל שלי       — the seven metrics that feed TDEE/BMI.
//                         Signed-in only: the public-facing profile editor.
//   3 אימון והתראות     — rest/timer/haptics defaults + notifications.
//   4 תצוגה ונגישות     — the four display/accessibility toggles.
//                         מתקדם: replay the first-use guidance.
//   5 נתונים ופרטיות    — top level only what needs a person: held changes
//                         (renders only when there are some) and the weekly
//                         report. Everything else — cloud sync details, backup,
//                         blocked users, legal, and the danger zone — sits behind
//                         ONE collapsed disclosure whose label names what is in
//                         it, so account deletion (a Play / App Store
//                         requirement) stays findable without shouting.
//
// Guest vs signed-in: a control that needs an account is not RENDERED for a
// guest. Cloud sync, one-way sync, blocked users, the public profile, account
// deletion and coach push all used to show a guest a disabled button or a
// "available after sign-in" card; the account card's sign-in entry is the one
// honest place to say it.
//
// Progressive disclosure uses ONE idiom app-wide: `AdvancedSection` (44px
// trigger, children unmounted while collapsed) — the same expander Progress
// uses. A second expander pattern would be the density problem in disguise.
//
// Deleted outright with this rebuild: the whole date/time block (timezone, time
// format, date format, first-day-of-week). The app is Israel-only, and all four
// wrote to a preference NO renderer read — 40 files hardcode he-IL /
// Asia/Jerusalem, including the useCloudSync timestamp shown inside group 5.
// A control that silently claims to restyle every date in the app while
// changing nothing is worse than a dead toggle, so it is gone rather than
// demoted behind מתקדם.
//
// Also deleted: the sticky jump nav. A jump menu is the screen admitting it is
// too long to scroll, which was the complaint and not the fix.
//
// Nutrition goals live in the Nutrition screen (shared "nutrition_goals" key)
// and are not duplicated here.
// ============================================================================

export default function Settings() {
  const state = useSettingsState();
  const cloudSync = useCloudSync();
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [showSignOutConfirm, setShowSignOutConfirm] = useState(false);
  // From the tap until the page reloads: the button shows it is working and
  // a second tap cannot start a second sign-out.
  const [signingOut, setSigningOut] = useState(false);
  // What exactly is at risk, so the dialog can NAME it. A workout that only
  // exists on this device is a different loss from a queued change, and the user
  // cannot weigh "להתנתק בכל זאת?" without being told which one they have.
  // `records` is the same risk for nutrition / water / body-stat rows, which the
  // ledger did not cover until T-115.
  const [signOutRisk, setSignOutRisk] = useState<{
    changes: number;
    sessions: number;
    records: number;
  }>({
    changes: 0,
    sessions: 0,
    records: 0,
  });

  // /paywall sits behind AdminGuard (no monetization model has been chosen, so
  // the screen exists only for the owner to look at). Offering the row to
  // everyone made a normal user tap it and land silently on the home screen —
  // a dead end with no feedback at all. Same hook as the route guard, so the
  // row and the destination can never disagree.
  //
  // `loading` is honoured the same way the guard honours it: render NOTHING
  // until the app_admins lookup settles. Rendering the row optimistically would
  // pop it in and yank it back out on every cold load for the 99% who are not
  // admins.
  const { isAdmin: isAppAdmin, loading: appAdminLoading } = useIsAppAdmin();

  // The cloud-sync section reports "connected" only when BOTH the backend is
  // reachable AND the user is actually signed in — a reachable Supabase with no
  // session is NOT a usable cloud connection, so showing "מחובר לענן" there is
  // misleading. authEmail is the real auth signal already loaded in state.
  const cloudConnected = cloudSync.cloudConnected && Boolean(state.authEmail);

  // Signed in to a real account. Every cloud-only control below is gated on
  // this rather than shown disabled: a guest has no account to sync, back up to
  // the cloud, block people from, publish a profile for, or delete.
  const signedIn = Boolean(state.authEmail);

  // Status card and the one-way pair now live in two components (the latter
  // behind מתקדם), so the "is anything syncing" guard has to be computed here
  // and shared — otherwise opening מתקדם mid-sync could start a second,
  // conflicting sync.
  const syncBusy = cloudSync.isSyncingAll || cloudSync.isSyncingUp || cloudSync.isSyncingDown;

  // ── Handlers that bridge state + services ──────────────────────────────────

  const performSignOut = async () => {
    setSigningOut(true);
    try {
      await signOut();
    } catch (err) {
      logger.app.warn('handleSignOut: signOut threw', err);
    }
    state.setAuthEmail(null);
    window.location.reload();
  };

  /**
   * Wait for one flush step, but not for long. With the server overloaded each
   * step used to hold the tap for minutes with no feedback at all. A step that
   * runs out of time is not a loss: whatever it did not push is still counted
   * below, and the warning names it.
   */
  const flushStep = async (label: string, step: () => Promise<unknown>): Promise<void> => {
    const task = step().catch((err: unknown) => {
      logger.app.warn(`handleSignOut: ${label} failed`, err);
    });
    if (!(await settlesWithin(task, SIGN_OUT_STEP_TIMEOUT_MS))) {
      logger.app.warn(`handleSignOut: ${label} did not finish in time`);
    }
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    // Data-loss guard: signOut wipes local stores AND clears both the active
    // queue and the dead-letter store, so anything unsynced is gone afterwards.
    // Flush what we can, then warn if ANYTHING would be destroyed.
    try {
      const { getDeadLetterCount, getQueueDepth, processQueue } = await import(
        '../services/offlineQueue'
      );
      const { flushUnsyncedSessions, getUnsyncedRecordCounts } = await import(
        '../services/sessionDb'
      );

      // A record that never entered the queue is invisible to processQueue, so
      // flush the unsynced ledger FIRST — otherwise "flush what we can"
      // silently skips the exact writes this guard exists to protect.
      if (navigator.onLine) {
        await flushStep('unsynced-ledger flush', flushUnsyncedSessions);
      }

      let depth = await getQueueDepth();
      if (depth > 0 && navigator.onLine) {
        await flushStep('offline-queue flush', processQueue);
        depth = await getQueueDepth();
      }
      // Held ("dead letter") changes must be counted too. Checking only the
      // ACTIVE queue missed the most likely case: a change that failed with a
      // permanent error is MOVED to the held store, which drops the active depth
      // to zero — so the warning never appeared and sign-out then deleted the
      // very payload the recovery UI was keeping for the user.
      const held = await getDeadLetterCount();
      // …and the same blind spot one level deeper: a record written while
      // getCurrentUser() returned null (a 401 during token refresh) used to
      // reach neither store, so queue depth AND held count were both zero while
      // the record existed only on this device. Counting the local ledger is
      // what stops this dialog from reassuring the user right before the wipe.
      //
      // T-115: the ledger covers nutrition, water and body-stat rows as well as
      // workouts now. They were counted by NOTHING while `Object.values(STORES)`
      // in the sign-out wipe deleted every one of them.
      const unsynced = await getUnsyncedRecordCounts();
      if (depth + held + unsynced.total > 0) {
        setSignOutRisk({
          changes: depth + held,
          sessions: unsynced.sessions,
          records: unsynced.others,
        });
        setShowSignOutConfirm(true);
        setSigningOut(false);
        return;
      }
    } catch (err) {
      logger.app.warn('handleSignOut: offline-queue check failed', err);
    }
    await performSignOut();
  };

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

  // ── Render ─────────────────────────────────────────────────────────────────

  // The warning has to NAME what is at risk. "יש שינויים שטרם סונכרנו" reads as
  // plumbing; "אימון שטרם הגיע לענן" is the thing the user would actually mourn.
  // No leading digit in any sentence — a number at the start of an RTL line is
  // where mixed-direction text goes wrong.
  const signOutDescription = (() => {
    const { changes, sessions, records } = signOutRisk;
    if (sessions === 0 && records === 0) {
      return 'יש שינויים שטרם סונכרנו לענן — להתנתק בכל זאת? שינויים שלא סונכרנו יימחקו.';
    }
    const parts: string[] = [];
    if (sessions > 0) {
      parts.push(
        sessions === 1
          ? 'במכשיר שמור אימון אחד שטרם הגיע לענן.'
          : `במכשיר שמורים ${sessions} אימונים שטרם הגיעו לענן.`
      );
    }
    // Nutrition, water and body-stat rows. Generic on purpose: the ledger counts
    // them together, and inventing a per-store sentence would claim a precision
    // the count does not have. Two openings, because "שמורה גם" only reads right
    // after the workouts sentence.
    if (records > 0) {
      if (sessions > 0) {
        parts.push(
          records === 1
            ? 'שמורה גם רשומה אחת נוספת שטרם הגיעה לענן.'
            : `שמורות גם ${records} רשומות נוספות שטרם הגיעו לענן.`
        );
      } else {
        parts.push(
          records === 1
            ? 'במכשיר שמורה רשומה אחת שטרם הגיעה לענן.'
            : `במכשיר שמורות ${records} רשומות שטרם הגיעו לענן.`
        );
      }
    }
    if (changes > 0) {
      parts.push('יש גם שינויים נוספים שטרם סונכרנו.');
    }
    parts.push('אם תתנתקו כעת הנתונים האלה יימחקו — בטלו וסנכרנו קודם.');
    return parts.join(' ');
  })();

  // Two layers, deliberately — the page WASH and the content COLUMN are
  // different concerns:
  //
  //   outer  full-bleed. Owns `--fs-bg` + the ambient mesh, so the wash still
  //          covers the whole viewport on a wide screen. Capping this element
  //          would shrink the mesh to a 480px strip down the middle.
  //   inner  `.page-shell` — the house container (components.css). It supplies
  //          max-width: var(--max-width) (480px), margin-inline: auto,
  //          padding-inline: var(--content-padding) (20px) and the bottom
  //          clearance for the fixed nav.
  //
  // Before this, the page had NO cap at all: at 1280px the content ran the full
  // ~1238px, which pushed a row's label and its control ~1100px apart so the two
  // stopped reading as one row. Same defect the warmup screen had, same fix —
  // adopt `.page-shell` rather than hand-roll a `max-w-*`.
  //
  // The old hand-rolled `pb-[max(7rem,calc(4rem+env(safe-area-inset-bottom)))]`
  // is gone because `.page-shell` already owns the bottom padding. The two are
  // NOT identical: the old rule clamped to a magic 112px floor, while
  // `.page-shell` composes it from the real nav height
  // (calc(var(--nav-height) + 28px + env(safe-area-inset-bottom))). page-shell's
  // is the correct one — it guarantees the same 28px gap above the 64px nav on
  // every device, where the max() floor collapsed to a 14px gap once the inset
  // passed 34px. `px-5` is likewise dropped: `--content-padding` is the same
  // 20px, so the inline layout at 390px is unchanged.
  return (
    <div
      className="ambient-mesh ambient-mesh-soft"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
      <PageHeader title="הגדרות" eyebrow="התאמות אישיות וסנכרון" size="large" />

      <div className="page-shell page-shell--reading pt-6">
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
              className="active:scale-[0.98]"
              aria-label="פרימיום — הצטרפות לרשימת ההמתנה"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                marginBottom: 20,
                padding: '14px 16px',
                minHeight: 44,
                background: 'var(--fs-surface)',
                border: '1px solid var(--fs-accent)',
                borderRadius: 'var(--radius-asymmetric)',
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
                  style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--fs-muted)' }}
                >
                  הצטרפו לרשימת ההמתנה
                </span>
              </span>
              <Crown
                size={18}
                aria-hidden="true"
                style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
              />
            </Link>
          )}

          {/* Coach business profile for a coach; for a signed-in trainee, the
              coach-account request card (which hides itself for guests, offline
              and while the coach_requests migration is not applied). Grouped
              under חשבון because becoming a coach is an account-level change —
              it flips the whole app shell, it is not a workout preference. */}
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

          {/* The public-facing identity (avatar, display name, bio,
              visibility) is a different audience from the metrics above: those
              feed calorie and BMI maths, these are what other users see. It is
              also the only surface in the app that can SET them — /u/:userId is
              read-only. It lives on the server, so a guest has nothing to edit:
              the expander used to open onto a card saying exactly that. */}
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

          {/* Garmin → Strava → here. Needs a signed-in account: the link lives
              on the server, and a guest has no cloud to import into. */}
          {isSupabaseConfigured() && cloudConnected && <StravaSection />}
          <HealthSection />
        </SettingsGroup>

        {/* ── 4 · תצוגה ונגישות ─────────────────────────────────────────── */}
        <SettingsGroup title="תצוגה ונגישות">
          <ThemeSection showLabel={false} />
          <PWAInstallCard />

          {/* Replaying the first-use walkthrough is a once-or-never action. */}
          <AdvancedSection id="settings-display-advanced">
            <GuidanceSection />
          </AdvancedSection>
        </SettingsGroup>

        {/* ── 5 · נתונים ופרטיות ────────────────────────────────────────── */}
        <SettingsGroup title="נתונים ופרטיות">
          {/* Renders only when the offline queue is holding changes it could not
              push, which is what the "retry from Settings" toast points at. An
              alert that needs a decision is never put behind a disclosure. */}
          <UnsyncedChangesSection />

          {/* The one row here an ordinary user taps. */}
          <WeeklyReportSection
            weeklyReport={state.weeklyReport}
            setWeeklyReport={state.setWeeklyReport}
            copiedReport={state.copiedReport}
            setCopiedReport={state.setCopiedReport}
          />

          {/* Everything else is once-in-a-while. The label NAMES what is inside
              — "מתקדם" would hide account deletion, which the stores require to
              be findable, and the accessibility statement (IS 5568). */}
          <AdvancedSection id="settings-data-advanced" label="גיבוי, פרטיות ומחיקה">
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

            <div>
              <SectionLabel>גיבוי לקובץ</SectionLabel>
              <BackupSection />
            </div>

            {/* Blocking is a community action between accounts; a guest's list
                is empty by construction. */}
            {signedIn && <BlockedUsersSection />}

            <div>
              <SectionLabel>משפטי ופרטיות</SectionLabel>
              <LegalLinksSection />
            </div>

            {/* Quarantine separator — detaches the destructive zone from the
                cards above so it doesn't read as just another card. Kept ABOVE
                DangerZoneSection so the deleteError negative-margin hug below
                stays intact. */}
            <div
              aria-hidden="true"
              style={{
                height: 1,
                background: 'var(--fs-surface-2)',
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
                  color: 'var(--color-error)',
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
