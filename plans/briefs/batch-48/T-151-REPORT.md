# T-151 report: first workouts for home, dumbbells and bodyweight

Status: DONE. Every Build item is implemented and verified (about 65 minutes).

## 1. What changed, in plain words

- **Before:** anyone who said they train at home or with bodyweight got the "בטן + ליבה" (abs) day as
  their first workout. That day contains a cable crunch, a hanging leg raise and a back-extension bench.
  **After:** each equipment answer gets its own whole-body day:
  - bench and dumbbells at home: "גוף מלא עם ספסל א׳ / ב׳", 40 min each;
  - a pair of dumbbells, no bench: "גוף מלא עם משקולות א׳ / ב׳", 40 min each;
  - nothing at all: "גוף מלא במשקל גוף א׳ / ב׳", 37 min each. These start on steps a beginner can do:
    push-ups with the hands on a table, a split squat instead of a pistol squat, a row under a sturdy
    table, and timed holds (wall sit, plank, side plank).

  Days A and B have the same estimated length, so the first workout is always day A. Gym users get the
  same first workout as before.
- **Before:** an existing user never received a new built-in template. A user who deleted every built-in
  (and kept a template of their own) got all of them back. Two screens loading at the same moment
  inserted every template twice. **After:** new templates reach each library once. A deleted or renamed
  template stays gone, including when all six home days are deleted. Two loads at the same moment
  insert once.
- **Before:** yoga, pilates, boxing, padel and the other new sports could be logged from /cardio, but they
  could not be added as an exercise inside a workout. **After:** all 15 are in the exercise library under
  their exact `catalogName`. Inside a workout they ask for time and effort, not kg × reps.
- **Added to the catalog:** 6 beginner exercises the home days need: incline push-up, bodyweight squat,
  split squat ("מכרע סטטי"), dumbbell floor press, table row, superman. The catalog went from 324 to
  345 exercises.

## 2. Files touched

- `src/data/builtInWorkoutTemplates.ts`:
  - :28: the original 5 templates are now release `original`;
  - :308: `row()` helper;
  - :331: the 6 new templates;
  - :445: `getBuiltInWorkoutTemplateReleases()`;
  - :450: `getBuiltInWorkoutTemplates()`, now the flat list of all releases.
- `src/data/exercises/homeBasics.ts` (new): the 6 beginner exercises.
- `src/data/exercises/sports.ts` (new): the 15 sports.
- `src/data/exercises/index.ts`:21, :28, :46-69: the two new modules are appended to
  `LIBRARY_EXPANSION_2026_10`.
- `src/services/trainingProfile.ts`:
  - :169: `TEMPLATE_FIT` gets the 6 new entries, and the core day becomes gym-only;
  - :271: in `pickFirstWorkout`, a skipped equipment question keeps the gym pool. Without this, a
    45-minute user who skipped "where do you train" would get the bench day, because its 40 minutes
    score closer than the gym full body's 50.
- `src/services/dataService.ts`:7, :36-117: `initializeBuiltInWorkoutTemplates()` now works per release,
  keeps a record of the releases already offered, and runs one shared pass for concurrent calls.
- Tests:
  - `src/data/__tests__/builtInWorkoutTemplates.test.ts` (new, 8 tests);
  - `src/services/__tests__/builtInTemplateSeeding.test.ts` (new, 9 tests);
  - `src/services/__tests__/trainingProfile.test.ts`: 1 test updated (home and bodyweight now pick the
    new A day, not the core day) and 3 added.

## 3. Commands run and real results

- **Today's seeding behaviour, proven.** I ran the new seeding test against HEAD's `dataService.ts`
  through temporary copies, which the same command then deleted ("temp files left: False").
  3 of 9 tests failed:
  - a library holding the 5 originals did not receive the new release;
  - deleting every built-in while keeping one of your own brought them all back;
  - two concurrent first loads produced 22 rows instead of 11.

  Deleting or renaming a single built-in was already safe.
- **Fix, same scheme as T-143's exerciseDb seeder:**
  - a release with any of its names still in the library counts as delivered;
  - a record of releases already offered (`localStorage['builtin_template_releases_v1']`) is also needed,
    because a 6-template release can be deleted entirely, which leaves no name behind;
  - a library with no template row at all (new device, sign-out wipe or "delete my data") is treated as
    fresh;
  - concurrent calls share one in-flight pass.
