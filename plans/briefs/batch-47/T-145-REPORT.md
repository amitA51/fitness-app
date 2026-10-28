# T-145 report: workout modes (holds, bodyweight, circuits, interval timer)

2026-10-28, 23:52 to 00:56. All three Build units are done. One browser check (the circuit) is not done; see section 4.

## 1. What changed (before → after)

**Audit (unit 1, what existed before)**
- **Circuits (3+ exercises):** the data model and the reducer already supported them. The superset
  picker multi-selects, and `COMPLETE_SET` rotates through the whole group. Missing: the screen never
  said which round you were on, and the picker always said "סופרסט".
- **Timed holds (plank):** you could not reach them from the screen. No library exercise has
  `isTimed`. Plank, Side Plank, Wall Sit, Dead Hang, Hollow Hold and the stretches are marked
  `force: 'static'` plus tempo `hold`/`isometric` instead. The live screen offered only cardio or
  weight × reps, so a plank was logged as "0 ק״ג × 0", or as "60 חזרות" (the built-in templates store
  the plank as `targetReps: 60`). The summary showed only "3 סטים", and history showed "3×0 · 0 ק"ג".
- **Bodyweight:** push-ups and dips showed a "משקל 0 ק״ג" card with +/- buttons on every set, plus the
  plate calculator. History added "· 0 ק"ג". The summary showed no best set at all.
- **Weighted pull-ups** work. **Assisted pull-ups (negative weight)** cannot be entered: every weight
  path stops at 0. Not fixed (see 5).
- **Interval timer:** there was none.

**After**
- **Plank / any hold:** the reps card is replaced by "זמן החזקה". It has a big 0:45 display, a
  one-tap stopwatch ("התחילו למדוד" → "עצרו ורשמו"), −5/+5 second steps, and a "קודם 1:00" button for
  last session's time. The stopwatch computes from timestamps, so locking the phone does not stop it.
  The seconds carry over to the next set. Detection uses the catalog fields, so it works for exercises
  picked from the library and for template exercises: at template load the exercise is matched to the
  library by name, and a hold's `targetReps` (60) becomes 60 seconds. Summary: "3 סטים · 1:00".
  History: "3 × 1:00", with no 0-kg volume.
- **Bodyweight (push-up, dip, pull-up):** only the reps card shows, full width. A link "+ הוספת משקל
  (חגורה, אפוד)" reveals the weight card (labelled "משקל נוסף"). The weight card shows on its own when
  this set or last session's set had added weight. The plate calculator is hidden for these exercises.
  Summary: "15 חזרות". History: no "0 ק"ג".
- **Circuits:** in a superset or circuit, the bottom pill shows "סבב 2 מתוך 3" next to the position
  in the group (the link icon plus 1/3). Before, it showed the current exercise's own set count. With
  3 or more exercises, the picker button reads "צרו מעגל (3)". The tools entry is now "סופרסט או מעגל".
- **Interval timer:** "טיימר אינטרוולים" is a new row in the workout's כלים sheet and opens full screen.
  Modes:
  - Tabata (default 8 × 20/10)
  - EMOM (minutes, optional reps target)
  - AMRAP (time cap, big "+1 סבב" button)
  - על זמן (stopwatch with an optional cap)
  - מותאם (work, rest and rounds)

  How it behaves:
  - The numbers are big. Work is shown on the accent colour, rest and the 3-2-1 lead-in on the
    neutral `--fs-surface-2`. No new colours.
  - A beep plus haptic on each of the last 3 seconds of a phase, and a tone at each phase start. These
    use the app's `playBeep`, `unlockAudio` and `triggerHaptic`.
  - The screen stays awake through the existing `webPlatform.requestWakeLock`, and the lock is taken
    again when the page comes back to the foreground.
  - Pause and resume. Nothing moves except a colour fade, which is off under reduced motion.
  - The clock is a pure function of (config, elapsed) and is rebuilt from timestamps, so it is correct
    after the phone was in the background.
- **Where the result goes:** "שמירה באימון" adds a finished **HIIT cardio effort** to the workout: one
  completed set with `duration` = seconds worked and `notes` = rounds ("8 סבבים"), named after the
  block ("טבטה 8 × 20/10"). The data model already supports this path (`trackingType: 'cardio'`,
  `cardioActivity: 'hiit'`). The summary shows it as a cardio line, calories use the existing HIIT MET,
  history shows it as an effort, and there are no new session fields and no migration. You stay on
  the exercise you were on.

