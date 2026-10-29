# T-159 report: coach data that stays right as rosters grow

Status: DONE (04:40 to 05:06). All six findings are handled. Items 2 and 4 rest on a premise that
turned out to be partly wrong; see "Findings before coding".

## Findings before coding (checked in the code, not assumed)
- **Brief item 2's premise is partly wrong.** CoachHome shows NO "missed this week" chip.
  `AttentionRowWithSignals` (`CoachHome.tsx`) never passes `missed` to `RowSignalChips`, and no
  screen reads `signals.missedThisWeek` (I grepped `src/`; CoachHome at HEAD..HEAD~3 never mentions
  `missed`). CoachClients dropped the chip in T-152. So both pages fetch `getWeekScheduleByClient`
  and neither displays it, which makes item 4 wider than the brief says.
- The schedule numbers CoachHome DOES show had the same status-only bug: "מתוכננים להיום" /
  "כבר התאמנו" and the per-row "התאמן" / "מתאמן היום" chips, all from
  `getScheduledTodayByClient`. Since the trainee's save never marks a row done (T-152 §1),
  "כבר התאמנו" stayed at 0 after trainees trained.
- **Session statuses (item 6).** The trainee app writes `'completed'` in
  `workoutSessionBuilder.ts:103`, `utils/cardio/session.ts:306` and `WorkoutSummary.tsx:431`.
  Coach-logged sessions (`createClientSession`) write no status but always an `end_time`
  (`EditSessionSheet.tsx:258`). No production code writes `'cancelled'`, though the type allows
  `active | completed | cancelled`. I used the rule `toCanonicalSession` already applies: a
  session counts when `status = 'completed'`, or when it has no status but has an end time.

## 1. What changed, before -> after (plain words)
- **Big rosters no longer lose old trainees' data.** Before, the roster asked for every workout
  any trainee ever logged, in one request the server cuts at 1,000 rows. With about 20 trainees at
  4 workouts a week, that covers only about 3 months, and anything older was silently cut off.
  After, it asks only for the last 36 days, page by page, so nothing is cut. A trainee with no
  workout in those 36 days gets one small extra lookup for their last workout, so someone who
  stopped 60 days ago still reads "ללא אימון 60 ימים", not "never trained".
- **Only finished workouts count.** Before, a workout that was still in progress or cancelled
  counted as training. After, only finished ones count.
- **"כבר התאמנו" and "התאמן" on the coach home tell the truth.** Before, they counted only rows the
  coach had marked done by hand, so they read 0 even after trainees trained. After, today's planned
  workout counts as done when its row is marked done, or the roster's rule says it is done and the
  trainee logged a workout today. The "missed this week" count (`getWeekScheduleByClient`) uses
  exactly the roster's rule, so its numbers always equal the roster's 7-day numbers.
- **Both screens count days the same way.** Before, the coach home counted 24-hour periods and the
  roster counted calendar days. A workout at 21:00 three days ago could read "2 days" on one screen
  and "3 days" on the other, depending on the hour. After, both count calendar days, and the home
  screen's "צריך תשומת לב" (7+ days) and "בסיכון" (14+ days) use the roster's thresholds.
- **One deliberate exception (product note).** On the roster, a workout done early in the week
  makes up for a later planned day. On the coach home's TODAY numbers I did not let that make-up
  count as "התאמן", because "כבר התאמנו" literally means "trained today". The weekly count still
  credits the make-up. A test covers this. If the lead wants the pure rule on today as well, it
  is a one-condition change in `getScheduledTodayByClient`.
- No visible Hebrew copy changed, and `CoachHome.tsx` needed no edit.

## 2. Files touched
- `src/services/coach/coachApi.ts`:
  - `getClientsActivity(ids, now)`: 36-day window, paged, completed-only. Appends the last workout
    for trainees idle past the window. The result shape is unchanged.
  - New exports: `getClientsCompletedSessionsSince` (the paged read), `COMPLETED_SESSION_FILTER`,
    `ACTIVITY_WINDOW_DAYS`, and the `ClientActivity` type.
- `src/services/coach/scheduleService.ts`:
  - `getClientsScheduleSince` moved here unchanged (item 3).
  - `getScheduledTodayByClient` and `getWeekScheduleByClient` moved OUT to coachAnalytics: they now
    need the matching rule, and importing it here would close an import cycle.
  - The `TodayScheduleCount` / `WeekScheduleCount` types stay here.
- `src/services/coach/coachAnalytics.ts`:
  - The two readers above, rebuilt on `matchScheduledWorkouts` (one rule), with the same names,
    signatures and return shapes, exported from the same barrel. So `useRosterSignals` needed no
    change.
  - `computeClientAnalytics`: counts calendar days, uses the 7/14-day thresholds, and ignores a
    session stamped after now (the roster already does).
  - `getClientsOverview` / `getClientsRoster` pass `now` to the activity read.
- Tests:
  - New `src/services/coach/__tests__/coachDataReliability.t159.test.ts` (15 tests).
  - New `src/services/coach/__tests__/fakeCoachDb.ts`: an in-memory stand-in for the database
    that really applies the filters (`in/is/gte/lt/eq/or`, order, range, limit). It is not a test
    file itself.
  - `src/services/coach/__tests__/coachApiReaders.test.ts`: the mock gained `lt/or/range`.
  - `src/services/coach/__tests__/commandCenterSignals.test.ts` and
    `src/services/coach/__tests__/rosterFixes.t146.test.ts`: I removed ONLY the old status-only
    blocks for the two moved readers (their new tests are in the t159 file) and left the
    check-in, message and invite tests untouched.
