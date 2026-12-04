# T-168 REPORT: exercise instructions and the remaining strings in the app's voice

Status: DONE, verified. Started 13:11, finished about 13:40 (about 30 of the 60 minutes).

## 1. What changed, in plain words
The exercise tutorial no longer talks to the trainee as a man. Every "how to do it" line and every tip in the
old exercise list now uses the plural voice the rest of the app uses:
- "הורד מוט לאמצע החזה, דחוף למעלה בלי לנעול" -> "הורידו את המוט לאמצע החזה, דחפו למעלה בלי לנעול".
- "שמור גוף זקוף" -> "שמרו על גוף זקוף", "אל תתן למותניים לצנוח" -> "אל תתנו למותניים לצנוח".
- "הרם משקל מולך", "כפות כלפייך", "ספסל מאחוריך" -> "מולכם", "כלפיכם", "מאחוריכם".
- Where the old line was telegraphic I added the missing "את ה..." ("משכו את המוט", "כווצו את השכמות") so it
  reads as natural Hebrew. No cue was dropped, no exercise name, id, alias, muscle word or number changed.
- A few verbs became a clearer word with the same meaning: "הארך ידיים/רגליים" -> "פשטו את הידיים/הרגליים"
  (the word the newer exercise files already use), "תלה ממוט" -> "היתלו על מוט", "כרע בכבל" -> "כרעו מול
  הכבל", "פסק על המוט" -> "עמדו בפיסוק מעל המוט" ("פסקו" reads as "they stopped"), "דחוף רצפה הרחק" ->
  "דחפו את הרצפה מכם", "כפוף קדימה" (a masculine adjective about the trainee) -> "בכפיפה קדימה",
  "כופף עקבים לישבן" -> "כופפו את הברכיים והביאו את העקבים לישבן".
- One line in the newer files: rowing machine "בחזרה - הפוך" could read as "reverse it!" (masculine) ->
  "בחזרה - בסדר הפוך".
- The offline AI coach (the canned replies shown when the AI server is not set up): "חזור", "הורד", "שמור",
  "העלה משקל אם השלמת ... אם לא הצלחת", "שים דגש", "שאף ל-7-9 שעות", "הימנע", "המשך" -> plural ("חזרו",
  "הורידו", "שמרו", "העלו ... אם השלמתם ... הצלחתם", "שימו", "שאפו", "הימנעו", "המשיכו"). These are user
  visible: `src/services/ai/chat.ts:160` returns them to the chat. The text the app sends TO the model and the
  `המלצת עומס מתמטית:` matcher were not touched.
- Exercise difficulty labels: "מתחיל / בינוני / מתקדם" -> "מתחילים / בינוני / מתקדמים". They show in the
  tutorial ("רמה"), on library cards and as filter chips. Onboarding already uses "מתחילים / בינוני / מנוסים",
  so the two now match. Typing "מתחיל" or "מתקדם" in the library search still finds them (substring match,
  `ExerciseLibraryTab.tsx:224`).

Checked and left as is (not addressed to the user):
- `src/services/running/knowledge.ts` (T-157 said 4): "רוב הזמן" (noun), "מי שפוסע ... יכול" (third
  person), "לא הרחק לפניו" (adverb), "לא צריך" x2 (impersonal). All already correct; 0 changes.
- `src/services/running/goals.ts` (T-157 said 1): phase labels are nouns ("בניית בסיס", "תאריך המטרה עבר").
  0 changes.
- The newer exercise files `src/data/exercises/*.ts` were already plural. Their T-157 hits were nouns:
  מתח (pull-up / tension), הגב הרחב, "- החלק", צעד (a step), השלב הבא, עמוד השדרה, לחץ (pressure).

## 2. Files touched
Source:
- `src/data/builtInExercises.ts` - 89 strings (83 `tutorialText`, 6 `notes`), +90/-89 lines (Biome wrapped one
  longer line).
- `src/data/exercises/conditioning.ts:43` - 1 string.
- `src/services/ai/core.ts:90-116` - 9 lines (8 distinct replies, one appears twice).
- `src/constants/exerciseClassification.ts:71,73` - 2 level labels.

