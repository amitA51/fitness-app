# T-166 report — offline finish, undo skip, summary totals

Status: DONE. Sections below were written as each unit finished.

## Unit 0 — reading
- Read COMMON.md + T-166.md. Port 3166, screenshots under `visual-qa/b50/T-166/`.
- Findings before coding:
  - Reconcile: `offlineQueue.ts` fits (durable IndexedDB, owner stamping, backoff, online/start/90 s
    drain, dead-letter). A new mutation type `schedule:reconcile` keyed by session id is enough.
  - Undo skip: RLS policy `ws_owner_all` (`supabase/migrations/20260608000100_workout_schedule.sql:33`)
    is `FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid())`, and the CHECK allows
    `planned`. The trainee MAY already set skipped -> planned. **No migration needed; Amit runs nothing.**
  - Summary totals: header (`WorkoutSummary.tsx:762`) and tiles (`StatsGrid` props at `:813`) already
    read the SAME `stats` object from one `computeStats()` call. The T-162 aria snapshot of the same
    screen (`visual-qa/b49/T-162/06-summary.aria.txt`) reads the tiles as `40 ק"ג נפח 2 סטים 2 קק״ל`,
    i.e. equal to the header. The screenshot caught the tiles' count-up mid-roll (20 = 40/2, 1 = 2/2,
    kcal 0 of 2). The brief's assumed cause (two counting rules) is wrong for header vs tiles. The one
    place that DOES use a second rule is the "בהשוואה לאימון הקודם" block (`loadComparison`), which
    re-derives sets/volume with its own `completedAt` filter.


## Unit 1 — durable, idempotent reconcile (DONE)
Before: the "mark the coach's planned workout done" call ran once, online only. Offline it read an empty
schedule and gave up, so the row stayed `planned` and the coach saw a missed workout.
After: the attempt is made at once when online. If the server cannot be reached (device offline, network
failure, timeout, 5xx) it goes on the existing offline queue as `schedule:reconcile`, which is replayed on
reconnect, on app start and every 90 s until it lands. A refusal (RLS / bad data) is logged, not retried.
Nothing is queued for a guest. The queued entry keeps the finish time, so the coach sees when the workout
was finished, not when the retry landed.
Idempotent: if any row in the window already carries this session id, nothing is marked (a duplicate drain
never flips a second row). The PATCH is scoped to `id` + `user_id` + `status = planned`. When the coach
planned the same workout yesterday and today, today's row is now preferred (before: the first row by date,
i.e. yesterday's, was marked).
- `src/services/coach/scheduleService.ts`: new `reconcileScheduleForSession` (throws, returns an outcome),
  `reconcileScheduleOnSessionSave` now tries then queues; `ScheduleReconcileInput` type.
- `src/services/offlineQueue.ts`: new `MutationType` `'schedule:reconcile'` + its replay case in `getSyncFn`.
  No other queue behaviour changed.
- `src/components/workout/hooks/useWorkoutSave.ts`: passes `completedAt: session.endTime` to the reconcile.
- Test: `src/services/coach/__tests__/scheduleReconcileQueue.test.ts` (13 tests, real queue on fake
  IndexedDB + in-memory table): offline -> queued -> online -> 1 PATCH; online-but-unreachable -> queued;
  replay still failing -> stays queued; duplicate drain -> no 2nd PATCH and yesterday's row untouched;
  dedup; RLS refusal not queued; guest queues nothing; auth-cannot-answer queues; skipped / other-template
  rows untouched; day-before fallback; already-done.
- `npx vitest run` on that file + scheduleService + 3 offlineQueue suites + 2 hook suites: 7 files, 133 passed.


