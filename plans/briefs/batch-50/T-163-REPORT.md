# T-163 report — a trainee who joins by invite is never asked again, and lands linked

Status: DONE. Sections 1-5 below are the final report.

## 0. Root cause (Build step 1)

The chain for a brand-new account that opens `/join?code=AB12CD`, signs up, and is accepted:

1. Signed out, `JoinPage` stores the continuation (`rememberInviteContinuation`, `src/services/authContinuation.ts:22`).
   After sign-up, `AppRouter` sees `onboardingDone=false` but a pending invite redirect, so the gate at
   `src/AppRouter.tsx:350` (`if (!onboardingDone && !pendingInviteRedirect)`) lets the app shell render and
   `PostAuthInviteRedirect` sends the user to `/join`.
2. `JoinPage` accepts. On success it calls `clearInviteContinuation()` (`src/pages/JoinPage.tsx:150`), which fires
   `INVITE_CONTINUATION_CHANGED_EVENT` (`src/services/authContinuation.ts:109`).
3. `AppRouter` listens for that event and re-reads the redirect (`src/AppRouter.tsx:194`): it is now null, so the
   same gate at `src/AppRouter.tsx:350` swaps the whole `BrowserRouter` + `AppShell` tree for `OnboardingFlow`.
4. That unmount takes the `ToastContainer` (`src/AppRouter.tsx:972`) with it, so the toast fired one line later
   (`showToast('התחברתם למאמן')`, `src/pages/JoinPage.tsx:152`) has no host, and `navigate('/my-coach')`
   (`:154`) moves a router that is gone.
5. `OnboardingFlow` starts from `DEFAULT_ONBOARDING` (persona `''`), and nothing tells it an invite was just
   accepted: the step list (`src/pages/onboarding/useOnboardingWizard.ts:54`, `stepsFor`) only knows a code the
   user TYPES. So the first screen is the persona question, unselected. Typing the code again sends the finish to
   `/join?code=` (`src/appOnboarding.ts:31-34`), and the edge function answers `invalid`, because the invite is
   already `accepted`.
6. Sign-in screens: `Masthead` (`src/pages/login/components/Masthead.tsx:64`) is a fixed tagline and never reads the
   stored invite.


## 1. What changed (plain words) — units done so far

- **The join is remembered across the screen swap.** When `/join` accepts the invite for an account that has not
  done onboarding, it now reads the coach's name (one capped read, 3 s at most) and leaves a small note in the
  phone's storage: "this account joined coach X" (`authContinuation.ts` `rememberJoinedCoach`, key
  `sparkos_joined_coach_v1`). The note names its account; another account signing in on the same phone never sees
  it. Onboarding deletes it when it finishes or is skipped.
