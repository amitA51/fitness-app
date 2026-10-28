# T-144 REPORT — every sport mode

Status: 2026-10-29 01:30 — Build items 1-4 done and unit-tested. The browser step was NOT completed (see 4).

## 1. What changed (before -> after)
- **Before:** a trainee could log only runs, walks, rides, swims, gym machines, rope, HIIT or "אירובי אחר".
  **After:** 15 more activities: יוגה, פילאטיס, מתיחות ומוביליטי, ריקוד וזומבה, קרוספיט ופונקציונלי,
  אגרוף ולחימה, פאדל, טניס, כדורגל, כדורסל, טיפוס, סאפ, קיאק, גלישה, סקי וסנובורד. Spinning is the
  existing "אופני כושר", so no new entry for it.
- **Picker:** before, `/cardio` showed every tile and the log form used a long dropdown. After, both show
  the user's 6 most-used activities (a new user gets ריצה, הליכה, הליכון, אופני כושר, שחייה, יוגה), and
  "כל הפעילויות" opens 4 groups: ריצה והליכה / אופניים ומים / סטודיו וכוח / משחקים וספורט.
- **Log form:** the fields follow the activity. Duration is always asked. Distance is asked up front for a
  run, swim or ride; it sits under "פרטים נוספים" for SUP, kayak, ski, elliptical and the bike; it is
  never asked for yoga, padel, boxing or ball games. Effort, average heart rate and calories are in the
  form, and the calories box shows our estimate as grey text ("השאירו ריק ונשתמש בהערכה"). Max heart rate,
  incline (treadmill only) and climb (run, hike, ride only) moved behind "פרטים נוספים".
- **Calories:** each new sport has a MET value from the Compendium of Physical Activities 2024, scaled by
  the effort picked. Each code number is in a comment in `src/utils/cardio/math.ts`. Padel has no
  Compendium code, so it uses paddleball and tennis doubles, and the comment says so.
- **No "0 ק״מ" garbage:** a sport without distance never stores, shows or sums a distance, even when a
  watch or Strava sends one. Its lines show the time alone, and it has no pace.
- **Weekly totals:** the `/cardio` header shows minutes always and km only when a distance sport added
  some. On Progress › cardio, a runner still gets running km. Anyone with a non-distance sport in the
  mix gets a "דקות פעילות בשבוע" chart. The 30-day card now lists each sport by name and icon, where it
  used to lump them as "מכשירים ואחר".
- **Strava:** before, Yoga and other sports were skipped on import. Now Yoga, Pilates, Crossfit, Dance,
  Tennis, Padel, Soccer, Basketball, RockClimbing, StandUpPaddling, Surfing, Kayaking, AlpineSki and
  Snowboard import, and the rest go to their nearest match: Badminton, Pickleball, Squash and Racquetball
  to padel, TableTennis to tennis, Volleyball to basketball, Windsurf and Kitesurf to surf, Canoeing to
  kayak, BackcountrySki and NordicSki to ski. Strength and the generic "Workout" are still skipped.
- **AI coach context:** a recent effort in the "other" group is named by its sport ("יוגה"), not "אירובי אחר".

## 2. Files touched
- `src/types/index.ts` — ONE edit: 15 members added to the `CardioActivity` union (no other line).
- `src/utils/cardio/activities.ts` — config rows, `distance` mode, 4 groups + `CARDIO_GROUPS`,
  `DEFAULT_TOP_ACTIVITIES`, `mostUsedActivities()`.
- `src/utils/cardio/math.ts` — MET per sport with Compendium codes; the switch is now exhaustive (`never`).
- `src/utils/cardio/session.ts` — no distance stored or read for no-distance sports.
- `src/utils/cardio/format.ts` — `cardioDistance` returns null for them.
- `src/utils/cardio/stats.ts` — `totalsByActivity`, `loggedActivities`.
- `src/services/strava/stravaMapping.ts` — mapping table only.
- `src/services/ai/cardioContext.ts` — activity label for "other" efforts (+ `activity` on RecentEffort).
- `src/pages/cardio/components/ActivityPicker.tsx` (NEW), `src/pages/cardio/components/CardioEntryForm.tsx`,
  `src/pages/cardio/CardioLogPage.tsx`, `src/pages/cardio/CardioPage.tsx`, `src/pages/cardio/cardio.css`.