Tests:
- `src/data/__tests__/builtInExercises.test.ts` - NEW test "addresses the user in the plural voice, never
  masculine singular": fails if any catalog `tutorialText`/`notes` holds one of 29 unambiguous masculine forms.
  Proved against the defect: on the 89 OLD strings it flags 87 (misses only "שב" and "לחץ", left out on
  purpose because they are also nouns); on the 89 NEW strings it flags 0
  (`$KIROCREW_SCRATCH/t168/prove-gate.cjs`).
- `src/components/workout/components/ExerciseCard.test.tsx:46,50` - level labels "מתחילים", "מתקדמים".
- `src/components/workout/__tests__/ExerciseLibraryFilters.test.tsx:158,213` - level chip "מתקדמים".
- `src/components/workout/instructionSteps.test.ts:23-25` - its Hebrew fixture mirrors the Bench Press line;
  now the new text. (It is a self-contained fixture and passed either way.)

Every source file shows equal added/removed counts in `git diff --numstat` except builtInExercises.ts (+90/-89,
one Biome re-wrap): copy only, no logic.

Scratch (not in the repo): `$KIROCREW_SCRATCH/t168/` = `C:\Users\amit0\.kiro\crew\scratch\runtime-c648b3f7\t168\`:
`scan.cjs` (the scanner), `scan-before.txt`, `scan-after.txt`, `apply.cjs` (every old -> new pair, each asserted
to occur exactly as expected), `table.md`, `dump.cjs` / `dump.txt` (hand-review dump), `find-tests.cjs`,
`prove-gate.cjs`.

## 3. Commands and real results
- Scan BEFORE (tree at HEAD for my files): `node scan.cjs <repo> scan-before.txt` -> `total=172 owned=99`.
- Scan AFTER: `node scan.cjs <repo> scan-after.txt` -> `done total=73 owned=0 broad=0`. Final output:

```
T-168 scan 2026-10-29T11:34:42.739Z
strings with a hit: total=73 owned=0

PER FILE (strings with a strict hit)
  72  src/data/bbtProgram.generated.ts  (not owned by T-168)
   0  src/data/bbtProgramMetadata.ts
   0  src/data/builtInExercises.ts
   1  src/data/builtInWorkoutTemplates.ts  (not owned by T-168)
   0  src/data/exerciseImages.ts
   0  src/data/exercises/accessories.ts
   0  src/data/exercises/athletic.ts
   0  src/data/exercises/bands.ts
   0  src/data/exercises/calisthenics.ts
   0  src/data/exercises/conditioning.ts
   0  src/data/exercises/core.ts
   0  src/data/exercises/functionalGear.ts
   0  src/data/exercises/glutes.ts
   0  src/data/exercises/homeBasics.ts
   0  src/data/exercises/index.ts
   0  src/data/exercises/kettlebell.ts
   0  src/data/exercises/lowerBody.ts
   0  src/data/exercises/machines.ts
   0  src/data/exercises/mobility.ts
   0  src/data/exercises/power.ts
   0  src/data/exercises/searchAliases.ts
   0  src/data/exercises/specialtyBars.ts
   0  src/data/exercises/sports.ts
   0  src/data/exercises/stretching.ts
   0  src/data/exercises/types.ts
   0  src/data/exercises/upperBody.ts
   0  src/services/running/knowledge.ts
   0  src/services/running/goals.ts
   0  src/services/ai/core.ts
   0  src/constants/exerciseClassification.ts