- **Onboarding no longer asks "איך תשתמשו באפליקציה?" to a joined trainee.** The invite answered it (persona =
  trainee with a coach). A line at the top of every onboarding screen says "מחוברים ל<שם המאמן>" (or "מחוברים
  למאמן" when the name could not be read; a Latin name gets "מחוברים ל־" and is bidi-isolated). This line is the
  "joined" confirmation; it lives inside onboarding, so nothing unmounts it. The lost toast is no longer fired on
  that path; an account that already finished onboarding still gets the toast, because its app shell stays.
- **Which questions remain (decision):**
  - Coach has planned nothing yet (always true seconds after an invite): goal, what you train, days/length, where,
    name, then the first-workout screen. Reason: until the coach sends a plan the trainee has nothing else to
    start with, and these answers are exactly what the first-workout matcher reads.
  - Coach already planned a workout (next 14 days) or an active program (an account that joined earlier, e.g. on
    another phone): the name screen only. Reason: the coach plans the training, so asking what to train is noise.
- **Where it ends (decision): `/my-coach`.** It names the coach and shows the plan, messages and weekly check-in,
  so it is the screen that proves the link. Home would open on the first-run hero, which offers its own template
  and competes with the coach (T-162 finding 2). "התחילו עכשיו" on the first-workout screen still starts that
  workout, because the user asked for it.
- **"This account" check.** A signed-in account that reaches onboarding with no invite of its own is asked once
  whether it already has an active coach (`invitePeek.ts` `peekLinkedCoach`, one 3 s cap over the coach read and
  the plan reads, run side by side). While it waits, the normal page loader shows; on no answer or an error,
  onboarding opens as before. Guests are never asked.
- **Sign-in from an invite remembers it.** The login masthead (above the choice, sign-in and sign-up steps) now
  reads "קוד ההזמנה מהמאמן מחכה לכם." / "אחרי ההרשמה או הכניסה תחוברו למאמן אוטומטית, בלי להקליד שום קוד." and
  shows the code (`dir="ltr"`). It shows no name: before the account exists, `coach_invites` is readable by its
  coach only (RLS, `20260529000000_coach_platform.sql:261`) and `coach-invite-accept` returns only `coachId`. So
  "הוזמנתם על ידי <שם>" needs a server change (see section 5).
- **AppRouter copy (T-157 5.5).** Both strings were user-visible: NotFound "הקישור ששותף איתך" -> "ששותף אתכם";
  the workout loader's screen-reader label "טוען את מסך האימון" -> "מסך האימון נטען".
- **trainee-walk invite test** now asserts: the login screen shows the invite line and code; after sign-up the
  persona question is never in the page (a MutationObserver flags it at any moment, not only at the end);
  "מחוברים ליעל ברק" is on the goal, name and first-workout screens; "אחר כך" ends on `/my-coach` with the
  coach's name.

## 2. Files touched
Owned: `src/AppRouter.tsx`, `src/appOnboarding.ts`, `src/pages/JoinPage.tsx`, `src/services/authContinuation.ts`,
`src/pages/onboarding/types.ts`, `src/pages/onboarding/useOnboardingWizard.ts`,
`src/pages/onboarding/components/JoinedCoachLine.tsx` (new), `src/pages/login/components/Masthead.tsx`,
`src/services/coach/invitePeek.ts` (new, allowed by the brief), `e2e/trainee-walk.spec.ts`.
Tests: `src/services/coach/__tests__/invitePeek.test.ts` (new), `src/services/__tests__/authContinuation.test.ts`,
`src/pages/onboarding/__tests__/onboardingFlow.joined.test.tsx` (new),
`src/pages/onboarding/__tests__/onboardingFlow.logic.test.ts`, `src/pages/login/__tests__/inviteMasthead.test.tsx`
(new), `src/pages/__tests__/JoinPage.joined.test.tsx` (new), `src/__tests__/firstLaunchGateOrder.test.tsx`.

**Outside the literal list, flagged:** `src/pages/OnboardingFlow.tsx` (+47/-31). It is the onboarding entry that
renders the steps from `src/pages/onboarding/**`; no batch-50 brief names it. The edits: take the `joinedCoach`
prop, hand it to the wizard and to the finish/skip destination, and render the linked line in the top row. Lead:
please confirm or reassign.

Not touched: `fakeSupabase.ts` and `traineeFixtures.ts` needed nothing (the fake already answers the embedded
`coach_clients` + profile read). No migration, no edge function, no live Supabase.

## 3. Commands and real results
- `npx vitest run` on the 20 files above (my tests + the router guard / JoinPage guest / coach-intent /
  no-bare-origin tests next to them): **20 files, 128 tests passed**.
- `npx tsc --noEmit`: exit 0 (an earlier run showed 4 errors in `src/pages/coach/CoachInvites.tsx`, another
  worker mid-edit; none in my files then or now).
- `npx biome check --write <my 18 files>` then `npx biome check <same>`: no fixes left, exit 0.
- Walks on port 3163 (`visual-qa/b50/T-163/run-walk.ps1`: vite started and stopped in the same call,
  `PW_SKIP_WEBSERVER=1`, Desktop Chrome):
  - `e2e/trainee-walk.spec.ts` three runs in a row: **7 passed / 7 passed / 7 passed** (1.2 m, 42.6 s, 40.7 s).
  - `e2e/coach-walk.spec.ts`: **16 passed** (1.1 m).
- Screenshots opened by me (`visual-qa/b50/T-163/`): `19-after-join-{light,dark}` (goal screen, linked line at
  the inline end, skip at the start, 5 dots), `21-onboarding-first-workout-{light,dark}` (line kept on the end
  screen), `17-login-light` (invite masthead + code), `22-my-coach-after-join-light`. A first single-test run's
  light end-screen shot was a skeleton: vite logged a page reload for `src/pages/__tests__/MyCoach.t165.test.tsx`
  (another worker) at that moment; the three later runs are clean.

## 4. Not verified, and why
- The "this account" path (account linked earlier, onboarding on a new phone) is covered by unit tests only
  (`firstLaunchGateOrder.test.tsx`, `invitePeek.test.ts`); the walk has no fixture for it.
- The joined-plan variant (name screen only) is unit-tested, not walked.
- The fake does not apply RLS, so `listMyAssignments` (no `client_id` filter) shows the other fixture trainee's
  program on the new trainee's `/my-coach` in screenshot 22. A fixture artefact, not an app defect.
- `coach-walk` was run without `COACH_WALK_OUT`, so it rewrote its own default screenshot folder under
  `visual-qa/b49/` (gitignored).
- The mint accent word in the login tagline ("מהמאמן", as "התקדמות" before it) is low contrast on the light
  background. This is the existing masthead pattern; I did not change the colour.
- Real devices (Android / iPhone) not run.

## 5. Needs from others / follow-ups, ranked
1. **Owner of `src/services/userScopedLocalData.ts`**: add `'sparkos_joined_coach_v1'` (exported as
   `JOINED_COACH_KEY` from `authContinuation.ts`) to `USER_SCOPED_STORAGE_REGISTRY.localStorageKeys`. Today the
   marker is ignored by any other account (it names its user id) and deleted when onboarding ends, but a sign-out
   in the middle of onboarding leaves the coach's name in storage.
2. **fitness-data / T-170 (server)**: to say "הוזמנתם על ידי <שם>" before sign-up, an anon-callable, rate-limited
   read of the inviting coach's display name for a pending, unexpired code (an edge function next to
   `coach-invite-accept`, or a SECURITY DEFINER RPC). Then `invitePeek.ts` can wrap it and `Masthead` /
   `JoinPage` can show the name.
3. **T-165 (MyCoach)**: `/my-coach` is now where a joined trainee lands from onboarding. A just-joined trainee has
   no plan yet, so its empty-plan state is the first thing they see.
4. **Lead**: confirm the `OnboardingFlow.tsx` edit (section 2).