## Unit 2 — undo a skip (DONE)
Before: one tap on "דלגו" marked the coach's workout skipped for good from the trainee side.
After: when the skip lands, a toast "דילגתם על האימון" offers "ביטול" for 6 s (the toast's action button is
already 44 px high, `GlobalToast.tsx:200`). "ביטול" puts the row back to `planned` and the card shows
"התחילו" / "דלגו" again. A failed undo says "ביטול הדילוג לא נשמר. בדקו את החיבור ונסו שוב." No undo is
offered for a skip that failed.
- RLS: the owner policy already allows it (see Unit 0). **No migration file, nothing for Amit to run.**
- `src/services/coach/scheduleService.ts`: new `undoScheduleSkip(id)`: `status = planned`,
  `completed_at`/`session_id` cleared, scoped to `id` + `status = skipped` + `user_id` (never reopens a done row).
  `markScheduleStatus` unchanged.
- `src/components/dashboard/TodaysWorkoutCard.tsx`: undo toast after a successful skip + `handleUndoSkip`
  (the write still runs if the card unmounted; only state updates are skipped).
- Tests: `TodaysWorkoutCard.test.tsx` (the old "skip shows no toast" assertion now asserts the undo offer;
  + undo -> planned, + undo failure toast, + no undo after a failed skip); `scheduleService.test.ts`
  (+2: the exact PATCH and its filters; failure returns `{ error }`). 2 files, 24 passed.
- Copy: the `hebrew-content-writer` skill is not reachable from this agent (skill_search: no match), so
  the strings follow COMMON's voice rules by hand: plural past "דילגתם", verbal noun "ביטול".


## Unit 3 — summary header vs tiles (ROOT CAUSE FOUND; no production change)
The brief assumed two counting rules. There is one: the header line (`WorkoutSummary.tsx:762-769`) and the
tiles (`StatsGrid` props at `WorkoutSummary.tsx:812-820`) both read the same `stats` from one
`computeStats()` -> `computeSessionStats(session, { excludeWarmup: true })` call. Rule: completed sets,
warm-ups excluded, volume = weight x reps of those sets. That is the right rule (a warm-up is not training
volume, and the session builder keeps only completed sets), and it is already the one in force.
What T-162 saw is the tiles' count-up animation photographed mid-roll: the tiles start at 0 and roll up
over ~0.9 s after a 0.8-0.9 s delay, while the header prints the final numbers at once. Reproduced here:
- `visual-qa/b50/T-166/summary-early-light.png` (0.7 s after the summary opened): header 40 ק"ג / 2 סטים,
  tiles 33 ק"ג / 2 / 1 קק"ל.
- `summary-light.png`, `summary-dark.png` (3.7 s): header `2 תרגילים · 2 סטים · 40 ק"ג · 0 דקות`, tiles
  `40 ק"ג נפח | 2 סטים | 2 קק״ל` (read from the DOM into `result.txt`, and checked by eye in both themes).
I did not change the animation: it is a design choice, the settled numbers agree, and stopping the roll is
outside "make both read from one function". If Amit wants no visible mismatch even for that second, the
smallest change is to stop the count-up on the three small tiles in `StatsGrid.tsx` (hero keeps it).
- Test added: `src/components/workout/WorkoutSummary.test.tsx` "header and tiles agree" (2 tests): a session
  with a 10 x 20 warm-up and three 8 x 60 working sets reads `3 סטים` and `1,440 ק"ג` in the header and the
  same 3 / 1,440 on the tiles, never 1,640. 1 file, 8 passed.
- Not changed (follow-up): the "בהשוואה לאימון הקודם" block (`WorkoutSummary.tsx` `loadComparison`) counts
  the PREVIOUS session with its own `completedAt` filter instead of `computeSessionStats`. For sessions this
  app builds the two rules give the same numbers; only an old/imported set marked `completed: true` with no
  `completedAt` would differ.

