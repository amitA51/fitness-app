# T-152 report: coach roster adherence buckets

Status: DONE. The Build list is implemented and verified with unit and component tests, plus fixture
screenshots. The real signed-in screenshots wait for T-153's harness (listed in section 4).

## 1. What changed, before -> after

- **Before:** the "המתאמנים שלי" roster showed each trainee's last activity date and a status chip
  (פעיל / בסיכון / לא פעיל / חדש) that came only from days since the last workout. It had no
  adherence % and no summary.
- **After:** three count chips sit on top of the roster: **בסדר / צריך תשומת לב / בסיכון**. Tapping
  a chip filters the list to that group, and tapping it again clears the filter. By default the list
  shows at-risk trainees first, then needs-attention, then on-track. Each row shows one number, the
  share of planned workouts done in the last 30 days (for example `77%`, or `—` when nothing was
  planned), and one line with the reason, for example "10 מתוך 13 אימונים בחודש",
  "ללא אימון 16 ימים" or "התוכנית נגמרת בעוד 4 ימים". A small dot marks the group: filled for at
  risk, ring for needs attention, none for on track. The search, the tags, the three sorts, the
  paused section and select mode work as before.

### Data finding (brief item 3): the trainee app never marks a planned workout done
- `src/services/workoutSessionBuilder.ts:104` builds every session with `templateId: null`.
- `src/components/workout/hooks/useWorkoutSave.ts:254` passes that null to
  `reconcileScheduleOnSessionSave`, which returns at `src/services/coach/scheduleService.ts:499`
  (`if (!session.templateId) return;`). The comment at `useWorkoutSave.ts:272` already says the
  builder's templateId is always null. The program reconcile below it works around this; the
  schedule reconcile does not.
- So `workout_schedule.status` becomes `done` only when the coach taps "סימון כבוצע"
  (`ScheduleCalendar.tsx:326`). The trainee can only write `skipped` (`TodaysWorkoutCard.tsx:309`).
  An adherence based on `status` alone would read about 0% for every trainee with a schedule.
- **Rule used:** a planned workout counts as done when (1) its row is `done`, or (2) the trainee
  logged a session that day, or (3) the trainee logged a session on another day of the same
  Sunday-Saturday week that no other planned workout already used. One session fills at most one
  planned workout. A `skipped` workout followed by a make-up session in the same week counts as done.
- RLS: policy `ws_coach_all` (`is_coach_of(user_id)`) already lets the coach read these rows. No
  migration needed.

### Bucket rules as built
- **בסיכון:** 14+ days without a workout, OR 30-day adherence under 60%, OR the 7-day rate is 20+
  points under the 30-day rate, OR the program's last planned day is 0-7 days away with nothing
  planned after it.
- **צריך תשומת לב:** 7-13 days without a workout, OR 30-day adherence 60-79%, OR a planned workout
  missed in the last 7 days.
- **בסדר:** everything else. A trainee with no schedule has adherence `null` (shown as `—`, never
  0%) and is judged by days without a workout only. A trainee who never trained is judged by days
  since the coach link started ("ללא אימון 15 ימים מאז ההצטרפות").
- The first rule that matches supplies the reason, in the order listed above.
- Both windows end yesterday. Today's workout cannot be missed yet, so the 7-day window is the same
  one the existing "missed this week" signal uses.
- Thresholds compare the rounded % that the row shows, so a row reading 60% never lands in "at risk".
- Days without a workout are calendar days. Monday evening to Wednesday is 2, so "אתמול" and
  "לפני יומיים" match the day the coach has in mind.
- The program end date is the last planned day among rows that carry an `assignment_id` (rows
  placed by the program builder).
- **Two guards I added beyond the brief** (lead: delete them if you disagree):
  - `MIN_DUE_FOR_RATE = 3`: the 30-day % rules apply only once 3 planned workouts have passed.
    Without it, missing the first workout of a new program means 0%, which would read "at risk"
    on day 2. That trainee still shows as needs-attention through the missed-this-week rule.
  - `DROP_MIN_MISSED = 2`: the 20-point drop rule needs 2 misses in the last 7 days. At 2-3
    planned workouts a week, one miss already drops the weekly rate by 33-50 points (2/3 = 67%
    against a 30-day 92%). Without the guard, a single miss would move a good trainee to "at risk".
- The "missed this week" chip no longer appears on this page. The reason line now says it, and
  the chip's count (based on `status` only) would contradict the line. The unread, check-in and
  today chips stay. CoachHome is unchanged.

## 2. Files touched
- `src/services/coach/coachAnalytics.ts`:
  - `:19`: imports `requireClient`.
  - `:370-806`: new rules and constants, plus `matchScheduledWorkouts` `:471`,
    `computeAdherence` `:533`, `programEndDate`, `programEndsInDays`, `classifyStanding` `:622`,
    `computeRosterStanding` `:654`, `bucketRank`, `rosterBucketMeta` `:702`.
  - `getClientsScheduleSince` `:733`: one paged `workout_schedule` read; throws on error.
  - `getClientsRoster` `:779`: one activity read plus one schedule read for the whole roster.
- `src/pages/coach/rosterPrimitives.tsx`:
  - `RosterRow` `:570` takes an optional `standing` prop and then shows one number plus one reason.
    Without the prop the row is unchanged.
  - New `RosterBucketChips` `:697`.
