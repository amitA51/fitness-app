# T-146 — Coach platform end to end — REPORT (written incrementally)

Status: ALL units done (audit, coach-request funnel, fixes, tests). Verified as described in section 4.

Verification note for the whole audit: **from code only.** I had no Supabase MCP tool in this
session, so no live `select` was run; every policy/function below was read in the migration FILE
that creates it. Nothing was written to the live project.

## 1. Journey audit

Legend: WORKS / BROKEN / MISSING / DEAD-END UI.

| Step | Verdict | Trace (code -> service -> table/RPC -> policy) |
|---|---|---|
| a. Coach gets an account | WORKS (manual) | `/admin` `src/pages/admin/AdminUsers.tsx:89` -> `src/services/admin/adminService.ts:118` -> RPC `admin_set_coach` (`20260828000000_admin_coach_assignment.sql:75`, gate `is_app_admin()` line 82). Self-promotion closed (`become_coach` revoked, line 112). **No way for a coach to ASK** — Amit must find them by search. Fixed in unit 2 (coach request funnel). |
| b. Coach invites (link / code / QR) | BROKEN in the native apps | `src/pages/coach/CoachInvites.tsx:90-120,324` (copy link, copy code, share sheet, `QRCodeSVG`) -> `src/services/coach/inviteService.ts:31` insert `coach_invites` (seat trigger `20260614000100_invite_seat_enforcement.sql`). **Bug:** `inviteLink()` (`inviteService.ts:137`) builds the link from `window.location.origin`, which inside the Capacitor shells is `https://localhost` (Android) / `capacitor://localhost` (iOS). A coach sharing from the Android/iPhone app sends a dead link (same trap `src/utils/publicSite.ts` documents for Strava). Fixed in unit 3. |
| c. Trainee with no app / no account opens the link | WORKS on web (code) | `/join` is routed before auth (`src/AppRouter.tsx:318`) -> `src/pages/JoinPage.tsx:41` stores the code (`src/services/authContinuation.ts:20`) -> Login `?next=` -> email-confirm / OAuth return to `/join?code=` (`authContinuation.ts:87`) -> router lets `/join` win over onboarding (`AppRouter.tsx:330`) -> auto-accept (`JoinPage.tsx:170`) -> edge fn `coach-invite-accept` (service role, rate limited, seat check) -> `coach_clients` upsert active. Gaps: (1) the link always opens the WEB app, never the installed app — no App Links / Universal Links (`android/app/src/main/AndroidManifest.xml` has only the `com.sparkos.fitness://auth` scheme, no `/.well-known/assetlinks.json`, no `apple-app-site-association`) — outside my ownership; (2) the landing screen never says WHO invited them (needs a rate-limited server lookup) — follow-up. |
| d. Trainee with an account joins | WORKS | Same edge fn; manual code entry in `src/pages/MyCoach.tsx:194`. **Minor bug:** `acceptInvite` (`inviteService.ts:118-126`) maps every non-2xx to `'server'`, so the edge fn's 429 (rate limited) and 401 (signed out) show "תקלה בשרת" instead of their own messages. Fixed in unit 3. Copy in `MyCoach.tsx` is masculine singular ("התחבר", "הזן קוד") — fixed in unit 3. |
| e. Coach assigns a program | WORKS | `src/pages/coach/client/AssignBox.tsx` -> `assignmentService.ts:36` insert `assignments` + best-effort Web Push (`assignmentService.ts:52`); schedule via `scheduleService.ts:131` (`workout_schedule`, policy `20260608000100_workout_schedule.sql:39` `is_coach_of`). |
| f. Trainee sees and starts it | WORKS | `MyCoach.tsx:132` `listMyAssignments` -> `AssignmentCard` Play -> `prepareTemplateForStart` -> `/workout/:id` (`MyCoach.tsx:176-191`). Realtime refresh `realtime.ts:278`. |
| g. Trainee logs workouts / runs / weight / nutrition | WORKS | Local-first IndexedDB -> sync push to `workout_sessions` (runs are sessions with cardio, zero volume), `body_weight`, `nutrition_logs`, `body_measurements`, `personal_records`, `recovery_logs`, `water_logs` (`src/services/supabaseSyncPull.ts:191-282`). Only reaches the coach once synced (offline logs are invisible until the phone is online). |
| h. Coach sees each of those | PARTLY | Coach SELECT on all 9 trainee tables via `coach_select_<table>` = `is_coach_of(user_id)` (`20260529000000_coach_platform.sql:425-452`). Read in UI: sessions incl. cardio (`coachApi.ts:43`, TrainingTab), weight (`coachApi.ts:148`), PRs (`:176`), nutrition (`:209`), measurements (`:240`), check-ins + photos. **Invisible to the coach:** `recovery_logs` (sleep/soreness) and `water_logs` — the policy allows it, no screen reads them. Follow-up. |
| i. At-a-glance: on track / missed this week / quiet N days | BROKEN | Roster `src/pages/coach/CoachClients.tsx` + `rosterPrimitives.tsx:487` shows last-activity date, sessions this week, status chip, unread/check-in/today chips. (1) **The "בסיכון" (at risk) tier can never appear:** `computeClientAnalytics` (`coachAnalytics.ts:236-237`) sets `at_risk` only when `sessionsLast7 === 0` and `daysSinceActivity < 7`, which is impossible with the default 7-day threshold every caller uses — a client is either "פעיל" or jumps straight to "לא פעיל". (2) **Nothing shows missed planned workouts this week** — only TODAY's plan (`scheduleService.ts:353`). (3) The "פעילות אחרונה" sort (`CoachClients.tsx:96`) sorts by the JOIN date (`consentAt`), not by activity. All three fixed in unit 3. "Has not logged in N days" = we do not record app opens; last WORKOUT is the proxy (rows show "ללא אימון N ימים"). |
| j. Messaging both ways + notification | WORKS in browser / MISSING on native | `messageService.ts:79` insert `messages` (policy `20260531130000_security_rls_hardening.sql:30-47`, active link only), realtime `realtime.ts:104`, push `messageService.ts:90` -> `pushService.ts:100` edge fn `coach-push-send`. Push is **Web Push only** (`pushService.ts:28` service-worker subscription). There is no `@capacitor/push-notifications` in `package.json`, so the Android/iPhone apps get **no** message or assignment notification while closed. Outside my ownership — top follow-up for "works on Android and iPhone". |
| k. Coach report | WORKS | `/coach/clients/:id/report` `src/pages/coach/ClientReport.tsx` + `client/reportMetrics.ts` (tests exist). |
| l. Trainee leaves / coach ends | DEAD-END UI + consent hole | Trainee: `MyCoach.tsx:209` `disconnectCoach` -> `status='ended'` -> coach loses access at once (`is_coach_of` needs `active`). Coach: only **pause** exists (`client/tabs/OverviewTab.tsx:229`); the dialog promises "אפשר להחזיר אותו לפעיל בכל עת", but every coach list reads `listClients('active')` and **no screen lists paused clients or resumes them** — a paused trainee disappears for good. Server hole: the coach may UPDATE `coach_clients` to `active` from ANY status (`coach_clients_update_party`, `coach_platform.sql:202`; `enforce_coach_client_activation` only blocks the CLIENT, `20260629000000_security_audit_fixes.sql:38-62`), so a coach can re-open a link the trainee ENDED and regain their data without new consent. Fixed in unit 3 (paused list + resume UI; guard migration FILE). |
| m. Seat limit reached | WORKS | `getSeatUsage` (`relationshipService.ts:77`) -> invite button disabled when full (`CoachInvites.tsx:66`), server trigger on invite insert (`20260614000100`) and on accept (edge fn `seat_limit`). Free = 5 seats (`20260824010000`). Trainee sees "למאמן אין מקום פנוי". |



