# T-162 — Trainee with a coach, walked end to end (fake backend) — REPORT

Worker T-162, 2026-10-29 05:01–05:52. Port 3162. Screenshots (light + dark, scrolled parts as `-2`, `-3`)
and the accessibility tree of every step (`<step>.aria.txt`): `visual-qa/b49/T-162/`. Call log:
`visual-qa/b49/T-162/fake-supabase.log`.

## 1. What changed, before -> after (plain words)

**The walk now exists.** A browser signs in as a trainee who has a coach, with a fake server in memory,
and walks: home -> start the coach's workout -> one set per exercise -> finish; skip a planned workout;
"המאמן שלי" (program, coach note, messages read and sent, weekly check-in with weight and a photo);
leave the coach; and a brand-new person opening the invite link `/join?code=AB12CD`, signing up and
being linked. 7 tests, 4 s per action, 60 s per test.

**The batch-48 fix is proven end to end.** After finishing the coach's workout, the fake server received
`PATCH workout_schedule?id=eq.<today's row>`; the row is `status=done`, `completed_at` set, and
`session_id` is the id of the session the app pushed to `workout_sessions`. The other planned day stays
`planned`. Back on home the card shows "בוצע". Skipping sets `status=skipped` with no session and no
completion time.

**Defects found and fixed (my files):**
- Weekly check-in, status line at the top of "המאמן שלי": before, after saving a check-in it still said
  "עדיין לא שלחתם צ׳ק-אין השבוע" until the page was reopened. After, it updates at once:
  "שלחתם השבוע 1 צ׳ק-אין אל יעל ברק" (no loading flash).
- Check-in form: the mood row and the energy row were two identical, unlabeled rows of 1-5; nobody could
  tell which was which. Each row now shows its name ("מצב רוח", "אנרגיה") above it.
- A check-in sent between midnight and 02:00/03:00 Israel time was dated yesterday (the code used the
  UTC date), so a Saturday-night/Sunday-early check-in counted for the wrong week. Now dated on the
  trainee's own calendar day.
- After leaving the coach, the weekly check-in form was still offered, promising "only your coach can
  see the photos" with no coach. Now it shows only while the trainee has an active coach.
- The "mark as handled" circle on a coach assignment was 36 px; now 44 px (the app's minimum touch size).
- Skipping the coach's workout when the server refused: before, the button spun and nothing happened (the
  error was never read). Now a message says "הדילוג לא נשמר. בדקו את החיבור ונסו שוב." and the buttons
  stay available.
- Voice: the coach-workout card said "התחל אימון" / "דילוג" next to "התחילו בלי תבנית" on the same
  screen; now "התחילו" / "דלגו". On "המאמן שלי": "שמור צ׳ק-אין" -> "שמירת צ׳ק-אין", "נתק" -> "ניתוק"
  (matches the dialog), "התחל אימון" -> "התחילו אימון", and the screen-reader names of the message and
  mark-handled buttons in the same noun form.

