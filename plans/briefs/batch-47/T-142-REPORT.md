# T-142 — Settings: report (written incrementally)

Status: DONE. Inventory, fixes, layout, unit tests and the guest browser walkthrough are all complete.

## 1. Control inventory (traced in code, 2026-10-28)

Method: handler → service → storage key / RPC, then a grep for a READER of that key outside Settings.
`plans/SETTINGS-AUDIT.md` (2026-08) was re-checked: its two biggest findings are already fixed in the tree
(the dead DateTimeSection was deleted; the two-writer `appSettings` race is gone — `SettingsContext` is the
single writer and adopts external writes, see `contexts/SettingsContext.tsx:178-235`). Its DUP-1/DUP-2 are
still true (see "Duplicates" below).

| Section | Control | Should do | Actually does (traced) | Reader of the stored value | Verdict |
|---|---|---|---|---|---|
| Account | התנתקות | sign out safely | `Settings.tsx handleSignOut` → flush ledger + queue, count held/unsynced, warn, `supabaseAuth.signOut` | n/a (action) | works |
| Account | התחברות או הרשמה (guest) | reach login | `AuthContext.clearGuest()` → auth status `unauthenticated` → Login screen | n/a | works |
| Account | פרימיום (admin only) | open /paywall | `Link /paywall`, gated by `useIsAppAdmin` (same as AdminGuard) | n/a | works (admin only) |
| Account › Coach | שם העסק / אודות / ניהול מתאמנים / חזרה לחשבון מתאמן | coach profile | `updateMyCoachProfile`, `navigate('/coach')`, `CoachContext.disable()` | coach_profiles row | works (coach only; T-146 owns logic) |
| Profile | שם | greeting name | `user_profile.name` (localStorage + `mirrorLocalKey`) | `components/dashboard/DashboardHeader.tsx:26` | works |
| Profile | גיל / גובה / משקל / מין / מטרת משקל / רמת פעילות | TDEE / BMI inputs | `user_profile.*` | `pages/nutrition/components/GoalsEditor.tsx:151-160` (all six), `pages/Progress.tsx:132` (height→BMI), `services/intelligence/profile.ts:119` | works |
| Profile › פרופיל ציבורי | תמונה / שם תצוגה / תיאור / שמירה / פרופיל ציבורי switch | public profile | `profileService.uploadAvatar` / `updateProfile` (Supabase `profiles`) | `/u/:userId` PublicProfilePage | works signed-in; **guest: card only says "available after sign-in" → dead for guests** |
| Workout | זמן מנוחה ברירת מחדל (5 pills) | default rest | `workout_prefs` + `SettingsContext.workoutSettings.defaultRestTime` | `components/workout/core/workoutReducerHelpers.ts:82`, `ActiveWorkoutNew.tsx:317` | works |
| Workout | התחלה אוטומטית של טיימר | auto-start rest | same mirror → `autoStartRest` | `components/workout/core/workoutReducerSetHandlers.ts:196` | works |
| Workout | רטט (Haptic Feedback) | haptics on/off | same mirror → `SettingsContext` effect → `utils/haptics.setHapticsEnabled` | `utils/haptics.ts:59 canVibrate` | works; label is half English |
| Notifications | תזכורת אימון + days + time | workout reminders | `notification_config.workoutReminderEnabled` + `useWorkoutReminderSchedule` | `services/notificationService.ts:186`, `services/localReminders.ts:210`, `services/localRemindersSync.ts:156` | works (native schedules; web says so) |
| Notifications | התראת שיא אישי (PR) | PR notification | `prNotificationEnabled` | `services/prService.ts:325` | works; label has Latin "PR" |
| Notifications | התראות בזמן אמת | web push (coach messages) | `pushService.subscribeToPush` → `push_subscriptions` upsert | server push | **broken for guests** (`subscribeToPush` returns `unauthenticated` → generic "הפעלת ההתראות נכשלה" toast, mapping missing); **dead on Android/iOS shells and any browser without PushManager** (permanently disabled switch with "הדפדפן לא תומך") |
| Strava | connect / sync / disconnect | Garmin→Strava import | `stravaApi` / `stravaSync` | server | works (signed-in only; logic not touched) |
| Display | מצב כהה | dark theme | `appSettings.darkMode` → `html.dark` | `SettingsContext.tsx:243` + all of `styles/` | works |
| Display | הפחתת אנימציות / טקסט גדול / ניגודיות גבוהה | a11y | `appSettings.workoutSettings.*` → `html.reduce-motion/large-text/high-contrast` | `styles/tokens.css` (12 rules), `styles/motion.css` (5), `global.css` (2) | works |
| Display › מתקדם | הצג (הדרכה מחדש) | replay guidance | `GuidanceContext.relaunchGuidance` → `resetGuidance()` + open welcome sheet | GuidanceContext | works |
| Data | סנכרון ענן: סנכרון מלא | two-way sync | `useCloudSync.handleSyncAll` → `syncAllData` + `pullAllData` | n/a | works signed-in; **guest: disabled button + "לא מחובר" card = cloud control that cannot work** |
| Data › מתקדם | העלו לענן / הורידו מענן | one-way sync | `syncAllData` / `pullAllData({full})` | n/a | works signed-in; **guest: two disabled buttons** |
| Data | נסו לשלוח שוב / ייצוא לקובץ / מחיקת השינויים | recover dead letters | `offlineQueue.retryAllDeadLetters / exportDeadLetters / discardDeadLetter` | n/a | works; renders only when something is held |
| Data | דוח שבועי → שתפו / העתיקו | share weekly summary | `exportService.generateWeeklyReport / shareReport / copyToClipboard` | n/a | works (local data, guest too) |
| Data › מתקדם | ייצוא CSV / גיבוי JSON / שחזור | backup | `settingsService.exportWorkoutHistory / exportFullBackup / importFullBackup` | n/a | works (local, guest too) |
| Data › מתקדם | משתמשים חסומים → ביטול חסימה | unblock | `communityService.listBlockedUsers / unblockUser` | `user_blocks` | works signed-in; **guest: `listBlockedUsers` returns [] for no user → permanent "לא חסמתם אף אחד" card = no-op for guests** |
| Legal | תנאי שימוש / מדיניות פרטיות / הצהרת נגישות | open documents | `Link` to `/legal/terms`, `/legal/privacy`, `/accessibility` (routes exist, `AppRouter.tsx:321-322`) | n/a | works |
| Legal | מעקב אנליטיקה ויציבות | analytics consent | `trackingConsent.setTrackingConsent` | `main.tsx:75-79`, `services/analytics/funnel.ts:61` | works |
| Danger | מחיקת נתוני האימון | wipe training data | `settingsService.deleteAllUserData` (cloud purge only if a user, then queue + local wipe) | n/a | works; **guest copy says "מהמכשיר ומהענן" — guest has no cloud copy** |
| Danger | מחיקת החשבון לצמיתות (+ email confirm) | delete account (store requirement) | `accountService.deleteAccount(email)` | server | works signed-in; **guest: a card whose only content is "not available as guest"** |
| Footer | SPARKOS FITNESS · v1.0.0 | show version | hardcoded literal | — | **wrong**: never changes; `__APP_VERSION__` (package.json) already exists in `vite.config.ts:32` |