## 2. Coach-request funnel — DONE (unit tests green; migration NOT applied anywhere)

Before: a would-be coach had no way to ask. Amit had to hear about them elsewhere and find them on `/admin`.
After: a signed-in trainee sees a card "אני מאמן/ת — בקשת חשבון מאמן" in Settings (group חשבון), fills a
business name (required), phone and a short note (optional), and sees "הבקשה נשלחה — נחזור אליכם".
Amit sees the queue at the top of `/admin` ("בקשות לחשבון מאמן") with approve / reject. Approve calls the
existing `admin_set_coach()` with the requested business name, so there is still exactly one promotion path.

- Migration FILE `supabase/migrations/20261028000100_coach_requests.sql`: table `coach_requests`
  (user_id PK -> auth.users, business_name 2-80, phone 7-20 optional, message <= 500, status
  pending/approved/rejected, created_at, decided_at). RLS: SELECT own row OR `is_app_admin()`; INSERT own
  row only and not when already a coach; no UPDATE/DELETE policy or grant. BEFORE INSERT trigger forces
  status=pending / decided_at=null / created_at=now() and trims. Rate limit: `consume_rate_limit()` IS
  callable from a SECURITY DEFINER trigger, so it is used, as a GLOBAL bucket of 30 new requests per hour
  (a per-user bucket adds nothing: the PK already allows one row per user). RPCs
  `admin_list_coach_requests(_status)` (queue + email/display name, admin-gated) and
  `admin_decide_coach_request(_user, _approve)` (SECURITY DEFINER, asserts `is_app_admin()`, row-locks the
  pending request, approve -> `admin_set_coach`). All revoked from anon/PUBLIC.