- Not source: `visual-qa/b49/T-159/` (`run-walk.ps1`, `walk.log`, vite logs,
  `coach-home-{light,dark}.png`, `clients-{light,dark}.png`, `t159.diff`).

## 3. Commands run and real results
- `npx vitest run` on 14 files: the t159 test, `coachApiReaders`, `commandCenterSignals`,
  `rosterFixes.t146`, `coachAnalytics.standing`, `coachAnalytics` (both copies),
  `coachAnalytics.weekAdherence`, `coachAnalytics.cardio`, `scheduleService`,
  `CoachClients.t146`, `CoachClients.t152`, `no-emoji` and `no-bare-origin-links`.
  Result: **14 files, 142 tests passed**, on the final tree.
- What the brief asked to be proven, and where:
  - The 1,500-row fixture (30 trainees x 50 daily workouts): the read keeps exactly the 37 days in
    the window for each trainee across 2 pages (`range 0-999`, `1000-1999`). Every trainee's
    7-day count and 4 weekly volumes read whole. A trainee who stopped 60 days ago reads 60 days
    and "ללא אימון 60 ימים".
  - Completed-only: in-progress, cancelled, deleted and no-status-without-end rows are excluded.
  - One shared done-rule test: `getWeekScheduleByClient` equals the roster's `adherence7`
    (planned = due, done = completed, missed = due - completed) for the same data.
  - Calendar-day boundary: a workout at 23:59 reads "yesterday" at 00:01 on both screens. 7 and 14
    calendar days give the same label on both screens, even when less than 7 x 24 hours passed.
  - Home vs roster on the **e2e fixture trainees** (`buildCoachFixtures`) at 00:30, 12:00 and
    23:30. For every trainee: the same day count, the same label for the trainees the home screen
    lists, the same missed count, and the same "needs attention" headcount. A guard fails the test
    if no day counts were compared.
- **I checked that the agreement test is not vacuous.** I temporarily restored the old 24-hour
  count: 6 of 14 tests failed, including the fixture comparison at 00:30 (it passes at 12:00 and
  23:30, as this hour-dependent bug predicts). Then I reverted it; a grep for the marker finds 0
  matches.
- `npx tsc --noEmit`: exit 0, **0 errors** (whole tree, on the final code).
- `npx biome check <my 8 files>`: clean after `--write` on those files only.
- **Coach walk** on port 3159 (`PW_SKIP_WEBSERVER=1`, 4 s per action from the spec,
  `--global-timeout=600000`, `WaitForExit(660000)` + kill, server stopped in `finally`):
  **15 passed** (1.0 min). I re-ran it after the last code change: **15 passed** (54.8 s). Port 3159
  is free afterwards.
  - Harness log: 0 UNKNOWN / UNRESOLVED calls. The new reads go out as intended, for example
    `start_time=gte.<local midnight 36 days back>&or=(status.eq.completed,and(status.is.null,end_time.not.is.null))&order=start_time.desc,id.asc&offset=0&limit=1000`.
  - I opened the screenshots myself. Coach home and roster agree on every trainee: מיכל אברהם
    "ללא אימון 20 ימים" on both, אורי לוי "ללא אימון 10 ימים" on both, דנה כהן "אימון אחרון
    אתמול" on both. Home "דורשים תשומת לב 2" equals roster at-risk 1 + attention 1. "כבר התאמנו"
    now reads 0, which is correct: the one trainee planned for today last trained 2 days ago. Light
    and dark both read.

## 4. What I could NOT verify, and why
- **The live database.** I touched no live data, by the rules. Two assumptions:
  - The `workout_sessions.status` column is live (migration `20260728120000`). An older comment in
    `getClientSessions` says it "may not be live yet". The trainee app's own sync already writes it
    (`supabaseRowMappers.ts:166`) and reads it back (`supabaseSync.ts:152`), so if the column were
    missing, no session would reach the cloud at all. Still, if it is missing, the roster now shows
    an error state instead of data. **The lead should confirm it once in the dashboard.**
  - The server row cap is 1,000. The page loop stops on a short page, so a lower cap would end the
    loop early (same assumption as T-152's schedule read).
- Load cost on the live server. The roster read is lighter (36 days instead of all history, paged).
  The two home signals now make 2 reads each instead of 1 (schedule + sessions for 1-2 weeks).
  The trainees idle past the window add one 1-row read each.
- Screen-reader output: unchanged code path, not listened to.

## 5. Needs from others / follow-ups (ranked)
1. **T-158 (`src/pages/coach/rosterPrimitives.tsx`, `useRosterSignals`):** drop the
   `getWeekScheduleByClient(ids)` call and the `missedThisWeek` field. No screen displays it
   (CoachHome never did, and CoachClients stopped in T-152), and it now costs 2 reads on every
   roster and home load. The service cannot fix this itself: it cannot tell which page is
   calling. After that, the lead can delete `getWeekScheduleByClient` (its test is in the t159
   file).
2. **Decision for the lead:** the home "דורשים טיפול היום" list still picks trainees by days
   without a workout only, while the roster also flags low adherence (under 60% in the month), a
   sharp drop and a program ending. So a trainee who trains but skips most planned workouts is
   "בסיכון" on the roster and absent from the home list. The same holds for a trainee who joined
   14+ days ago and never trained. Closing this means the home list uses the roster buckets, and
   its rows (`AttentionRow`, T-158's file) show the roster's reason line. That is a visible change
   I did not make unasked.
3. `useWorkoutSave.ts:254` (T-152 follow-up 1, still open): pass the real templateId, so schedule
   rows actually get marked done and linked. My rule covers rows saved before that fix.
4. Minor: the `getClientSessions` comment in `coachApi.ts:39` ("status may not be live") now
   contradicts the trainee sync. I left it alone because it is outside the task.
