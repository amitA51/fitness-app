# T-164 report: coach-prescribed weight per exercise

Status: DONE (Verify section met). Written incrementally; final summary at the end.

## Unit 1: code reading (done)
- `ProgramBuilder.buildTemplate` writes `targetWeight: null` and `sets[i].weight: 0` for every row.
- Runner `useWorkoutEffects.loadTemplate` builds every set with `weight: 0`, never reads
  `targetWeight` or `ex.sets[i].weight`.
- `ExerciseSelector.handleTemplateSelect` ALREADY copies `ex.sets[i].weight`, but ignores
  `targetWeight`. So the two start paths disagreed before this task.
- Completion gates (verified in code, not assumed):
  - live tallies: `WorkoutProvider` derived stats count `completedAt` only, warmups skipped;
  - saved session + volume: `services/workoutSessionBuilder.ts` keeps only sets with `completedAt`;
  - PRs: computed from the saved session (completed sets only);
  - finish-dialog numbers: `computeSessionStats` (completed only) and `derived.totalVolume`.
- Who writes `targetWeight > 0` today: nobody in app code (built-ins, the template editor,
  "save as template", program catalog all write `null`). So after this task a template exercise
  with `targetWeight > 0` means an explicit coach prescription from ProgramBuilder.
- Trainee side has no other coach marker: the server's `updated_by` is not carried into the local
  template, and the runner has no assignment context.
- `usePlanPreviousData` only feeds the pre-workout planning table, which receives exercises picked
  from the library (no template, no prescription). No interaction, so no change there.
- ProgramBuilder library templates (`coach_program_templates.days`) are stored as raw JSON, so an
  extra `weight` key round-trips without a migration.


## Units 2-7: code + unit tests (done)
- ProgramBuilder: optional "ק״ג" field per strength row (`inputMode="decimal"`, `dir="ltr"`, same
  Input as sets/reps). Blank or <= 0 = no prescription (`targetWeight: null`, set weight 0, exactly
  as before). Written into `targetWeight` and every `sets[i].weight`. Cardio rows: no kg field.
  Library save/load keeps the weight (JSON `days` column; local `LibraryTemplateRow` type).
  The row is now two lines (name + reorder/remove on top, the prescription under it). Reason:
  name + sets + reps + kg + three 44 px buttons on one line leaves the name field ~0 px wide at
  390 px (318 px usable inside the sheet and day card; the fixed parts alone were 315 px before kg).
- Runner (`useWorkoutEffects`): working sets open at the prescribed weight. Rule, exported as
  `prescribedSetWeight`: the set's own stored weight if > 0, else `targetWeight` if > 0, else 0.
  Warm-ups stay 0, cardio stays 0. The live exercise carries `targetWeight` when the template had
  an explicit one (`prescribedTargetWeight`).
- ExerciseSelector template tab: same helpers, so both start paths give the same numbers.
- Precedence (see section below), in `useProgressionSuggestion` (`prescribedWeight` input).
- Mark: ExerciseDisplay header shows a small "משקל מהמאמן" pill while the set on screen still
  holds the coach's untouched weight. Hidden on warm-ups, cardio, after the exercise is done, and
  as soon as the trainee changes the number.

## Precedence rule (and why)
1. What the trainee types or taps always wins. Every pre-filled number is editable.
2. The coach's prescription is the starting value of each working set.
3. The "last time" ghost value appears only on an EMPTY field, so it never covers the coach's
   number. The "אימון קודם" strip still shows as information.
4. The progression chip is hidden for an exercise with a coach prescription. Even a reps-only
   verdict carries the lifter's own history load, so one tap would quietly replace the coach's
   weight. The coach owns the load decision for a coach-assigned exercise; the chip comes back for
   exercises without a prescription.
5. Weights a template stored per set WITHOUT `targetWeight` (for example "save as template" /
   "חזרו על האימון" from a finished workout) also pre-fill now, but they do not count as a coach
   prescription: no mark, and the progression chip still shows.


## Unit 8: browser check (done)
- Runner, as a guest on port 3164 (`visual-qa/b50/T-164/shoot.cjs`): seeded a template in IndexedDB
  (Bench Press 3 × 8 with `targetWeight: 82.5` + per-set 82.5; Barbell Row 3 × 10 with no weight),
  opened `/workout/tpl-t164`, 390 x 844. Opened each image myself:
  - `set-coach-weight-light.png` / `-dark.png`: weight card 82.5 ק״ג, reps 8, "סט 1 מתוך 3",
    bottom bar "0/3 סט" (nothing counted), small "משקל מהמאמן" pill in the header. Readable in both
    themes. Script log: coach mark count 1, progression chip count 0.
  - `set-no-prescription-light.png`: Barbell Row opens at 0 ק״ג, 10 reps, no mark (as before).