**Harness:** `installFakeUser(context, {persona, tables, signedIn, onboardingDone})` in
`fakeSupabase.ts`; `installFakeCoach` keeps its signature and now calls it. New fake endpoints: sign-up
(`POST /auth/v1/signup` answers with the persona's session, as an auto-confirm project does),
`coach-invite-accept` (same answers as `supabase/functions/coach-invite-accept`: links the caller, marks
the invite accepted), `coach-push-send`, storage upload (`fake.uploads`). The coach walk is unchanged and
green. Zero UNKNOWN calls in either walk's log.

## 2. Files touched
- `e2e/trainee-walk.spec.ts` (new)
- `e2e/fixtures/traineeFixtures.ts` (new)
- `e2e/fixtures/fakeSupabase.ts` (extended)
- `src/pages/MyCoach.tsx`
- `src/components/dashboard/TodaysWorkoutCard.tsx`
- `src/components/dashboard/TodaysWorkoutCard.test.tsx`
- `src/services/coach/checkInService.ts`
- `src/services/coach/__tests__/checkInPhotos.test.ts`

Not touched: `JoinPage.tsx`, `messageService.ts`, `inviteService.ts` (no defect needing a change in them;
see 5.10 for the JoinPage heading).

## 3. Commands and real results
- Trainee walk, 3 runs in a row on the finished files (vite 3162, `PW_SKIP_WEBSERVER=1`, Start-Process +
  WaitForExit + kill): **7/7, 7/7, 7/7** (48.5 s, 48.3 s, 49.1 s), 0 HMR events during those runs.
  An earlier run had 1 failure ("אירעה שגיאה קריטית") at the same second another worker's
  `AppRouter.tsx` hot-reloaded (vite log 05:22:28); re-run green, not a defect.
- Coach walk on port 3162 (`COACH_WALK_OUT=visual-qa/b49/T-162/coach-walk`, T-153's folder untouched):
  **15/15**.
- `npx vitest run src/components/dashboard/TodaysWorkoutCard.test.tsx src/services/coach/__tests__/checkInPhotos.test.ts`:
  **2 files, 18 tests passed** (new: skip marks skipped; failed skip shows the message; check-in dated on
  the local day with TZ pinned to Asia/Jerusalem, so it fails on the old code on any machine).
- `npx tsc --noEmit`: exit 0, **0 errors** (whole tree at 05:50). The repo tsconfig does not include
  `e2e/`, so I also ran tsc on the two walks + three fixtures with a scratch tsconfig: exit 0, 0 errors.
- `npx biome check` on my 8 files: clean. `npm run verify` (read-only, whole tree, 05:50): exit 0, 999 files.

## 4. Could NOT verify
- Real Supabase: RLS, the real edge function, real storage. Everything ran against the in-memory fake.
- Android / iPhone shells: browser only (Chromium, Pixel 5 profile, 390x844).
- The midnight date bug in the browser (the walk runs at whatever hour it runs); only the unit test proves it.
- Realtime: the fake socket is silent, so live updates (coach edits a schedule while the card is open) were
  not exercised.
- No warm-up screen appeared on this path (the runner opened directly); the spec handles both.
- Contrast of the dimmed "דולג" row (opacity 0.6 on small muted text) was not measured; it looks faint.
- Full vitest suite not run (COMMON rule).

## 5. Needs from others / follow-ups, ranked
1. **High — invite join lands in onboarding that asks again** (owner: onboarding `src/pages/onboarding/**`,
   `src/appOnboarding.ts`, `AppRouter.tsx`). A new user who just joined through `/join` is shown
   "ברוכים הבאים ל־SparkOS / איך תשתמשו באפליקציה?" with "יש לי מאמן / יש לי קוד הזמנה" unselected
   (screen 19). No "you are linked" confirmation is seen: the toast host unmounts with the app shell. If they
   pick "יש לי מאמן" and type the code again, `/join` fails, because the invite is already accepted
   (the function answers `invalid`). Suggest: when an invite was accepted this session, pre-select the
   invited persona (or skip the who step), say "מחוברים ל<coach>", and end onboarding on `/my-coach`.
2. **High — home competes with the coach's plan** (owner: `src/pages/Dashboard.tsx` / FirstRunHero). For a
   coached trainee with no history, under "האימון של היום" the first-run hero "מה עושים עכשיו?" with a large
   mint "בחרו תבנית מוכנה" and the header line "היום: התחילו אימון מהכפתור למטה" pull away from the coach's
   workout; the mint button is more prominent than the coach's "התחילו" (screens 01, 08). The card already
   reports `onHasScheduleChange`; the hero could listen as ProgramCard does.
3. **Medium — trainee thread hides its header** (owner: T-158, `src/pages/coach/MessageThread.tsx`). The
   thread scrolls to the last message and the header (coach name, back button) scrolls out of view even with
   4 messages (screens 10, 11).
4. **Medium — offline finish never marks the plan done** (owner: `useWorkoutSave.ts` / `scheduleService.ts`).
   The reconcile is a fire-and-forget online call with no retry; finishing with no signal in a gym leaves
   the row `planned` and the coach sees a missed workout.
5. **Medium — workout summary tiles disagree with its header** (owner: workout summary). Header
   "2 תרגילים · 2 סטים · 40 ק״ג", tiles "נפח 20 ק״ג" and "סטים 1" for the same session (screen 06).
6. **Medium — no undo for a skip** (owner: T-159 `scheduleService.ts`). A mis-tap marks the coach's workout
   skipped for good from the trainee side; `markScheduleStatus` accepts only `done`/`skipped`. Allowing the
   owner to set `planned` again would let the card offer "ביטול".
7. **Medium — unread coach messages are invisible on "המאמן שלי"**: the coach row's message button has no
   count; only the bottom-nav "עוד" badge shows 2 (screen 09).
8. **Low — English "SUCCESS" eyebrow on every success toast** (`src/components/ui/GlobalToast.tsx:55`).
9. **Low — login after an invite forgets the invite**: generic "כתבו סטים. ראו התקדמות." with no word about
   the coach; "המשך עם Google" is singular next to "המשיכו כאורח" (screen 17, login owner).
10. **Low — JoinPage heading "הוזמנת להתחבר למאמן" is singular**; changing it breaks
    `src/__tests__/firstLaunchGateOrder.test.tsx:105` (not mine), so it was left.
11. **Low — `listMyCoaches` / `listMyAssignments` swallow errors** (relationshipService / assignmentService):
    a failed read shows "עדיין אין לכם מאמן" and the connect form instead of the error state MyCoach has.
12. **Info — a coach cannot prescribe a weight**: the runner never reads `targetWeight` and ProgramBuilder
    writes `null`, so every coach workout starts at 0 kg (screen 03).