### Settings that the brief expected but do not exist
- **Units (kg/lb)**: there is NO units control anywhere in Settings. `appSettings.unitSystem` exists in the type and
  defaults to `'metric'`, but nothing writes or reads it, and `src/utils/units.ts` (displayWeight / weightUnit) has
  ZERO importers. Every weight in the app renders hard-coded ק"ג. Making a units toggle real means routing every
  weight render + every weight input through a formatter (workout logging, numpad, history, progress charts, PRs,
  body weight, templates, coach screens, exports) — a cross-app change far outside this brief's Ownership list.
  Not built. See "Needs from others".

### Duplicates (same setting, two places)
- **Dark mode / a11y toggles / rest / auto-start / haptics**: Settings + in-workout overlay. Same store
  (`SettingsContext`), single writer — benign, kept (the in-workout entry is contextual).
- **Analytics consent**: Settings + cookie banner. Same `trackingConsent` service — benign, kept (GDPR parity).
- **Name** (`user_profile.name`, local greeting) vs **שם תצוגה** (Supabase `profiles.display_name`, public): two stores,
  nothing reconciles them. Kept both: different audiences, distinctly labelled ("פרטים אישיים" vs "פרופיל ציבורי"),
  and merging them is a data-model decision. Follow-up.
- **משקל** in Settings (TDEE) vs the body-weight log (Progress BMI): two stores, diverge. Data decision, out of
  scope. Follow-up.


## 2. What changed (before → after, plain words)

**Fixes (dead / broken controls)**
- **"התראות בזמן אמת" (coach push)** — before: shown to everyone. A guest tapping it got a vague "הפעלת ההתראות נכשלה";
  on the Android/iPhone apps (and any browser without Web Push) it was a switch that could never be turned on and
  blamed "the browser". After: the row appears only for a signed-in user on a device that supports it. The missing
  `unauthenticated` error now has its own Hebrew message too (`useSettingsState.ts`).