- pgTAP `supabase/tests/20261028000100_coach_requests_test.sql` (22 assertions): anon refused, own insert,
  client-sent status overwritten, trim, no insert for another user, one row per user, length check, own-row
  read, no UPDATE/DELETE, non-admin cannot list/approve, admin reads all + identity, approve promotes with the
  business name, reject leaves a trainee, a decided request cannot be re-decided, a coach cannot file.
  **Not run** (no local Supabase/Docker run in this session) — the lead or fitness-data should run
  `supabase test db` before applying.
- Degrades cleanly without the migration: Postgres `42P01`/`42883` and PostgREST `PGRST205`/`PGRST202`
  read as "unavailable" -> the card renders nothing (heading included), the admin panel renders nothing,
  no toast. Same for guests, signed-out users, coaches and a failed read.
- Files: `src/services/coach/coachRequestService.ts` (new), `src/components/coach/CoachRequestCard.tsx`
  (new), `src/pages/admin/CoachRequestsPanel.tsx` (new), `src/pages/admin/AdminUsers.tsx` (panel on top),
  `src/pages/settings/sections/CoachSection.tsx` (card for `!isCoach`).
- Tests: `src/services/coach/__tests__/coachRequestService.test.ts` (15),
  `src/components/coach/__tests__/CoachRequestCard.test.tsx` (6, new test file next to the new component),
  `src/pages/admin/__tests__/CoachRequestsPanel.test.tsx` (5); `AdminUsers.test.tsx` now stubs the panel.
  `npx vitest run` on these + AdminUsers: 4 files, 33 tests, all passed.


## 3. Fixes — DONE (unit tests green)

Highest marketing value first:

1. **Clients list: who is on track, who missed, who went quiet** (`/coach/clients`)
   - Before: a trainee was "פעיל" or jumped straight to "לא פעיל"; the "בסיכון" tier could never appear.
     After: no workout for 8-13 days = "בסיכון", 14+ = "לא פעיל". `src/services/coach/coachAnalytics.ts`
     (`INACTIVE_AFTER_DAYS = 14`, used as the default by `computeClientAnalytics`, `getClientAnalytics`,
     `getClientsOverview`). This also changes CoachHome's "דורשים טיפול היום" and the summary counts, which
     use the same function.
   - Before: nothing showed missed planned workouts. After: a warn-coloured chip on the roster row,
     "2 אימונים מתוכננים לא בוצעו" (planned in the last 7 days, today excluded, not marked done). One
     batched query for the whole roster: `getWeekScheduleByClient` in `src/services/coach/scheduleService.ts`,
     wired through `useRosterSignals` / `RowSignalChips` / `RosterRow` in `src/pages/coach/rosterPrimitives.tsx`
     and `src/pages/coach/CoachClients.tsx`.
   - Before: the "פעילות אחרונה" sort sorted by join date. After: by last workout (never-trained last).
   - Row meta "1 אימונים השבוע" -> "אימון אחד השבוע" (`pluralizeHe`).
