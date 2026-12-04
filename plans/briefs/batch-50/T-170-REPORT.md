# T-170 report: a brand-new coach's first ten minutes, and trainees with no name

Status: DONE. The brief's Verify section is met (walk 16/16 three runs in a row on port 3170, unit tests
for the fallback names and empty states, light and dark screenshots opened).

## Findings before any change

- The roster data is built in `src/services/coach/coachAnalytics.ts` `getClientsRoster` (read-only for
  this task), not in `coachApi.ts`. It takes the `CoachClient[]` that `listClients()`
  (`relationshipService.ts`) returns, so a fallback name can be filled in on those objects before they
  reach `getClientsRoster`, from the screens this task owns.
- Where a recognisable label lives: `coach_invites.email`. The invites screen labels that input
  "שם או תזכורת" (it holds a name the coach typed, or an email). The `coach-invite-accept` edge
  function writes `client_id` on the invite when a trainee accepts it
  (`supabase/functions/coach-invite-accept/index.ts:165`). RLS `coach_invites_all_own` lets the coach
  read every one of their own invites. So the coach can ALREADY read the label of each trainee who
  joined by invite. No migration is needed for it.
- The trainee's own account email lives in `auth.users`, which no coach can read. Decision: NOT
  exposed. A trainee's consent (`coach_clients.consent_at`, `scopes`) covers workouts, nutrition and
  body data, not their address, and the owner's reason for avoiding Firebase is privacy. The "email
  local part" step uses the email the COACH typed as the invite label (they already know it).

## Unit 1: the empty-coach walk (done)

`e2e/fixtures/coachFixtures.ts` `buildEmptyCoachFixtures()`: the rows coach approval writes
(`profiles.role='coach'`, `coach_profiles` with no business name, `coach_subscriptions` free / 5 seats)
and every other table empty. `e2e/coach-walk.spec.ts` test `empty coach: first ten minutes` signs that
coach in through the existing `installFakeUser` (no change to `fakeSupabase.ts`), records clipboard /
share / `window.open` in the page, and walks: home -> invite (create, WhatsApp, copy code, copy link,
share) -> programs (empty) -> build and save a first program -> roster (empty). Screenshots
`visual-qa/b50/T-170/empty-*-{light,dark}.png`.

What the first run showed (before fixes), and what changed:

| Screen | Before | After |
|---|---|---|
| Coach home | "0/5 מושבים" under the title; three ways to invite (header icon, "הזמנות" tile, card button) plus "קבוצות" / "הודעות" tiles leading to empty screens; heading "ראשית — שלושה צעדים" and a subline saying "three steps" again; step 2 promised a nutrition target (nutrition is hidden on coach screens since batch 49) | Only the getting-started card: "בואו נתחיל", one line ("הזמינו את המתאמן הראשון. ההצטרפות לוקחת פחות מדקה."), three short steps, ONE primary "הזמנת מתאמן" and a quiet "בניית תוכנית". The tiles, header button and seat line come back once there is a trainee. The loading shell's English subtitle "Coaching" is gone. |
| Invites, nothing yet | "0/5 מושבים"; a big "אין הזמנות עדיין" block repeating the form above it | One line ("צרו קוד ושלחו אותו למתאמן בוואטסאפ. ההצטרפות לוקחת פחות מדקה.") over the form; no empty list. |
| Invite just created | The new code showed as "קוד משותף · · תוקף …" with only a "recreate" button: no share, copy or QR (see Unit 1 note) | The newest pending invite gets a card: the code large, "בתוקף עד …", one line ("בהודעה יש קישור וקוד…"), primary "שליחה בוואטסאפ" (opens `wa.me` with the message ready), then QR / share / copy link / revoke. "יצירת קוד הזמנה" steps down to secondary while an invite waits. Other invites list under "הזמנות קודמות". |
| Share text | "הצטרפו אליי כמתאמנים באפליקציה" + the link only | Link AND code, the same message WhatsApp gets (`inviteMessage`). |
| Programs, empty | Header "+" and the empty-state button: two ways to do one thing | Only the empty-state button, now "בניית תוכנית" (verbal noun). The "+" returns once the library has a program. |
| Roster, empty | "0/5 מושבים"; search box and sort row over an empty list; a line pointing at "the invite button above" | One line ("שלחו הזמנה בוואטסאפ. מתאמנים שיצטרפו יופיעו כאן.") and one "הזמנת מתאמן". |

Unit 1 note, the missing status: the fake harness inserts a row without applying column defaults, so
the new invite came back with no `status`. The live server applies `DEFAULT 'pending'`, so on
production the row did have share buttons. `createInvite` now sends `status: 'pending'` explicitly (the
same value, harmless under `trg_enforce_invite_seat_limit`), which also makes the walk exercise the
real buttons. T-163 may still want the fake to apply defaults (see Needs).

## Unit 2: names for trainees with no display name (done)

`src/services/coach/inviteService.ts`: `fallbackClientName`, `applyFallbackNames`, `withFallbackNames`.
Order: the label the coach typed on the invite the trainee accepted -> if that label is an email, the part
before "@" -> "מתאמן <N>", N = the order the coach's links were made (all statuses, oldest first), so a
trainee keeps the same number on home, roster and the paused list. Applied in `CoachHome` and
`CoachClients` (active and paused lists) by filling `clientProfile.displayName` before the roster is
built, so rows, search, name sort, the select-mode checkbox and aria-labels all use it. No extra read
when every trainee has a name; on a read error trainees are still numbered (by the list order).
No migration: everything it reads is readable by the coach today.