- `src/pages/progress/tabs/CardioSection.tsx`, `src/pages/progress/tabs/cardio/OtherCardioCard.tsx`.
- **Outside my list, forced:** `src/components/cardio/ActivityIcon.tsx` is `Record<CardioActivity, LucideIcon>`,
  so tsc fails until it has the 15 new keys. Only the icon map and its import list changed.
- Tests: `src/utils/cardio/__tests__/sports.test.ts` (NEW),
  `src/pages/cardio/components/__tests__/CardioEntryForm.test.tsx` (NEW),
  `src/pages/progress/tabs/__tests__/CardioSection.sports.test.tsx` (NEW),
  `src/services/strava/__tests__/stravaMapping.test.ts` (edited: the old "Yoga is skipped" assertion is
  reversed by this brief; it became a mapping test for 16 Strava types, plus a padel import with no distance).

## 3. Commands and real results
- `npx vitest run src/utils/cardio src/services/strava src/services/ai/__tests__/cardioContext.test.ts
  src/pages/cardio src/pages/progress/tabs/__tests__/CardioSection.sports.test.tsx`
  -> **15 files, 188 tests passed** (re-run 01:28 on the current tree).
- Neighbours that read cardio data: `npx vitest run src/pages/coach/client/__tests__
  src/services/coach/__tests__/coachAnalytics.cardio.test.ts src/pages/workout-detail
  src/components/workout/history` -> **7 files, 77 tests passed**.
- `npx biome check <my 20 files>` -> clean ("Checked 20 files ... No fixes applied").
- `npx tsc --noEmit` (full) stopped on other workers' parse errors (`src/services/trainingProfile.ts`, then
  `src/components/dashboard/WeekHero.tsx`), which hide semantic errors. I ran a scoped typecheck (scratch
  tsconfig extending the repo's, covering the 94 files that touch cardio types, plus their imports):
  **0 errors in my files**. It also showed 3 errors in `src/components/workout/active/useWorkoutEffects.ts`
  (T-145, mid-edit) and jest-dom matcher noise caused only by the partial config.

## 4. What I could NOT verify
- **Browser step not completed.** Two scripted runs on port 3144 hung. A full-screen bottom sheet
  (`fixed inset-0 flex items-end`, most likely the welcome guide) intercepted every click, and Playwright
  kept retrying without a timeout cap. The lead killed both runs. I set none of the guidance flags and
  gave no click a timeout, which was my mistake. So there are **no screenshots** in `visual-qa/b47/T-144/`,
  and the look in light and dark at 390x844 is unchecked. The lead will photograph the screens.
  Vite on 3144 is stopped (0 listeners), and one leftover headless chrome of mine was killed.
- Tile text length is unchecked on screen. "קרוספיט ופונקציונלי" and "מתיחות ומוביליטי" may wrap to
  two lines in a 3-column tile.

## 5. Needs from others / follow-ups (ranked)
1. Lead: confirm the forced edit to `src/components/cardio/ActivityIcon.tsx`.
2. T-143 (`src/data/**`): there are no catalog exercises for the new sports, so they can be logged from
   `/cardio`, but they cannot be added as a cardio exercise inside a gym workout. Catalog names to use, if
   wanted, are each activity's `catalogName` in `activities.ts`, e.g. 'יוגה | Yoga'.
3. The screen name "ריצה ואירובי" (`src/appPathMeta.ts`, `src/AppRouter.tsx`, `src/pages/Dashboard.tsx`,
   the `/cardio` header) now undersells the screen. Something like "אירובי וספורט" would fit; it is a
   cross-owner rename.
4. The in-workout cardio inputs (`src/components/workout/components/CardioSetInputs.tsx`, T-145) still read
   `distanceMatters`. They work, but they would show an optional distance for a no-distance sport if one
   is ever added to a workout. Switch them to `config.distance`.
5. Not built on purpose: a manual splits editor (the form never had one), and a 10-button RPE row. The
   5 plain-word effort chips already store RPE 2/4/6/8/10 on the 1-10 scale, and 10 buttons do not fit
   one row at 44px each on a 390px screen.