- **Guest-only dead controls removed for guests** (still there for signed-in users): cloud sync card + "סנכרון מלא",
  one-way "העלו לענן / הורידו מענן", blocked users, the public-profile expander, and the account-deletion card.
  A guest now sees one clear entry in the account card: "התחברו כדי לגבות ולסנכרן את הנתונים בין מכשירים. עד אז הם
  שמורים רק במכשיר הזה." + "התחברות או הרשמה".
- **"מחיקת נתוני האימון" for a guest** — before: said it deletes "from the device and the cloud". After: a guest is
  told "from the device" (that is what the code does); signed-in wording unchanged.
- **Version footer** — before: hardcoded `v1.0.0`. After: reads the real package version Vite already injects.
- **Labels in natural Hebrew**: "רטט (Haptic Feedback)" → "רטט"; "התראת שיא אישי (PR)" → "התראה על שיא אישי".

**Deleted controls**: none outright. The coach-push row is hidden (not deleted) where it cannot work.
**Units (kg/lb)**: not built — no control exists and nothing in the app would honour one (see §1).

**Layout (less visual load)** — order is now: חשבון → הפרופיל שלי → אימון והתראות → תצוגה ונגישות → נתונים ופרטיות.
- Workout + notifications moved ABOVE display/theme (changed more often).
- "נתונים ופרטיות" top level keeps only: held unsynced changes (appears only when there are some — an alert that needs
  a decision must not be hidden) and the weekly report.
- Everything else moved behind ONE collapsed disclosure labelled **"גיבוי, פרטיות ומחיקה"**: cloud-sync details
  (signed-in), one-way sync (signed-in), backup to file, blocked users (signed-in), legal links + analytics consent,
  and the danger zone last. The label names what is inside on purpose — "מתקדם" would hide account deletion, which
  Play / App Store require to be findable.
- Deviation from the brief, deliberate: "unsynced changes" stays top level (see above).

## 3. Files touched
- `src/pages/Settings.tsx` — group order, guest gating, the data disclosure.
- `src/pages/settings/sections/NotificationsSection.tsx` — `signedIn` prop, push row gating, PR label.
- `src/pages/settings/sections/DangerZoneSection.tsx` — guest copy, account card signed-in only.
- `src/pages/settings/sections/AccountSection.tsx` — guest sign-in copy.
- `src/pages/settings/sections/WorkoutPrefsSection.tsx` — haptics label.
- `src/pages/settings/sections/DataAboutSection.tsx` — real version.
- `src/pages/settings/hooks/useSettingsState.ts` — `unauthenticated` push error message.
- `src/pages/settings/sections/CloudSyncSection.tsx`, `CloudSyncDirectional.tsx` — header comments only (placement).
- Tests: `src/pages/__tests__/Settings.layout.test.tsx` (new), `src/pages/settings/sections/__tests__/DangerZoneSection.test.tsx`
  (new), `src/pages/settings/sections/__tests__/AccountAndWorkoutPrefs.test.tsx` (new),
  `src/pages/settings/sections/__tests__/NotificationsSection.test.tsx` (extended).
- `e2e/settings-s20.spec.ts` — the "exactly three disclosures" assertion now says two for its guest fixture.

## 4. Commands run (my files only)
- `npx vitest run src/pages/__tests__/Settings.layout.test.tsx src/pages/__tests__/Settings.pageShell.test.tsx src/pages/__tests__/SettingsSignOutGuard.test.tsx src/pages/settings src/components/ui/__tests__/SettingsRow.test.tsx src/components/ui/__tests__/SettingsToggle.test.tsx`
  → **12 files, 96 tests, all passed** (final run, after the last edit).
- `npx tsc --noEmit` → **0 errors in my files**. Other workers' files had errors at the time of each run
  (`OnboardingFlow.tsx`, then `useWorkoutEffects.ts`, `CardioPage.tsx`). They are mid-edit and not mine.
- `npx biome format --write <my files>`, then `npx biome check <13 files>` → clean.
- Browser (guest mode, real dev server on port 3142, stopped in the same command; port verified free afterwards).
  Driven with the Playwright library from `node_modules` (same engine as playwright-cli), scripts in my scratch dir.
  Raw results are in `visual-qa/b47/T-142/walk.json` and `walk-2.json`.