## Browser check (port 3166, fake Supabase, bounded script)
Script: `visual-qa/b50/T-166/t166.spec.ts` + `pw.config.ts` (gitignored; per action 4 s, per test 90 s, run
240 s, runner under `WaitForExit(270000)`, dev server started/stopped in the same shell call). 2 passed (21 s).
`result.txt`:
- Offline finish: Supabase traffic cut (network error) after the workout opened; finished 2 exercises;
  while cut: row `planned`, 0 schedule PATCHes. Signal back + `online` event: row `done`, `session_id` set,
  `completed_at` set, exactly 1 PATCH; the other planned day untouched.
  (Only Supabase was cut, not the whole context: the dev server serves lazy chunks that a real build has
  precached. The `navigator.onLine = false` branch is covered by the unit tests.)
- Skip + undo: skip -> row `skipped`, card "דולג", toast "דילגתם על האימון" + "ביטול"
  (`home-skipped-undo-light/dark.png`); tap "ביטול" -> row `planned`, card offers "התחילו"/"דלגו" again
  (`home-after-undo-light/dark.png`). Screens opened and checked by eye.

## Files touched
- `src/services/coach/scheduleService.ts` (reconcile core + queueing, `undoScheduleSkip`)
- `src/services/offlineQueue.ts` (`schedule:reconcile` type + replay case only)
- `src/components/workout/hooks/useWorkoutSave.ts` (passes `completedAt: session.endTime`)
- `src/components/dashboard/TodaysWorkoutCard.tsx` (undo toast + handler)
- `src/services/coach/__tests__/scheduleReconcileQueue.test.ts` (new)
- `src/services/coach/__tests__/scheduleService.test.ts`, `src/components/dashboard/TodaysWorkoutCard.test.tsx`,
  `src/components/workout/WorkoutSummary.test.tsx` (extended)
- No migration (not needed). No file outside the ownership list. Browser scripts under `visual-qa/b50/T-166/` (gitignored).

## Commands and real results
- `npx vitest run` on my 9 suites + 8 neighbouring suites that load the changed modules (dataSyncFixes,
  syncEngine, guestAdoption, syncReliability, coachAnalytics.weekAdherence, commandCenterSignals,
  invitePeek, Dashboard.coachFocus): **17 files, 212 tests passed**.
- `npx tsc --noEmit`: **0 errors in my files**. The tree has 1 error, not mine:
  `src/components/workout/hooks/__tests__/useProgressionSuggestion.test.tsx(263,16)` TS2322.
- `npx biome check <my 8 files>`: clean (after `biome check --write` on those files only).
- `npx playwright test --config visual-qa/b50/T-166/pw.config.ts` on 3166: 2 passed (see Browser check).
- `e2e/trainee-walk.spec.ts "--project=Desktop Chrome"` on 3166 (`TRAINEE_WALK_OUT=visual-qa/b50/T-166/trainee-walk`,
  so T-162's evidence folder was not wiped): **7 passed (41.9 s)**.

## Not verified
- A real phone in airplane mode. The browser check cut Supabase traffic only (the dev server must keep
  serving lazy chunks); `navigator.onLine = false` is covered by unit tests, not the browser.
- The undo toast on a real device over the bottom nav / safe area (seen only at 390x844 in Chromium).
- Hebrew copy was not run past the `hebrew-content-writer` skill (not reachable from this agent).

## Needs from others / follow-ups (ranked)
1. Lead/Amit decision: the three small summary tiles roll up from 0 for ~1.8 s while the header already
   shows the totals (`summary-early-light.png`). If that second matters, stop the count-up on those tiles
   in `src/components/workout/components/StatsGrid.tsx` (hero keeps it). Not done: design call.
2. `loadComparison` in `WorkoutSummary.tsx` re-derives the previous session's sets/volume with its own
   filter; switch it to `computeSessionStats(prev, { excludeWarmup: true })` so every number on the
   summary uses one rule. Same numbers today for every session this app builds.
3. The reconcile chunk is loaded by `import()` after the save. Started from home it is already loaded
   (`TodaysWorkoutCard` imports it); a cold offline start elsewhere relies on the service-worker precache.

Status: DONE (all three units; unit 3 = root cause + regression test, no production change).