- ProgramBuilder at 390 x 844: ran `e2e/coach-walk.spec.ts` against port 3164 with
  `COACH_WALK_OUT=visual-qa/b50/T-164/coach-walk`. `empty-program-builder-light.png` / `-dark.png`
  show the two-line row: name field full width with up/down/remove, then סטים 3 × חזרות 10 and an
  empty ק״ג field. Fits, readable in both themes.

## Before -> after (plain words)
- Before: a coach could only say "3 sets of 10". Every coach workout opened at 0 kg and the
  trainee had to guess the weight.
- After: the coach can type a weight (optional) next to sets and reps. The trainee's workout opens
  with that weight already in each working set, with a small "משקל מהמאמן" tag. Nothing counts as
  done, as volume or as a record until the trainee actually completes the set. Warm-ups and cardio
  stay at 0. Programs without a weight behave exactly as before.

## Files touched
- `src/pages/coach/ProgramBuilder.tsx` (weight field, two-line row, buildTemplate, library save/load)
- `src/components/workout/active/useWorkoutEffects.ts` (pre-fill + exported helpers)
- `src/components/workout/ExerciseSelector/index.tsx` (template tab uses the same helpers)
- `src/components/workout/hooks/useProgressionSuggestion.ts` (`prescribedWeight` input, chip yields)
- `src/components/workout/components/ExerciseDisplay.tsx` (the mark; also passes
  `prescribedWeight: exercise.targetWeight` to the progression hook, one line, needed for the rule)
- New tests: `src/components/workout/active/__tests__/useWorkoutEffects.prescribedWeight.test.ts`,
  `src/pages/coach/__tests__/ProgramBuilder.weight.test.tsx`,
  `src/components/workout/components/ExerciseDisplay.coachWeight.test.tsx`
- Extended test: `src/components/workout/hooks/__tests__/useProgressionSuggestion.test.tsx`
- Not touched: `usePlanPreviousData.ts` (no interaction, see unit 1).

## Commands and results
- `npx vitest run` on the 9 related files (my 4 test files + the existing useWorkoutEffects
  targetSets / templateLoad / selectorReopen, ExerciseDisplay.progression, sheetDragAdoption):
  9 files, 64 tests passed (hook file alone after the last edit: 18 passed).
- `npx biome check --write` on my 9 files: clean, no fixes applied on the last run.
- `npx tsc --noEmit`: 0 errors in my files. One error elsewhere at the time of the run:
  `src/pages/coach/CoachHome.tsx(202,11)` (another worker mid-edit).
- `e2e/coach-walk.spec.ts --project="Desktop Chrome"` on port 3164: 15 passed, 1 failed. The failure
  is in "empty coach first ten minutes", a test another worker (T-170) is adding right now
  (`git diff` shows +147 lines there). See "Needs from others" 1.

## Could not verify
- A real device (Android/iPhone) and the decimal keyboard: checked in desktop Chromium only.
- The full assign flow as a coach writing to a trainee in the fake backend, then the trainee
  starting it: covered by unit tests on both halves (builder output, runner input), not end to end.
- Whether the empty-coach walk failure is fully independent of my diff. The failing step is
  save-to-library, Escape, then `getByText('תוכנית ראשונה').first()`. My diff does not touch the
  save, dirty-flag or close path, but I did not run that test with my change reverted.

## Needs from others / follow-ups (ranked)
1. T-170 (coach-walk empty-coach test, line ~391): `getByText('תוכנית ראשונה').first()` resolved to
   the hidden `<option>` of ProgramBuilder's "תבנית שמורה" picker, so either the sheet was still open
   after Escape or the locator should be scoped to the programs list (for example `main`).
2. Owner of `src/types/coach.ts`: add `weight?: number` to `ProgramTemplateDay['exercises']` items.
   ProgramBuilder then no longer needs its local `LibraryTemplateRow` type.
3. Owner of `e2e/fixtures/traineeFixtures.ts:57`: the comment "The coach's program builder writes
   no prescribed weight" is now stale.
4. T-166 / lead, behaviour note: "שמירה כתבנית" and "חזרו על האימון" store last session's per-set
   weights, and both start paths now open with them pre-filled. That matches what the exercise
   selector's template tab already did. It is not marked as a coach prescription and the
   progression chip still shows. If a warm-up was saved that way, its lighter weight lands on set 1
   (templates do not store `isWarmup`).
5. Small risks the tests do not cover: (a) the finish dialog's "sets with data but not marked"
   warning already counted pre-filled reps; for a weighted hold with a coach weight it now counts
   too. (b) Completing set 1 at a changed weight no longer copies it into set 2 when set 2 already
   holds the coach's weight (by design: the coach's plan per set stays). (c) Not checked: what
   "תרגיל חלופי" (swap) does with the live `targetWeight`; if it keeps it, the mark stays on the
   swapped movement.