On the full fixture the nameless trainee now shows as "מתאמן 5" on the roster (the fifth link the coach
made), checked by the walk's `clients` check and seen in `visual-qa/b50/T-170/clients-light.png`.

## Files touched

- `src/services/coach/inviteService.ts`: `status: 'pending'` on insert; `inviteMessage`,
  `whatsAppInviteUrl`; `fallbackClientName`, `applyFallbackNames`, `withFallbackNames`.
- `src/pages/coach/CoachHome.tsx`: fallback names; empty coach sees only the getting-started card
  (new copy, second "בניית תוכנית" action); seat line only when a seat is used; no "Coaching" subtitle.
- `src/pages/coach/CoachClients.tsx`: fallback names (active + paused); empty roster without search,
  sort, header invite button or "0/5"; new empty line.
- `src/pages/coach/CoachInvites.tsx`: hint line before the first invite; featured newest pending invite
  with "שליחה בוואטסאפ"; share text with code + link; "create" secondary while an invite waits; the four
  icon actions moved into `PendingInviteActions` (used by the card and the rows); no "0/5".
- `src/pages/coach/CoachPrograms.tsx`: no header "+" on an empty library; empty action "בניית תוכנית".
- `e2e/fixtures/coachFixtures.ts`: `buildEmptyCoachFixtures`.
- `e2e/coach-walk.spec.ts`: `emptyCoach` fixture, outbox capture, `empty coach: first ten minutes`,
  checks on `clients` ("מתאמן 5") and `invites` (WhatsApp button).
- New tests: `src/services/coach/__tests__/inviteService.t170.test.ts` (14),
  `src/pages/coach/__tests__/coachEmptyStates.t170.test.tsx` (9). Last run of both: 2 files, 23 tests
  passed.
- Not touched: `rosterPrimitives.tsx`, `_shared.tsx`, `coachApi.ts`, `fakeSupabase.ts`,
  `ProgramBuilder.tsx`, any migration.

## Commands and results

- `npx biome check <my 9 files>`: Checked 9 files, no fixes needed (formatted with `--write` on my
  files only).
- `npx tsc --noEmit`: 0 errors in my files. 7 errors elsewhere at the time (e.g.
  `src/pages/MyCoach.tsx(525,15)`), files other workers are editing.
- `npx vitest run` on the two new files + `CoachHome.attention`, `CoachClients.t146`,
  `CoachClients.t152`, `rosterFixes.t146`, `services/__tests__/coach.test.ts`,
  `coachListReaders.throw`, `no-bare-origin-links`: 9 files, 66 tests passed. Re-run of the two new
  files + `no-emoji` after the last edit: 3 files, 24 tests passed.
- Coach walk on port 3170 (`visual-qa/b50/T-170/run-walk.ps1`: vite on 3170 started and stopped in the
  same command, `PW_SKIP_WEBSERVER=1`, `"--project=Desktop Chrome"`): 16 passed, 3 runs in a row
  (1.1 min each), plus one earlier full run that also passed 16/16. One run before that had 2 failures:
  my own test closing the builder with Escape (the Sheet has no Escape handler; the walk now taps
  "סגירה") and `group-thread` with "Execution context was destroyed" during the screenshot, which did
  not come back in the next 4 runs (most likely another worker's edit reloading the dev server).
- `fake-supabase.log`: 0 UNKNOWN / UNRESOLVED lines. Port 3170 was free after every run.
- Screenshots opened: empty home (light, dark), empty invites (light, dark), invite created (light,
  dark), empty programs (light, dark), builder, programs after the first program, empty roster (light,
  dark), full-fixture roster, invites and home.

## Could not verify

- WhatsApp itself: the walk checks the `wa.me` URL and its text, not that WhatsApp opens. On the phones
  the link goes through `openExternalLink` (Capacitor Browser plugin), which hands `wa.me` to WhatsApp;
  not tried on a device.
- The real share sheet and clipboard (stubbed in the walk).
- The fallback reads against the live project (not touched). They select only `client_id, email,
  created_at` from `coach_invites` and `client_id, created_at` from `coach_clients`, filtered to the
  coach's own id, under the existing policies; checked by reading the policies, not by running them.

## Needs from others / follow-ups (ranked)

1. Lead: the nameless trainee still reads "מתאמן" on their own screen (`ClientDetail.tsx:56`), the
   report (`ClientReport.tsx:83`), the group member picker (`CoachGroups.tsx:351`) and the inbox
   (`messageService.ts:227`). Simplest: call `withFallbackNames` inside `listClients` / `getClientLink`
   in `relationshipService.ts` (not mine) so every screen gets the same name, then drop the page-level
   calls in CoachHome / CoachClients.
2. T-163 (`fakeSupabase.ts`): apply column defaults on insert. The fake returned a new invite without
   `status`, so the screen hid its share buttons, which the live server would not do.
3. T-164 (`ProgramBuilder.tsx`): the builder Sheet does not close on Escape; the save toast says
   "התבנית נשמרה בספרייה" while the library calls it a program ("תוכנית").
4. Product decision for Amit: a coach with 0 trainees no longer sees the seat limit ("0/5") anywhere
   until the first trainee joins or the seats are full. If the free 5-seat limit should be visible before
   that, it needs its own wording rather than a zero.
5. Outside this task's bar (coach WITH trainees): the home overview can still show "0 כבר התאמנו".