- `src/pages/coach/CoachClients.tsx`:
  - `:50` loads `getClientsRoster`.
  - `:127` counts the chips.
  - `:176` puts the group first in the default sort.
  - `:250` renders the chips.
  - `:365` passes `standing` and drops `missed`.
  - The bucket filter is part of `hasFilter` and `clearFilter`.
- `src/services/coach/__tests__/coachAnalytics.standing.test.ts` (new, 40 tests).
- `src/pages/coach/__tests__/CoachClients.t152.test.tsx` (new, 6 tests).
- `src/pages/coach/__tests__/CoachClients.t146.test.tsx`: mocks the new loader and gives the
  fixtures a `standing`. The missed-this-week test still checks the same text, which now comes from
  the reason line.
- Not source: `visual-qa/b48/T-152/roster-{light,dark}.png`,
  `roster-filter-at-risk-{light,dark}.png` and `log.txt`. The throwaway harness used for them was
  deleted.

## 3. Commands run, real results
- `npx vitest run` on 11 files: my 3 test files plus `coachAnalytics.test.ts`,
  `coachAnalytics.cardio.test.ts`, `coachAnalytics.weekAdherence.test.ts`, `rosterFixes.t146.test.ts`,
  `services/__tests__/coachAnalytics.test.ts`, `clientTrends.test.ts`, `no-emoji.test.ts` and
  `no-bare-origin-links.test.ts`. Result: **11 files, 117 tests passed**. I re-ran it on the final
  tree after formatting.
- `npx biome check <my 6 files>`: clean. The write tool had saved `coachAnalytics.ts` with CRLF line
  endings. `npx biome check --write` on my files restored LF, and `git diff` shows only my lines.
- `npx tsc --noEmit`: **0 errors in my files**. The remaining errors are all in
  `src/services/health/healthMapping.ts` and its two tests, which another worker is editing.
- Browser check on port 3152. I ran `npx vite --port 3152 --strictPort --host 127.0.0.1` with a
  bounded Playwright script (4 s per action, 180 s cap, `WaitForExit(200000)`) against a fixture
  harness that used the real components and tokens, then stopped the server in the same command.
  - All chips measure 111x60, message buttons 44x44, profile buttons 64x44. No horizontal overflow
    at 390px.
  - I opened all 4 screenshots myself. In light and dark mode, the RTL order reads בסדר / צריך
    תשומת לב / בסיכון from right to left. The numbers render as LTR (`54%`), the selected chip
    reads clearly in both themes, and a Latin name ("Michal Levi") lays out correctly.

## 4. What I could NOT verify, and why
- The real signed-in page with live data. That needs a signed-in coach, and T-153 is building that
  harness. My screenshots show the components on fixtures, outside the `CoachPage` chrome.
- Live Supabase facts: that the coach's RLS read of `workout_schedule` returns rows, that
  `assignment_id` is filled on real program rows, and that the server row cap is the default 1000.
  The paging assumes 1000; a lower cap would end the page loop early.
- Screen-reader output. Tests confirm the sr-only text "בסיכון, 38% מהאימונים בחודש:" comes before
  the reason, but I did not listen to it.
- **Screenshots for the lead to take once T-153's harness exists** (`/coach/clients`, 390x844, light
  and dark):
  1. The roster with at least one trainee in each group.
  2. The at-risk chip selected.
  3. A bucket chip plus a tag chip, showing the "X/Y תואמים" bar.
  4. Select mode (bulk reminder) with the chips.
  5. The paused section below a bucketed roster.
  6. A trainee with no schedule (`—`).
  7. A coach with zero trainees (chips hidden, empty state).
  8. `/coach` (CoachHome), to confirm it did not change.

## 5. Needs from others / follow-ups, ranked
1. **`src/components/workout/hooks/useWorkoutSave.ts:254`** (workout owner): pass
   `templateId ?? session.templateId ?? null`, as the program reconcile at `:274` already does.
   That is the real reason planned workouts never become `done` or get a `session_id`. My matching
   rule still covers rows saved before the fix.
2. **CoachHome's "missed this week" chip** (`getWeekScheduleByClient`, `scheduleService.ts`)
   counts by `status` only, so it overcounts for the same reason. Item 1 fixes it going forward.
3. **`getClientsActivity` (`coachApi.ts:81`, T-153's area)** has no date filter and no paging. It
   reads every session ever for every client in one request, capped at 1000 rows (newest first).
   On a big roster the 30-day window could be cut short. Add `gte start_time` (36 days back) and
   paging.
4. Move `getClientsScheduleSince` into `scheduleService.ts`. It lives in `coachAnalytics.ts` only
   because that file was read-only for me.
5. Product decision: a program that already ended with nothing planned after it is not flagged.
   The brief said "within 7 days", so I flagged only 0-7 days ahead.
6. Minor: `useRosterSignals` still sends the `getWeekScheduleByClient` query on this page,
   although the result is unused here. The hook is shared with CoachHome, so I left it alone.

Risks the tests do not cover:
- Dates are computed in the coach's timezone. A coach and trainee in different timezones could
  shift a session by one day.
- `getClientsActivity` does not read the session `status`, so any synced session counts as a
  workout.
- CoachHome's "ללא אימון N ימים" counts 24-hour periods while the roster counts calendar days, so
  the two screens can differ by 1.
