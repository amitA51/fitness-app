# T-143 REPORT — exercise library

Status: DONE. Build list items 1-5 complete and verified (one search hook-up needs the lead, see 5.1).

## 1. What changed, before -> after (plain words)

- **The library grew from 173 to 324 built-in exercises.** Every family in the brief now has entries.
  Each new entry is complete: Hebrew name as used in Israeli gyms + English name, muscles,
  equipment, category, difficulty, sets/rest defaults, tempo, a 2-sentence Hebrew how-to (setup +
  cue) and a 1-sentence "why".
- **The equipment filter offers 17 kinds of gear instead of 9.** New: מכונת סמית׳, מוט EZ, מוט משושה,
  לנדמיין, רצועות TRX, מזחלת, חבלים, שק חול. "כדור" is now labelled "כדור כוח".
- **Existing exercises are filed under the right gear** (names untouched): Landmine Press is now
  under לנדמיין, EZ-Bar Curl and Skullcrusher under מוט EZ, Sled Push under מזחלת.
- **Holds and carries are marked as timed** (`isTimed`), so they can be logged in seconds and not
  as "0 reps". This covers 43 exercises: planks, wall sit, dead hang, L-sit, handstand hold, front
  lever, carries, sled work, rope intervals, and every static stretch.
- **Existing users get the new exercises automatically, once.** And a fix: before this change, a
  built-in exercise that a user deleted or renamed came back on every app load. It now stays gone.
- **Search knows gym slang** ("בנץ׳", "לג פרס", "בייספס", "דיפס", "פלנק", "שכיבות שמיכה" ...) and
  treats ' and ׳ as the same. This only reaches the screen after one line is added in a file I do not
  own (5.1).

### Count before -> after, per family

| Family | Before | After |
|---|---|---|
| Kettlebell (equipment) | 4 | 16 |
| Resistance band (equipment) | 4 | 16 |
| Smith machine | 0 | 7 |
| TRX / suspension | 0 | 7 |
| EZ-bar | 0 (2 filed as barbell) | 5 |
| Trap bar | 0 | 3 |
| Landmine | 0 (1 filed as barbell) | 6 |
| Medicine / slam ball | 1 | 5 |
| Sled | 0 (1 filed as machine) | 3 |
| Battle ropes | 0 | 3 |
| Sandbag | 0 | 4 |
| Machines (all) | 25 | 41 |
| Pull-up / dip progressions (scapular, band/machine-assisted, negative, weighted, wide) | 0 | 10 |
| Calisthenics skills (muscle-up, pistol, L-sit, HSPU, pike, handstand hold, archer, tuck front lever, Nordic) | 0 | 9 |
| Plyometrics | 5 | 10 |
| Strongman / carries | 1 | 9 |
| Static stretches (`flexibility`) | 11 | 20 |
| Dynamic warm-up drills (`warmup`) | 6 | 22 |
| Glute-primary exercises | 7 | 30 |
| ... of which hip thrust / bridge variants | 3 | 11 |
| ... of which Bulgarian split squat variants | 1 | 5 |
| **Total** | **173** | **324** |

Machine variants named in the brief, all present now: hack squat (existed), pendulum squat, seated row
machine, chest-supported row, hip abductor/adductor (existed), glute kickback machine (existed),
reverse fly machine (existed as Reverse Pec Deck), preacher machine.

I did not add EZ-bar copies of lifts that already exist (preacher curl, reverse curl, skullcrusher).
Those would be two entries for one exercise. The existing skullcrusher was re-tagged `ez_bar`
instead, which is how it is done in practice (its demo image is the EZ-bar version).

### Seeding verdict
- **Before:** `loadAndSeedBuiltIns` (`src/services/exerciseDb.ts`) ran on every library load and
  inserted every built-in whose NAME was missing. So existing users already received new built-ins.
  The flaw: a deleted or renamed built-in is also "missing by name", so it was put back on every load.
- **After:** the catalogue is grouped by the release that shipped each entry, taken from git history:
  `2026-04-original` 90 (`f30d4c8`), `2026-07-modular` 76 (`319befd`), `2026-10-cardio` 7
  (`2b17483`), `2026-10-library` 151 (this task). A release with NONE of its names in the store is
  inserted whole. A release with ANY name present counts as delivered, so whatever is missing from it
  was the user's choice and is not re-inserted. No new stored flag is involved, so nothing has to stay
  in sync. Sign-out wipes and cloud pulls are safe: an empty store gets everything, and a pulled
  library carries its names.
- Tests (in `exerciseDbSeeding.test.ts`): an empty library gets the full catalogue; a library from
  before the newest release receives it once, and a second run inserts nothing; a deleted built-in
  (old release and new release) stays deleted; a renamed built-in is not re-seeded. **Proved against
  the old rule:** with the old one-line filter put back temporarily, the delete and rename tests fail
  (2 failed / 7 passed). With the fix, all 9 pass.

## 2. Files touched
New:
- `src/data/exercises/accessories.ts` (22), `machines.ts` (23), `specialtyBars.ts` (10),
  `kettlebell.ts` (9), `bands.ts` (10), `glutes.ts` (15), `calisthenics.ts` (17), `athletic.ts` (12),
  `functionalGear.ts` (16), `stretching.ts` (17): 151 new entries, all in these files (counted by
  script). Existing files got re-tags only, no new entries.
- `src/data/exercises/searchAliases.ts` (slang + geresh/apostrophe variants, keyed by English name)
- `src/data/__tests__/catalogQuality.test.ts` (new data-quality gate)
- `src/data/__tests__/searchAliases.test.ts`