## 2. Files touched
New:
- `src/components/workout/core/exerciseModes.ts`: hold, bodyweight and circuit-round helpers (pure)
- `src/components/workout/core/intervalTimer.ts`: the timer clock (pure)
- `src/components/workout/components/TimedHoldInput.tsx`
- `src/components/workout/components/IntervalTimer.tsx`: works on its own; `onSave` is optional
- tests: `core/__tests__/exerciseModes.test.ts`, `core/__tests__/intervalTimer.test.ts`,
  `core/__tests__/workoutModes.reducer.test.ts`, `components/__tests__/IntervalTimer.test.tsx`,
  `components/__tests__/TimedHoldInput.test.tsx`
- `visual-qa/b47/T-145/shoot.cjs` (the browser script) and the screenshots

Edited (all under `src/components/workout/`):
- `core/workoutTypes.ts`: new action `LOG_INTERVAL_RESULT`
- `core/workoutReducer.ts`: routes the new action
- `core/workoutReducerExerciseHandlers.ts`: handles it
- `core/workoutReducerSetHandlers.ts`: `isTimed` checks now use the catalog-based check; a hold's
  seconds carry to the next set
- `core/workoutReducerUiHandlers.ts`: same `isTimed` swap
- `components/ExerciseDisplay.tsx`: hold and bodyweight inputs, the timer tool and its overlay,
  plate-calculator/edit/suggestion gating
- `components/ExerciseNav.tsx`: round label; the memo now also compares set counts
- `components/SupersetPicker.tsx`: "צרו מעגל" / "צרו סופרסט"
- `components/SummaryExerciseList.tsx`, `WorkoutSummary.tsx`: `modeLine`
- `history/WorkoutHistory.tsx`: hold and bodyweight row
- `active/useWorkoutEffects.ts`: template exercises matched to the library, hold seeding
- `states/WorkoutPlanScreen.tsx`: seeds hold sets
- `ActiveWorkoutNew.tsx`: wires `onLogInterval`

`src/types/index.ts` is not edited. No new `SetTechnique` or `TrackingType` value was needed.

## 3. Commands and real results
- `npx vitest run src/components/workout` → **41 files / 376 tests passed**. The run includes 30 new
  tests in 5 new files.
- `npx tsc --noEmit` → **0 errors** (whole repo at 00:55).
- `npx biome check` on the 24 recently changed workout files → **clean**. Formatted my own files only.
- Browser, 390×844, light and dark, port 3145, screenshots in `visual-qa/b47/T-145/`. The log is
  `shoot-log.txt`, and I looked at the images myself:
  - plank card shows "זמן החזקה"; 9 × "+5" → **0:45** (`plank-timed-set-*`)
  - Tabata: at 4 s "עבודה", at 24 s "מנוחה", round "סבב 1 מתוך 8", finish → **0:30**, saved into the
    workout (the exercise count went from 3 to 4) (`tabata-work-*`, `tabata-rest-*`, `tabata-result-*`)
  - push-ups: reps only, with the "הוספת משקל" link visible (`bodyweight-reps-*`)

## 4. Not verified
- **The 3-exercise circuit in the browser.** My script opened the picker but clicked the wrong toggle
  elements, so "צרו מעגל" never became active. The round label is covered by unit tests
  (`circuitProgress`). `circuit-3-*.png` does NOT show a circuit, so ignore it.
- Real-device audio, haptics and wake lock (headless Chromium has none of them). Real backgrounding
  is covered only by the pure-clock tests and the render test's time jump.

## 5. Needs from others / follow-ups (ranked)
1. **Route for the standalone timer (owner of the router):** for example `/tools/interval-timer` →
   `<IntervalTimer onClose={() => navigate(-1)} />`, imported from
   `src/components/workout/components/IntervalTimer.tsx`.
2. **Assisted pull-ups (negative weight):** needs a minus key in `NumpadOverlay`, the 0-clamp removed
   from the weight steppers, and `setVolume`/PR math (`src/utils/workoutMath.ts`, not mine) taught to
   treat negative load. That touches shared stats, so it is a task of its own.
3. **Plan screen and set editor for holds:** `WorkoutPlanScreen`'s table and `SetEditBottomSheet`
   still show weight/reps columns for a plank. I hid "עריכת סטים" for holds instead of offering a
   wrong editor.
4. **Data (`src/data/**`, not mine):** the built-in templates write the plank as `targetReps: 60`. A
   `targetDurationSec: 60` there would be clearer. The code already prefers it when present.
5. **Contrast warnings** seen in the console during the run (4.47:1 and 3.11:1 on 12px muted text).
   They are not from these files; whoever owns `--fs-muted` should take a look.