- `npx vitest run` on the 14 test files for code I touched (catalogQuality, builtInExercises,
  searchAliases, sports, builtInWorkoutTemplates, trainingProfile, builtInTemplateSeeding,
  exerciseDbSeeding, templateDb, firstWorkout, onboardingFlow.completion, onboardingFlow.logic,
  useTemplates, no-emoji): **14 files, 127 tests passed**.
- `npx biome check` on my 9 files: "Checked 9 files. No fixes applied." (An earlier `--write` run had
  reformatted 2 of them.)
- `npx tsc --noEmit`: **0 errors in my files.** The one error is in
  `src/pages/settings/sections/__tests__/ProfileEditSection.nameSync.test.tsx:43` (`.at`, TS2550),
  which is not mine.
- **Browser walk** on port 3151, bounded (4 s per action, 180 s cap, `WaitForExit(200000)`), server
  stopped in the same command, port confirmed closed. Screenshots and logs are in `visual-qa/b48/T-151/`.
  - "בבית, עם משקולות": card "גוף מלא עם משקולות א׳ · 7 תרגילים · כ־40 דק׳". "התחילו עכשיו" opened
    `/workout/<stored id>` at "סקוואט גביע", set 1 of 3, 10 reps, exercise 1/7, next "Dumbbell Floor Press".
  - "משקל גוף בלבד": card "גוף מלא במשקל גוף א׳ · 7 תרגילים · כ־37 דק׳". The workout opened at
    "סקוואט משקל גוף", 15 reps, exercise 1/7. The exercise list shows all 7 exercises. The wall sit (5/7)
    opens as a 0:30 hold.
  - I opened the card in light and dark, the opened workout in light, and the wall sit in dark. Both
    themes read correctly.

## 4. What I could NOT verify

- The bench pair (`home_full`) cannot be reached from onboarding. `EquipmentStep.tsx` offers only gym,
  "בבית, עם משקולות" (`home_minimal`) and bodyweight. The pair is wired and unit-tested, but I did not
  walk it in the browser.
- I did not test how seeding interacts with cloud sync, and I did not run anything on a real Android or
  iPhone.
- "Goal sets the rep range" is not done. The templates are fixed lists, so every goal gets 10-15 reps.
  Making the reps follow the goal would mean changing reps when the template is copied or started,
  which is outside my files.

## 5. Needs from others / follow-ups, ranked

1. `src/pages/onboarding/firstWorkout.ts` (lead or T-155). `resolveStoredTemplateId` seeds only when
   the library has 0 rows. A returning user who re-runs onboarding, answers home or bodyweight, and has
   not opened /templates since this update gets sent to home (`'/'`): the home days are not in their
   library yet. The seeder is now safe to call every time, so call it unconditionally. This changes the
   policy in `firstWorkout.test.ts` "does not top up a returning user library", which is why I did not
   do it myself.
2. Onboarding equipment step: consider a fourth answer, "בבית, עם משקולות וספסל" (`home_full`), so the
   bench pair is reachable. The current "בבית, עם משקולות" text says "אולי ספסל". Its templates
   assume no bench, which is the safe reading.
3. `src/components/workout/components/ExerciseList.tsx`: long bilingual names push a row's buttons off
   the start edge. Rows 1-2 in `bodyweight-04-exercise-list-light.png` show it. The live header also cuts
   the Latin half ("…yweight Squat"). This is existing layout; long names such as
   "שכיבות סמיכה בשיפוע חיובי | Incline Push-Up" just make it visible.
4. `src/services/userScopedLocalData.ts`: add `builtin_template_releases_v1` to `localStorageKeys`.
   After that, the "a library with no rows is fresh" rule could be dropped. A user who deletes every
   template, their own included, would then stop getting the starters back.
5. The 21 new catalog entries went into the `2026-10-library` release. That release is not on
   master, and the test freezes only the three older releases. A phone that already ran batch-47 code
   will NOT receive them. If batch 47 is installed on a phone that matters, move them into a new
   release in `src/data/builtInExercises.ts` RELEASES and update `catalogQuality.test.ts`
   (`latest?.id`).
6. `graphify update .` was not run, because COMMON forbids repo-wide rewrites.

**Risks the tests do not cover:**
- A signed-in user on a new device: if seeding runs before the first cloud pull, the pull then adds the
  cloud copies. That gives duplicate names. The problem already existed for the original 5; it now
  involves 11 rows.
- Existing signed-in users will have 6 new template rows written to the cloud the next time /templates
  opens.
- An old library where the user had already deleted all 5 originals and kept their own template: the
  originals come back once. The old code did this on every load; from then on, the record stops it.