2. **Invite -> join for a brand-new user**
   - Before: a coach sharing from the Android/iPhone app sent `https://localhost/join?...` /
     `capacitor://localhost/join?...` — a dead link. After: inside the apps the link uses the public site
     (`PUBLIC_SITE_ORIGIN`, same as Strava). `src/services/coach/inviteService.ts` `inviteLink`.
   - Before: a GUEST (used the app without an account) who opened an invite link got "אירעה תקלה בשרת"
     (the accept call cannot work without an account). After: the sign-up screen, plus "לא עכשיו". The
     invite is remembered only when they tap sign up, because inside the app shell a stored invite sends
     every screen back to `/join`. `src/pages/JoinPage.tsx`.
   - The invite landing screen now also says what joining means: "אחרי ההצטרפות המאמן יראה את האימונים,
     המשקל והתזונה שתתעדו, ויוכל לשלוח לכם תוכניות. אפשר להתנתק מהמאמן בכל רגע."
   - Before: a rate-limited or signed-out accept showed "תקלה בשרת". After: the edge function's 429 / 401 /
     400 map to their own messages (`acceptErrorFromStatus` / `httpStatusOf` in `inviteService.ts`).
3. **Paused trainees were a dead end**
   - Before: "השהיית מתאמן" promised "אפשר להחזיר אותו לפעיל בכל עת", but no screen listed paused trainees.
     After: a "מושהים" section on `/coach/clients` with a "חידוש" button per trainee; a full plan says
     "כל המקומות תפוסים. השהו מתאמן אחר כדי לחדש." (server trigger `seat_limit_reached`).
   - Server hole closed (migration FILE, not applied): `supabase/migrations/20261028000200_coach_link_reactivation_guard.sql`
     — a coach (or trainee) can no longer flip an ENDED link back to active/paused from a client session;
     only the invite-accept edge function (fresh invite) can. pgTAP:
     `supabase/tests/20261028000200_coach_link_reactivation_guard_test.sql` (6 assertions, **not run**).
4. **Copy**: `MyCoach.tsx` "התחבר" -> "חיבור", "נתק" -> "ניתוק", empty state -> "עדיין אין לכם מאמן /
   הזינו למעלה את קוד ההזמנה שקיבלתם מהמאמן."; `CoachClients.tsx` "הזמן מתאמן" -> "הזמינו מתאמן".

"Coach seeing trainee workouts" needed no fix: sessions (incl. runs) reach the coach (step h above).

Tests added: `src/services/coach/__tests__/rosterFixes.t146.test.ts` (9: tiers, week schedule, invite link,
status mapping), `src/pages/coach/__tests__/CoachClients.t146.test.tsx` (4: paused list + resume, seat-limit
message, missed chip, activity sort), `src/pages/__tests__/JoinPage.guest.test.tsx` (4).

## 4. Verification (real results, 2026-10-29 ~00:45)