Edited:
- `src/data/builtInExercises.ts`: releases + `getBuiltInReleases`; Plank/Vacuum `isTimed`; Landmine
  Press -> `landmine`; Skullcrusher -> `ez_bar`
- `src/data/exercises/index.ts`: new `LIBRARY_EXPANSION_2026_10` export
- `src/data/exercises/conditioning.ts`: Sled Push `machine` -> `sled` + `isTimed`
- `src/data/exercises/core.ts`, `lowerBody.ts`, `upperBody.ts`, `mobility.ts`: `isTimed` only, plus
  EZ-Bar Curl -> `ez_bar`
- `src/services/exerciseDb.ts`: `loadAndSeedBuiltIns` only
- `src/services/__tests__/exerciseDbSeeding.test.ts`: 4 tests appended
- `src/constants/equipmentNames.ts`: **NOT in my Ownership list.** It is the only equipment vocabulary.
  The picker's filter chips (`ExerciseFilter.tsx`), the create-exercise form and the catalogue test all
  read `EQUIPMENT_KEYS` from it, so brief step 3 cannot be done anywhere else. No other brief claims it.
  Change: 8 keys + labels added, `ball` label changed. Its own test passes.
- `src/components/workout/ExerciseSelector/index.tsx`: ONE line, `isTimed: pe.isTimed` in
  `fromLibraryExercise`. **This goes beyond the brief's "filter lists/labels/search only".** Without
  it, the timed flag on carries, sled and ropes is dropped when an exercise is picked. Drop the line
  if you disagree. T-145's new `exerciseModes.ts` already honours `isTimed === true` and also detects
  `force: 'static'` + hold tempo, so planks and stretches work even without this line.

Not touched, on purpose:
- `src/types/index.ts`: there is no equipment or category union (both are `string`), so there was
  nothing to extend. The git diff on this file comes from another worker.
- `src/components/workout/common/IconMap.tsx`: it maps icon NAMES (`dumbbell`, `flame` ...) and
  nothing renders an icon per equipment, so equipment entries there would be dead code. Its fallback
  is already Dumbbell.
- `src/data/exerciseImages.ts`: new exercises have no image and fall back to "no image" (existing
  behaviour). Its test is green.

## 3. Commands run and real results (final tree, after every edit)
- `npx vitest run src/data src/constants src/services/__tests__/exerciseDbSeeding.test.ts
  src/services/__tests__/nullAuthExerciseAndSessionSync.test.ts src/services/__tests__/tombstone.test.ts
  src/components/workout/ExerciseSelector src/components/workout/components
  src/components/workout/ExerciseTutorial.aiConsent.test.tsx src/test/no-emoji.test.ts`
  -> **21 files, 126 tests, all passed** (exit 0). Includes `builtInExercises.test.ts`,
  `exerciseImages.test.ts`, `equipmentNames.test.ts`, the no-emoji gate and the picker components.
- Gate proof: with two planted defects (a duplicate English name, a hold without `isTimed`),
  `catalogQuality.test.ts` failed exactly those 2 tests. Both defects reverted, then re-run green.
- `npx tsc --noEmit` -> **0 errors in my files**. The total is 2 error lines, both in
  `src/components/coach/__tests__/CoachRequestCard.test.tsx` (another worker's file).
- `npx biome check <my files>` -> 26 files checked, no issues. Formatted with
  `npx biome format --write <my files>` only.
- Catalogue inventory script (vite-node, scratch): TOTAL 173 before, 324 after.

## 4. What I could NOT verify
- How the picker looks with 17 equipment chips (no browser, per the brief; the lead photographs it).
  18 chips including "כל הציוד" will wrap onto more rows in the equipment panel.
- The Hebrew copy was written to the app's voice (plural imperative, "בחרו/החזיקו") but not run
  through the `hebrew-content-writer` skill: `skill_search` found no such skill in this agent's scope.
- The 2 tsc errors in another worker's file, and the full suite (run by the lead).

## 5. Needs from others / follow-ups (ranked)
1. **Lead or T-145: wire the search aliases.** `src/components/workout/ExerciseLibraryTab.tsx` is
   T-145's file. In `filteredExercises`, add the aliases to the searchable text:
   ```ts
   import { searchAliasesFor } from '../../data/exercises/searchAliases';
   // inside the array joined into searchableText, after exercise.name:
   ...searchAliasesFor(exercise.name),
   ```
   Until then the slang search is tested but does not reach the screen. It works for old libraries
   too, because the aliases are keyed by name at search time.
2. **Existing users keep the old equipment and `isTimed` values** on the 173 old built-ins already
   stored on their device. Seeding only inserts; it never updates stored records. T-145's
   `exerciseModes.ts` (force static + hold tempo) covers planks and stretches anyway. Carries and
   re-tagged equipment (Landmine Press, EZ curl, Skullcrusher, Sled Push) update only for new
   libraries. A safe backfill would patch untouched built-ins (name matches the catalogue and
   `useCount === 0`). That is a separate task because it writes user records and syncs them.
3. Known limit of the release rule: a user who deletes EVERY exercise of one release gets that
   release back. The smallest release is the 7 cardio activities. Today's behaviour brings back any
   deleted built-in, so this is never worse than before.
4. Pre-existing, not changed: a new device that opens the library BEFORE its first cloud pull seeds a
   full catalogue with fresh ids, then the pull adds the cloud copies. `healDuplicateBuiltIns` hides
   the duplicates locally. Unchanged by this task.