REVIEWED NON-VERB USES, excused (61)
BROAD - review by hand (0)
```
  The 73 remaining hits are all in the two files I do not own, and all are exercise NAMES (nouns):
  "מתח אחיזה רחבה", "נורדי הפוך", "גלגל בטן", "צעד וחצי". The 61 excused hits are listed one by one in
  `scan-after.txt` (e.g. `machines.ts:162 [עמוד] in "עמוד השדרה"`).
- `npx biome check --write <my 8 files>` -> "Checked 8 files. Fixed 2 files." Re-run `npx biome check <same 8>`
  -> "Checked 8 files in 20ms. No fixes applied.", exit 0.
- `npx tsc --noEmit` -> exit 0, 0 errors in the whole project (so 0 in my files).
- `npx vitest run src/data src/services/running src/services/ai src/constants
  src/components/workout/components/ExerciseCard.test.tsx src/components/workout/__tests__/ExerciseLibraryFilters.test.tsx
  src/components/workout/instructionSteps.test.ts src/components/workout/ExerciseTutorial.test.tsx`
  -> **16 files passed, 144 tests passed, 0 failed**, exit 0. Includes `src/data/__tests__/catalogQuality.test.ts`
  and `src/data/__tests__/builtInExercises.test.ts` (with the new test).
- Extra, for the level labels and AI replies: `npx vitest run src/components/workout/ExerciseLibraryTab.test.tsx
  src/components/workout/__tests__/ExercisePicker.performance.test.tsx src/components/workout/components/AlternativesSheet.test.tsx
  src/pages/progress/components/ReadinessReadingCard.test.tsx` -> 4 files, 33 tests passed.
  `npx vitest run src/test/no-emoji.test.ts` -> 1 passed.
- Old-string search across all 349 unit-test and e2e files (`find-tests.cjs`, full string plus every 8+ char
  fragment): no other test or e2e spec holds an old instruction or old level label. `e2e/settings-s20.spec.ts`
  "מתקדם" is the workout-settings tab and `SectionCard.test.tsx` "מתקדם" is the progress section button; neither
  comes from `translateLevel`, so they are unaffected.

## 4. What I could NOT verify
- No browser pass. The brief's Verify section asks for unit tests, tsc and counts only, and the edits keep each
  string's comma structure, so the tutorial's step split (`splitInstructionSteps`) produces the same number of
  steps. Not seen on screen: the level chips "מתחילים / בינוני / מתקדמים" in the library filter (two letters
  longer; the chips sit in a wrapping chip row, `ExerciseFilter.tsx:365`) and the "מתקדמים" badge on a library card.
- The offline AI replies were not seen in the chat UI (they appear only when Supabase is not configured).
- Full suite not run (COMMON.md). Tests that render the catalog only through another module and assert an old
  string would be missed; the old-string search above found none.
- Hebrew review by a native reader: I kept meaning exact, but a coach may prefer other gym words in a few
  places (e.g. "כופפו את המוט לחזה" for a biceps curl is literal from the old text). The table below lists every line.

## 5. Needs from others / follow-ups, ranked
1. **Lead / whoever owns e2e**: nothing to change. No e2e spec asserts an instruction or level label.
2. **`src/components/workout/ExerciseLibraryTab.tsx:216` (comment only)**: the comment says typing "מתחיל"
   narrows the library. Still true (substring), no change needed.
3. **`src/services/intelligence/profile.ts:130`** (not mine): `{ beginner: 'מתחיל', intermediate: 'מתקדם',
   advanced: 'מנוסה' }` feeds the AI profile line. If it is ever shown to the user it should match onboarding
   ("מתחילים / בינוני / מנוסים"); note it also maps intermediate to "מתקדם", which disagrees with onboarding.
4. **`src/components/workout/core/__tests__/workoutReducer.test.ts:1509-1555`**: fixtures still use
   "הורד מוט לחזה, דחוף למעלה" / "משוך את הגוף". They are self-contained test data (asserted against themselves),
   not app copy, so I left them, as T-157 did with fixtures.
5. `src/data/builtInExercises.ts:30` "עמדו זקוף" keeps the adverbial singular "זקוף" (T-157 wrote it, it is
   standard usage). Not changed.

## Table: every changed line (file:line BEFORE the edit, before, after)
Generated by `$KIROCREW_SCRATCH/t168/apply.cjs`. Line numbers are before the edit; Biome then wrapped one
builtInExercises.ts line (175, the pullover), so lines after it moved by 1. Test edits are listed in section 2.

| file:line (before) | before | after |
|---|---|---|
| `src/data/builtInExercises.ts:63` | הורד מוט לאמצע החזה, דחוף למעלה בלי לנעול. | הורידו את המוט לאמצע החזה, דחפו למעלה בלי לנעול. |
| `src/data/builtInExercises.ts:79` | ספסל בזווית 30-45, דחוף משקולות למעלה. | ספסל בזווית 30-45, דחפו את המשקולות למעלה. |
| `src/data/builtInExercises.ts:95` | ספסל בזווית שלילית, הורד מוט לחזה תחתון, דחוף למעלה. | ספסל בזווית שלילית, הורידו את המוט לחזה התחתון, דחפו למעלה. |
| `src/data/builtInExercises.ts:111` | החזק משקולות בגובה החזה, דחוף למעלה ויחד. | החזיקו את המשקולות בגובה החזה, דחפו למעלה ויחד. |
| `src/data/builtInExercises.ts:127` | פתח ידיים לרווחה, כווץ חזה להביא ידיים ביחד. | פתחו את הידיים לרווחה, כווצו את החזה כדי להביא את הידיים ביחד. |
| `src/data/builtInExercises.ts:143` | כבלים מפוליות עליונות, הורד ידיים למטה ויחד בגובה המותן. | כבלים מפוליות עליונות, הורידו את הידיים למטה ויחד בגובה המותן. |
| `src/data/builtInExercises.ts:159` | כבלים מפוליות תחתונות, הרם ידיים למעלה ויחד בגובה החזה. | כבלים מפוליות תחתונות, הרימו את הידיים למעלה ויחד בגובה החזה. |
| `src/data/builtInExercises.ts:175` | שכב על ספסל, הורד משקולת מאחורי הראש עם כיפוף מרפק קל, משוך חזרה מעל החזה. | שכבו על ספסל, הורידו את המשקולת מאחורי הראש עם כיפוף מרפק קל, משכו חזרה מעל החזה. |
| `src/data/builtInExercises.ts:191` | שב במכונה, דחוף ידיות קדימה, שלוט בחזרה. | שבו במכונה, דחפו את הידיות קדימה, שלטו בחזרה. |
| `src/data/builtInExercises.ts:207` | על מקבילים רחבים, הטה גוף קדימה והורד, דחוף למעלה. | על מקבילים רחבים, הטו את הגוף קדימה ורדו, דחפו למעלה. |
| `src/data/builtInExercises.ts:223` | הורד מוט לצוואר/חזה עליון עם אחיזה רחבה, דחוף למעלה. משקל קל וזהירות. | הורידו את המוט לצוואר/חזה עליון עם אחיזה רחבה, דחפו למעלה. משקל קל וזהירות. |
| `src/data/builtInExercises.ts:239` | לחץ שתי צלחות יחד בגובה החזה, הארך ידיים תוך כדי לחיצה, חזור. | לחצו שתי צלחות יחד בגובה החזה, פשטו את הידיים תוך כדי לחיצה, וחזרו. |
| `src/data/builtInExercises.ts:255` | החזק קצה המוט בכתף, דחוף למעלה באלכסון. | החזיקו את קצה המוט בכתף, דחפו למעלה באלכסון. |
| `src/data/builtInExercises.ts:271` | שמור על תנוחת פלאנק, הורד חזה לרצפה. | שמרו על תנוחת פלאנק, הורידו את החזה לרצפה. |
| `src/data/builtInExercises.ts:289` | משוך חזה לכיוון המוט, הורד עד הסוף. | משכו את החזה לכיוון המוט, רדו עד הסוף. |
| `src/data/builtInExercises.ts:305` | אחיזה הפוכה (כפות כלפייך), משוך סנטר מעל המוט. | אחיזה הפוכה (כפות כלפיכם), משכו את הסנטר מעל המוט. |
| `src/data/builtInExercises.ts:321` | משוך מוט לחזה עליון, כווץ רחב גבי. | משכו את המוט לחזה העליון, כווצו את הרחב הגבי. |
| `src/data/builtInExercises.ts:337` | השתמש במשולש V, משוך לחזה, כווץ רחב גבי. | השתמשו במשולש V, משכו לחזה, כווצו את הרחב הגבי. |
| `src/data/builtInExercises.ts:353` | שמור ידיים ישרות, משוך מוט למטה לירכיים, כווץ רחב גבי. | שמרו על ידיים ישרות, משכו את המוט למטה לירכיים, כווצו את הרחב הגבי. |
| `src/data/builtInExercises.ts:369` | משוך ידית לבטן, כווץ שכמות. | משכו את הידית לבטן, כווצו את השכמות. |
| `src/data/builtInExercises.ts:385` | מוט רחב, משוך לחזה, כווץ שכמות. | מוט רחב, משכו לחזה, כווצו את השכמות. |
| `src/data/builtInExercises.ts:401` | משוך משקולת לירך, שלוט בהורדה. | משכו את המשקולת לירך, שלטו בהורדה. |
| `src/data/builtInExercises.ts:417` | פסק על המוט, משוך משקל לחזה, כווץ גב. | עמדו בפיסוק מעל המוט, משכו את המשקל לחזה, כווצו את הגב. |
| `src/data/builtInExercises.ts:433` | הטה קדימה, משוך מוט לחזה תחתון, כווץ רחב גבי. | הטו את הגו קדימה, משכו את המוט לחזה התחתון, כווצו את הרחב הגבי. |
| `src/data/builtInExercises.ts:449` | משוך חבל לפנים, הפרד ידיים. | משכו את החבל לפנים, הפרידו את הידיים. |
| `src/data/builtInExercises.ts:465` | על ספסל היפראקסטנשן, הורד גוף עליון ואז הרם לתנוחה ישרה. | על ספסל היפראקסטנשן, הורידו את הגוף העליון ואז הרימו אותו לתנוחה ישרה. |
| `src/data/builtInExercises.ts:481` | מוט בגובה ברכיים על הראק, בצע דדליפט מתנוחה זו. | מוט בגובה הברכיים על הראק, בצעו דדליפט מתנוחה זו. |
| `src/data/builtInExercises.ts:497` | מוט מעל אמצע כף הרגל, דחוף רצפה הרחק, עמוד ישר. | מוט מעל אמצע כף הרגל, דחפו את הרצפה מכם, עמדו ישר. |
| `src/data/builtInExercises.ts:515` | דחוף מוט מעל הראש עם ליבה מהודקת. | דחפו את המוט מעל הראש עם ליבה מהודקת. |
| `src/data/builtInExercises.ts:531` | התחל עם כפות כלפייך בגובה החזה, סובב ודחוף למעלה. | התחילו עם כפות כלפיכם בגובה החזה, סובבו ודחפו למעלה. |
| `src/data/builtInExercises.ts:547` | הרם ידיים לצדדים עד מקביל לרצפה. | הרימו את הידיים לצדדים עד מקביל לרצפה. |
| `src/data/builtInExercises.ts:563` | כבל בצד, הרם יד החוצה לגובה הכתף. | כבל בצד, הרימו את היד החוצה לגובה הכתף. |
| `src/data/builtInExercises.ts:579` | בישיבה, הרם משקולות לצדדים עד מקביל. | בישיבה, הרימו את המשקולות לצדדים עד מקביל. |
| `src/data/builtInExercises.ts:595` | הרם משקל מולך לגובה הכתף. | הרימו את המשקל מולכם לגובה הכתף. |
| `src/data/builtInExercises.ts:611` | משוך מוט/משקולות למעלה לאורך הגוף לגובה הסנטר, מרפקים גבוהים. | משכו מוט/משקולות למעלה לאורך הגוף לגובה הסנטר, מרפקים גבוהים. |
| `src/data/builtInExercises.ts:627` | פנים למכונה, פתח ידיים לאחור וכווץ כתפיים אחוריות. | פנים למכונה, פתחו את הידיים לאחור וכווצו את הכתפיים האחוריות. |
| `src/data/builtInExercises.ts:643` | כבלים בגובה הפנים, משוך הצידה עם ידיים ישרות. | כבלים בגובה הפנים, משכו הצידה עם ידיים ישרות. |
| `src/data/builtInExercises.ts:659` | מוט מאחורי הראש, דחוף למעלה. התחל עם משקל קל. | מוט מאחורי הראש, דחפו למעלה. התחילו עם משקל קל. |
| `src/data/builtInExercises.ts:677` | מוט על גב עליון, שב לאחור ולמטה עד מקביל. | מוט על הגב העליון, שבו לאחור ולמטה עד מקביל. |
| `src/data/builtInExercises.ts:709` | החזק משקולת בגובה החזה, סקוואט למטה בין הרגליים. | החזיקו משקולת בגובה החזה, סקוואט למטה בין הרגליים. |
| `src/data/builtInExercises.ts:725` | רגל אחורית על ספסל, הורד ברך קדמית ל-90 מעלות. | רגל אחורית על ספסל, הורידו את הברך הקדמית ל-90 מעלות. |
| `src/data/builtInExercises.ts:741` | סקוואט במכונה, דחוף פלטפורמה עם קוואדס. | סקוואט במכונה, דחפו את הפלטפורמה עם הקוואדס. |
| `src/data/builtInExercises.ts:757` | צעד קדימה, הורד ברך אחורית לרצפה, דחוף חזרה. | צעדו קדימה, הורידו את הברך האחורית לרצפה, דחפו חזרה. |
| `src/data/builtInExercises.ts:772` | שמור גוף זקוף. | שמרו על גוף זקוף. |
| `src/data/builtInExercises.ts:773` | צעד קדימה, הורד ברך אחורית לרצפה. | צעדו קדימה, הורידו את הברך האחורית לרצפה. |
| `src/data/builtInExercises.ts:789` | עלה על קופסה עם רגל אחת, דחוף דרך העקב. | עלו על קופסה עם רגל אחת, דחפו דרך העקב. |
| `src/data/builtInExercises.ts:805` | עלה על קצות האצבעות, הטה לאחור תוך כיפוף ברכיים, הורד גוף. | עלו על קצות האצבעות, הטו לאחור תוך כיפוף ברכיים, הורידו את הגוף. |
| `src/data/builtInExercises.ts:820` | כווץ קוואדס בסוף. | כווצו את הקוואדס בסוף. |
| `src/data/builtInExercises.ts:821` | הארך רגליים לגמרי בשליטה. | פשטו את הרגליים לגמרי בשליטה. |
| `src/data/builtInExercises.ts:837` | הורד משקל עד שברכיים בזווית 90 מעלות. | הורידו את המשקל עד שהברכיים בזווית 90 מעלות. |
| `src/data/builtInExercises.ts:871` | עמידה רחבה, אצבעות החוצה, אחיזה בין הברכיים, דחוף למעלה. | עמידה רחבה, אצבעות החוצה, אחיזה בין הברכיים, דחפו למעלה. |
| `src/data/builtInExercises.ts:903` | דחוף ירכיים החוצה נגד הרפידות. | דחפו את הירכיים החוצה נגד הרפידות. |
| `src/data/builtInExercises.ts:919` | לחץ ירכיים יחד נגד הרפידות. | לחצו את הירכיים יחד נגד הרפידות. |
| `src/data/builtInExercises.ts:935` | רצועת קרסול על כבל, בעט רגל לאחור וכווץ ישבן. | רצועת קרסול על כבל, בעטו ברגל לאחור וכווצו את הישבן. |
| `src/data/builtInExercises.ts:951` | כופף עקבים לישבן. | כופפו את הברכיים והביאו את העקבים לישבן. |
| `src/data/builtInExercises.ts:967` | לחץ רפידה למטה עם השוקיים, כופף רגליים. | לחצו את הרפידה למטה עם השוקיים, כופפו את הרגליים. |
| `src/data/builtInExercises.ts:983` | שכב על הגב, דחוף מותניים למעלה תוך כיווץ ישבן. | שכבו על הגב, דחפו את המותניים למעלה תוך כיווץ ישבן. |
| `src/data/builtInExercises.ts:999` | גב על ספסל, מוט על המותניים, דחוף מותניים למעלה. | גב על ספסל, מוט על המותניים, דחפו את המותניים למעלה. |
| `src/data/builtInExercises.ts:1017` | הרם עקבים כמה שיותר גבוה. | הרימו את העקבים כמה שיותר גבוה. |
| `src/data/builtInExercises.ts:1033` | בישיבה, משקל על הברכיים, הרם עקבים. | בישיבה, משקל על הברכיים, הרימו את העקבים. |
| `src/data/builtInExercises.ts:1049` | במכונת לחיצת רגליים, דחוף רק עם כפות הרגליים. | במכונת לחיצת רגליים, דחפו רק עם כפות הרגליים. |
| `src/data/builtInExercises.ts:1065` | כפוף קדימה, משקל על גב תחתון, הרם עקבים. | בכפיפה קדימה, משקל על גב תחתון, הרימו את העקבים. |
| `src/data/builtInExercises.ts:1082` | שמור מרפקים צמודים. | שמרו על מרפקים צמודים. |
| `src/data/builtInExercises.ts:1083` | דחוף חבל/מוט למטה עד נעילת ידיים. | דחפו חבל/מוט למטה עד נעילת ידיים. |
| `src/data/builtInExercises.ts:1099` | דחוף חבל למטה, פצל קצוות בסוף. | דחפו את החבל למטה, פצלו את הקצוות בסוף. |
| `src/data/builtInExercises.ts:1115` | ידיים ברוחב כתפיים, הורד מוט לחזה, דחוף למעלה. | ידיים ברוחב כתפיים, הורידו את המוט לחזה, דחפו למעלה. |
| `src/data/builtInExercises.ts:1131` | שכב על ספסל, הורד מוט למצח, הארך למעלה. | שכבו על ספסל, הורידו את המוט למצח, פשטו את הידיים למעלה. |
| `src/data/builtInExercises.ts:1148` | משקל מעל הראש, הורד מאחורי הראש, הארך למעלה. | משקל מעל הראש, הורידו מאחורי הראש, פשטו את הידיים למעלה. |
| `src/data/builtInExercises.ts:1164` | כפוף קדימה, הארך יד לאחור וכווץ. | בכפיפה קדימה, פשטו את היד לאחור וכווצו. |
| `src/data/builtInExercises.ts:1180` | ידיים על ספסל מאחוריך, הורד גוף, דחוף למעלה. | ידיים על ספסל מאחוריכם, הורידו את הגוף, דחפו למעלה. |
| `src/data/builtInExercises.ts:1196` | הורד גוף עד מרפקים ב-90 מעלות, דחוף למעלה. | הורידו את הגוף עד מרפקים ב-90 מעלות, דחפו למעלה. |
| `src/data/builtInExercises.ts:1214` | כופף מוט לחזה, הורד לאט. | כופפו את המוט לחזה, הורידו לאט. |
| `src/data/builtInExercises.ts:1230` | החזק משקולות באחיזה ניטרלית (כפות פנימה), כופף למעלה. | החזיקו את המשקולות באחיזה ניטרלית (כפות פנימה), כופפו למעלה. |
| `src/data/builtInExercises.ts:1246` | ידיים על רפידה, כופף משקל למעלה. | ידיים על הרפידה, כופפו את המשקל למעלה. |
| `src/data/builtInExercises.ts:1262` | על ספסל נטוי, תן לידיים להשתלשל, כופף למעלה. | על ספסל נטוי, תנו לידיים להשתלשל, כופפו למעלה. |
| `src/data/builtInExercises.ts:1278` | בישיבה, מרפק על ירך פנימית, כופף למעלה וכווץ. | בישיבה, מרפק על ירך פנימית, כופפו למעלה וכווצו. |
| `src/data/builtInExercises.ts:1294` | אחיזה עליונה, כופף מוט למעלה. | אחיזה עליונה, כופפו את המוט למעלה. |
| `src/data/builtInExercises.ts:1310` | אמות על ספסל, כופף שורשי כף יד למעלה. | אמות על ספסל, כופפו את שורשי כפות הידיים למעלה. |
| `src/data/builtInExercises.ts:1343` | אל תתן למותניים לצנוח. | אל תתנו למותניים לצנוח. |
| `src/data/builtInExercises.ts:1360` | כווץ בטן. | כווצו את הבטן. |
| `src/data/builtInExercises.ts:1361` | שכב על הגב, הרם כתפיים מהרצפה. | שכבו על הגב, הרימו את הכתפיים מהרצפה. |
| `src/data/builtInExercises.ts:1377` | כרע בכבל, כופף למטה והבא מרפקים לירכיים. | כרעו מול הכבל, התכופפו למטה והביאו את המרפקים לירכיים. |
| `src/data/builtInExercises.ts:1392` | שלוט בנדנוד. | שלטו בנדנוד. |
| `src/data/builtInExercises.ts:1393` | תלה ממוט, הרם רגליים ל-90 מעלות. | היתלו על מוט, הרימו את הרגליים ל-90 מעלות. |
| `src/data/builtInExercises.ts:1409` | תלה ממוט, הבא ברכיים לחזה. | היתלו על מוט, הביאו את הברכיים לחזה. |
| `src/data/builtInExercises.ts:1425` | גלגל החוצה כמה שאפשר, משוך חזרה עם הליבה. | גלגלו החוצה כמה שאפשר, משכו חזרה עם הליבה. |
| `src/data/builtInExercises.ts:1441` | ישיבה בצורת V, סובב גוף מצד לצד. | ישיבה בצורת V, סובבו את הגוף מצד לצד. |
| `src/data/builtInExercises.ts:1457` | כבל גבוה/נמוך, משוך באלכסון לרוחב הגוף. | כבל גבוה/נמוך, משכו באלכסון לרוחב הגוף. |
| `src/data/builtInExercises.ts:1473` | נשוף לגמרי, משוך טבור לעמוד השדרה, החזק. | נשפו לגמרי, משכו את הטבור לעמוד השדרה, החזיקו. |
| `src/data/exercises/conditioning.ts:43` | משכו את הידית לחזה. בחזרה - הפוך. | משכו את הידית לחזה. בחזרה - בסדר הפוך. |
| `src/services/ai/core.ts:90` | היום עדיף מנוחה. חזור כשהמוכנות עולה. | היום עדיף מנוחה. חזרו כשהמוכנות עולה. |
| `src/services/ai/core.ts:91` | הורד בערך 15-20% מהעומס ושמור על טכניקה. | הורידו בערך 15-20% מהעומס ושמרו על טכניקה. |
| `src/services/ai/core.ts:92` | שמור על העומס הנוכחי והתמקד בביצוע נקי לפני שמעלים. | שמרו על העומס הנוכחי והתמקדו בביצוע נקי לפני שמעלים. |
| `src/services/ai/core.ts:95` | שמור על העומס הנוכחי והתמקד בביצוע נקי לפני שמעלים. | שמרו על העומס הנוכחי והתמקדו בביצוע נקי לפני שמעלים. |
| `src/services/ai/core.ts:102` | המלצה: העלה משקל ב-2.5% אם השלמת את כל החזרות בקלות בשבוע שעבר. אם לא הצלחת, שמור על אותו משקל. | המלצה: העלו משקל ב-2.5% אם השלמתם את כל החזרות בקלות בשבוע שעבר. אם לא הצלחתם, שמרו על אותו משקל. |
| `src/services/ai/core.ts:105` | שמור על טכניקה נכונה לפני שמוסיף משקל. | שמרו על טכניקה נכונה לפני שמוסיפים משקל. |
| `src/services/ai/core.ts:111` | שים דגש על חלבון בכל ארוחה. | שימו דגש על חלבון בכל ארוחה. |
| `src/services/ai/core.ts:114` | שאף ל-7-9 שעות שינה בכל לילה. הימנע ממסכים שעה לפני השינה. | שאפו ל-7-9 שעות שינה בכל לילה. הימנעו ממסכים שעה לפני השינה. |
| `src/services/ai/core.ts:116` | המשך להתאמן בעקביות, שמור על תזונה מאוזנת ומספיק שינה. | המשיכו להתאמן בעקביות, שמרו על תזונה מאוזנת ומספיק שינה. |
| `src/constants/exerciseClassification.ts:71` | beginner: 'מתחיל', | beginner: 'מתחילים', |
| `src/constants/exerciseClassification.ts:73` | expert: 'מתקדם', | expert: 'מתקדמים', |