- `npx tsc --noEmit`: **0 errors in my files** (exit 0 on the last run; an earlier run showed one error in
  `src/components/workout/core/__tests__/workoutModes.reducer.test.ts`, another worker's file).
- `npx biome format --write <my 19 files>` then `npx biome check <my 19 files>`: "Checked 19 files. No fixes
  applied", exit 0.
- `npx vitest run src/services/coach src/pages/coach src/pages/admin src/components/coach
  src/services/__tests__/coach.test.ts src/services/__tests__/coachAnalytics.test.ts
  src/pages/__tests__/JoinPage.guest.test.tsx src/__tests__/adminRouteGuard.test.tsx src/services/admin`
  (+ `src/test/no-emoji.test.ts`, the Settings layout/pageShell tests): **43 files, 380 tests, all passed**;
  the extra 3 files passed too. One failure on the way: `adminRouteGuard` "is not linked from anywhere" —
  my new files mentioned the `/admin` path in comments and imported `../admin/adminService`; fixed (local
  error type, comments reworded).
- **Browser, live** (port 3146, session b47-coach, guest seeded with `skip_auth` + `onboarding_completed`):
  `/join?code=ABCD2345` as a guest shows the sign-up screen with "הרשמה / התחברות" and "לא עכשיו"
  (both 48px tall), `pending_invite_code` stays empty on render, and a real click on "לא עכשיו" lands on `/`
  and stays there. Screenshots: `visual-qa/b47/T-146/join-guest-light-390.png`, `join-guest-dark-390.png`,
  `after-notnow-light-390.png`, `after-notnow-dark-390.png`. Console: 0 errors.

## 5. What I could NOT verify, and why

- **pgTAP suites not run** (`20261028000100_coach_requests_test.sql`, `20261028000200_..._test.sql`):
  no local Supabase stack in this session. Both migrations are FILES only; nothing was applied anywhere.
- **No live read-only SQL**: this session had no Supabase MCP tool, so every policy/function in the audit
  was read from the migration files, not confirmed on `qxhgmqxiomidmimpnjvs`.
- **Coach screens, the Settings card and the admin queue not seen in a browser**: they need a signed-in
  coach / trainee / admin session; mocking Supabase auth + REST for that did not fit the time box. They are
  covered by unit tests only (render + click paths).
- The native invite link was not tried on a device; the fix is unit-tested (`isNativePlatform()` -> public site).

## 6. Needs from others / follow-ups (ranked)

1. **Native push (all of "notifications" on Android/iPhone)** — out of my ownership. Messages and
   assignments use Web Push only (`src/services/coach/pushService.ts:28`); there is no
   `@capacitor/push-notifications`, so the installed apps get no notification while closed. Biggest gap for
   "works on Android and iPhone".
2. **Apply + test the two migrations** (fitness-data / lead): run `supabase test db`, then apply
   `20261028000100_coach_requests.sql` and `20261028000200_coach_link_reactivation_guard.sql`. Until then the
   request card and the admin queue stay hidden by design.
3. **T-149 (Home):** place `<CoachRequestCard />` (`src/components/coach/CoachRequestCard.tsx`, no props
   needed; it hides itself for guests, coaches and when the table is missing) on the Dashboard when
   `localStorage.getItem('coach_intent') === 'true'`.
4. **T-142 (Settings.tsx):** the comment above `<CoachSection />` (`src/pages/Settings.tsx:364`) still says it
   "renders null for trainees"; it now shows the request card for signed-in trainees.
5. **Invite links open the web app, never the installed app** — no App Links / Universal Links
   (`android/app/src/main/AndroidManifest.xml` has only the `com.sparkos.fitness://auth` scheme; no
   `public/.well-known/assetlinks.json` / `apple-app-site-association`). Owner of native shells.
6. **Coach cannot see recovery (sleep/soreness) or water logs**: RLS allows it
   (`coach_select_recovery_logs`, `coach_select_water_logs`), no screen reads them. Small UI follow-up in
   the client 360 view.
7. **Invite landing does not say who invited you**: needs a rate-limited server lookup by code (edge function
   change), then JoinPage can show "<coach> הזמין/ה אותך".
8. **A trainee cannot see or end a PAUSED coach** (`MyCoach.tsx` lists only `active`). Low risk (a paused coach
   has no data access), but the trainee should be able to end it.
9. "Has not logged in N days" is approximated by "last workout" — the app does not record app opens.