### Browser walkthrough results (guest, 390x844)
| Control | Result |
|---|---|
| Group order on screen | חשבון → הפרופיל שלי → אימון והתראות → תצוגה ונגישות → נתונים ופרטיות |
| Disclosures | 2, both collapsed by default: "מתקדם" (display) and "גיבוי, פרטיות ומחיקה" |
| Guest: sync card / push row / public-profile / blocked users / account deletion | none rendered; the guest sign-in sentence is shown |
| מצב כהה, הפחתת אנימציות, טקסט גדול, ניגודיות גבוהה | class appears on `<html>` at once; still on after reload; switch reads ON |
| Rest 60s | still pressed after reload; `appSettings.workoutSettings.defaultRestTime = 60` |
| התחלה אוטומטית / רטט | flipped; persisted after reload (`autoStartRest=false`, `hapticsEnabled=false`) |
| Name, age, gender | stored in `user_profile` and shown again after reload |
| תזכורת אימון | ON after reload; day chips appear; tapping Tuesday removed day 2 from `workoutReminderDays` |
| התראה על שיא אישי | OFF after reload, `prNotificationEnabled=false` |
| הצגת ההדרכה מחדש | welcome sheet opened ("מה עושים כאן?") |
| דוח שבועי | report rendered, toast "הדוח נוצר בהצלחה", share + copy buttons shown. (The first run read false because the guidance replay had reset the welcome flag, so the welcome sheet reopened on reload and covered the page. A clean re-run passed.) |
| CSV / JSON backup | downloads `workout-history-2026-10-29.csv`, `sparkos-backup-2026-10-28.json` |
| שחזור מגיבוי | file picker opened (did not restore a file) |
| מעקב אנליטיקה | `tracking_consent.analytics` flipped to true, then back |
| מחיקת נתוני האימון | dialog opens; guest text does not mention the cloud; cancelled (not executed) |
| הצהרת נגישות | navigates to `/accessibility` |
| התחברות או הרשמה | login screen shows ("כניסה עם חשבון", "הרשמה", "המשך עם Google", "המשיכו כאורח") |
| Touch targets < 44px with everything expanded | none; no horizontal overflow (scrollWidth 390) |

Screenshots in `visual-qa/b47/T-142/`. I looked at them myself: `settings-light-390-full.png`, `settings-expanded-dark-390-full.png`,
`settings-light-1280.png`, `settings-dark-1280.png`, `settings-dark-390.png`, `settings-light-390.png`,
`notifications-on-light-390.png`, `weekly-report-light-390.png`, `sign-in-entry-light-390.png`. Light and dark both read.
At 1280 the column stays capped at about 440px and centred.

## 5. What I could NOT verify
- **Signed-in state in the browser.** I created no auth user (forbidden on the live project). The signed-in behaviour
  is covered by unit tests (`Settings.layout.test.tsx` "signed in", `DangerZoneSection.test.tsx`, `NotificationsSection.test.tsx`)
  and by reading the code. Not run: real sync, Strava, the public profile save, blocked users, account deletion, push subscribe.
- **Android / iPhone shells.** The "push row hidden where PushManager is missing" claim comes from code (`isPushSupported`),
  not from a device.
- **Executing destructive actions** (delete data, restore a backup). I opened the dialog and the picker, then cancelled.
- The playwright-cli session `b47-set` was not used (I drove the same engine from a script), so there is nothing to close.

## 6. Needs from others / follow-ups (ranked)
1. **Units (kg/lb) do not exist.** `appSettings.unitSystem` is never written or read, and `src/utils/units.ts` has no importers.
   Every weight renders as ק"ג. A real setting means routing every weight display and input through one formatter
   (workout logging, numpad, history, progress, PRs, body weight, templates, coach, exports). That is a cross-app task;
   I recommend a dedicated brief, or dropping `unitSystem` and `utils/units.ts` if the product stays metric-only (Israel).
2. **Guest page loads fire a failing cloud check.** `useCloudSync` calls `testConnection` for guests too. Every load in
   guest mode logged `401` + "permission denied for function is_coach_of" (code 42501), more than 15 times in one walk.
   That is server/RLS (fitness-data) plus `services/supabaseSync.testConnection`. A cheap fix on my side would be to
   skip the check when nobody is signed in, but `useCloudSync` has no auth input today. Left as is.
3. **Two names, two stores**: `user_profile.name` (greeting) vs `profiles.display_name` (public). Nothing reconciles
   them. This is a product/data decision.
4. **Two weights**: the משקל field in Settings (calorie targets) vs the body-weight log (BMI on Progress). They drift
   apart after weigh-ins. Data decision (fitness-data / lead).
5. `e2e/settings-s20.spec.ts` older passes still mention "three" disclosures and the old order in comments. I updated
   only the one hard assertion (3 → 2 for its guest fixture). I did not re-run that e2e spec, because it needs a build
   and preview on port 4173 that another worker may hold.
