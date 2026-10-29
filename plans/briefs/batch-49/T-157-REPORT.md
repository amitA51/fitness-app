# T-157 REPORT: plural-voice copy sweep (trainee side)

Status: DONE, verified. Started 04:35, finished about 05:05.

## 1. What changed, in plain words
The trainee side of the app no longer speaks to the user as a man. Every visible button, hint, error, empty
state, toast, placeholder and screen-reader label in my files that said "הוסף", "שמור", "בחר", "נסה שוב",
"שלך" and similar now uses the app's gender-neutral voice:
- Buttons and aria-labels use the verbal noun: "הוסף סט" -> "הוספת סט", "שמור" -> "שמירה", "סגור" -> "סגירה",
  "בטל אימון" -> "ביטול אימון", "התחל אימון" -> "התחלת אימון", "נקה" -> "ניקוי", "הגדל/הפחת משקל" -> "הגדלת/הפחתת משקל".
- Sentences use the plural imperative: "נסה שוב" -> "נסו שוב", "בחר תרגיל" -> "בחרו תרגיל", "גרור כדי לשנות סדר" ->
  "גררו כדי לשנות סדר", "לחץ שוב למחיקה" -> "לחצו שוב למחיקה", exercise tips "שמור על הגב ישר" -> "שמרו על הגב ישר".
- "you/your" forms: "שלך / לך / עבורך / הסכמתך / חשבונך" -> "שלכם / לכם / עבורכם / הסכמתכם / חשבונכם".
- Legal texts (terms, privacy, coach terms): only the second-person forms changed ("אתה מצהיר" -> "אתם מצהירים",
  "התייעץ עם רופא" -> "התייעצו עם רופא", "זכויותיך" -> "זכויותיכם"). Meaning is unchanged. One wording change:
  "או שאת בהיריון" -> "או היריון", so the sentence keeps one voice ("אם יש לכם מצב רפואי קיים, פציעה או היריון").

Totals: 260 line edits in 77 source files, 20 test assertions in 13 unit-test files. Copy only: every source
file shows equal added/removed line counts in `git diff --numstat`, except `ConfirmExitOverlay.tsx` (+12/-8),
where Biome re-wrapped one ternary because "לסיים אימון?" made the line longer.

Left as is on purpose (not masculine-singular address): adjectives and third person ("אימון שמור", "הגוף מוכן",
"ההתקדמות תאבד", "חשבון מחובר", "לא מחובר" as a connection status), impersonal "צריך", nouns ("לחץ" = stress,
"העתק של" = copy of, "הזמן" = the time), slash forms that already include women ("מתאמן/ת", "מחובר/ת"),
code comments, and test fixtures that are not app copy.

## 2. Files touched
Source (77): src/pages/AccessibilityStatement.tsx, Dashboard.tsx, Login.tsx, Nutrition.tsx, Program.tsx, Templates.tsx,
WorkoutDetail.tsx; src/pages/admin/{AdminUsers,CoachRequestsPanel}.tsx; src/pages/billing/PaywallScreen.tsx;
src/pages/cardio/CardioDetail.tsx, src/pages/cardio/live/geoSource.ts; src/pages/community/CommunityFeed.tsx;
src/pages/nutrition/components/{AddMealModal,BarcodeScanner,CalorieHero,FoodLibrary,GoalsEditor,MealLog,MealPresetCard}.tsx,
src/pages/nutrition/components/shared/FoodSearchInput.tsx, src/pages/nutrition/hooks/useNutritionData.ts;
src/pages/progress/modals/{AddMeasurementModal,AddRecoveryModal,AddWeightModal}.tsx,
src/pages/progress/tabs/{MeasurementsSection,RecoveryTab,StrengthSection}.tsx;
src/pages/settings/sections/{GuidanceSection,ProfileEditSection}.tsx;
src/pages/templates/components/{CreateTemplateModal,TemplateCard,TemplateList,TemplateStates}.tsx;
src/components/billing/PremiumLock.tsx; src/components/community/{PostCard,PostComposer}.tsx;
src/components/dashboard/{ProgramCard,StartWorkoutSheet}.tsx; src/components/guidance/guidanceSteps.tsx;
src/components/nutrition/WaterTracker.tsx; src/components/pwa/PWAUpdatePrompt.tsx;
src/components/templates/EmbeddedTemplatePicker.tsx; src/components/ui/{AnnualPasswordInput,BottomNav}.tsx;
src/components/workout/{ExerciseReorder,ExerciseTutorial,QuickExerciseForm,WorkoutGoalSelector}.tsx,
src/components/workout/ExerciseSelector/index.tsx, src/components/workout/active/useWorkoutHandlers.ts,
src/components/workout/components/{AlternativesSheet,DraftConflictDialog,DropSetSheet,ExerciseDisplay,ExerciseFilter,
ExerciseNav,InlineRestTimer,PlanSetRow,RPEPicker,SetEditBottomSheet,SetInputCard,SupersetPicker,WorkoutAriaLive,
WorkoutHeader}.tsx, src/components/workout/core/OverlayErrorBoundary.tsx,
src/components/workout/history/WorkoutHistory.tsx, src/components/workout/hooks/useWorkoutSave.ts,
src/components/workout/overlays/{ConfirmExitOverlay,NumpadOverlay,PlateCalculatorOverlay,WorkoutSettingsOverlay}.tsx,
src/components/workout/reorder/{ExerciseReorderItem,SetEditRow}.tsx,
src/components/workout/states/{PreWorkoutScreen,WorkoutPlanScreen}.tsx; src/content/legal/legalDocs.ts.

Unit tests (13): src/components/dashboard/ProgramCard.test.tsx, src/components/workout/ExerciseLibraryTab.test.tsx,
src/components/workout/__tests__/ExerciseLibraryFilters.test.tsx, src/components/workout/components/AlternativesSheet.test.tsx,
src/components/workout/components/DraftConflictDialog.test.tsx, src/components/workout/reorder/ExerciseReorderItem.test.tsx,
src/components/workout/sheetDragAdoption.test.tsx, src/pages/admin/__tests__/AdminUsers.test.tsx,
src/pages/admin/__tests__/CoachRequestsPanel.test.tsx, src/pages/cardio/detail/__tests__/CardioDetail.test.tsx,
src/pages/nutrition/components/__tests__/GoalsEditor.test.tsx, src/pages/settings/sections/__tests__/ProfileEditSection.test.tsx,
src/pages/templates/components/CreateTemplateModal.test.tsx.
Each test edit only swaps the old string for the new one (same count as before, checked by the script).

Helper scripts and evidence (gitignored): visual-qa/b49/T-157/ (scan*.cjs, apply.cjs, apply-tests.cjs, shots*.cjs,
logs, screenshots).

## 3. Commands and real results
- `npx tsc --noEmit` -> exit 0, 0 errors in the whole project (so 0 in my files).
- `npx biome check <my 90 files>` -> first run: 1 format error in ConfirmExitOverlay.tsx. Fixed with
  `npx biome check --write src/components/workout/overlays/ConfirmExitOverlay.tsx`; re-run: "Checked 90 files. No fixes applied", exit 0.
- `npx vitest run <38 files>`: every unit test that directly imports a file I touched, plus the 13 edited tests,
  `src/test/no-emoji.test.ts`, `src/test/no-bare-origin-links.test.ts`, `src/components/guidance/guidanceSteps.test.ts`,
  `src/pages/legal/__tests__/LegalDocPage.pageShell.test.tsx` -> **38 files passed, 229 tests passed**, exit 0.
- Re-ran the three scanners after the sweep: the remaining hits are only the deliberate skips listed above.
- Browser pass, dev server `node node_modules/vite/bin/vite.js --port 3157 --strictPort --host 127.0.0.1`, two
  bounded scripts (4 s per action, 200 s cap, WaitForExit 220 s, vite stopped in `finally`), 390x844, light.
  I opened these screenshots myself: home (first-run), templates, settings (top), cardio, pre-workout ("האימון הראשון
  שלכם"), active workout ("הוספת סט" chip), finish dialog ("לסיים אימון?", "סיום ושמירה", "חזרה"), recovery tab
  ("עדכון", "התחלת דיווח", "עדיין לא דיווחתם על ההתאוששות שלכם"). No label overflows or wraps badly. The
  accessible names in the active workout read as intended (logged): "השהיית אימון", "סיום אימון",
  "הפחתת משקל", "הגדלת משקל", "משקל: 0 ק״ג — הקישו לעריכה", "הוספת סט לתרגיל", "הוספת תרגיל".

## 4. What I could NOT verify
- Nutrition screens: `/nutrition` redirects to home in this build (module off), so the add-meal, goals and
  barcode copy was not seen in a browser. Unit tests for GoalsEditor pass.
- Settings guidance row ("הצגה") and profile helper text: the settings page scrolls inside its own container
  and my scroll-into-view timed out. Not seen in a browser; ProfileEditSection tests pass.
- Onboarding: none of its strings changed (it was already plural). Screenshot taken, not reviewed in detail.
- The full suite was not run, as COMMON.md asks. A test that renders one of my components only through another
  module and asserts an old string would be missed. I searched every unit test for every old string (strict and
  loose match) and found none left besides comments and test fixtures.
- Dark theme not checked (brief: light only).

## 5. Needs from others / follow-ups, ranked
1. **T-161 (e2e)**: these e2e assertions use old labels and will fail or silently stop matching:
   - `e2e/journey-t099.spec.ts`: "התחל אימון" / "התחל אימון:" (405, 492, 496, 1467, 2010, 2012, 2154, 2224, 2662),
     "התחל תבנית" (491, 2009), "התחל אימון לפי התוכנית" (493, 2011), "הוסף תרגיל" / "הוסף תרגיל ראשון"
     (427, 1302, 2507, 2867), "נקה את הערך" (579), "הוסף 15 שניות" (770), "דלג על המנוחה" (786),
     "סיים אימון" (883), "סיים ושמור" / "שמור" (954), "צור תבנית חדשה" (1274, 2392, 2865), "חפש תרגיל"
     (1324, 2525, 2881), "התחל חדש" (1486, 2004), "סיים אימון?" (1552), "השהה אימון" (1557),
     "בטל אימון" (1974, 1976), "צור תבנית ראשונה" (2393), "הוסף תרגילים לתבנית:" (2154, 2475),
     "ערוך תבנית:" (2479), "נסה שוב" refusal detectors (1442, 1448, 2455, 2460: now never match, so a refusal
     would go unnoticed), `aria-label*="סגור"` (1102).
   - `e2e/settings-s20.spec.ts`: /התחל את האימון|התחל אימון|התחילו אימון/ (476, 1315, 1952; needs "התחלת"),
     "סגור" (547, 568, 1395), "בטל אימון" (576, 578, 1410, 1414), /הקש לעריכה/ (2011), "הוסף תרגיל" (2014).
   - `e2e/switch-parity-s27.spec.ts:363` and `e2e/visual-qa.spec.ts:154, 459, 575, 642`: the same start regex.
     `e2e/visual-qa.spec.ts:619` /בחר מהספרייה/, `:636` /התחל את האימון/.
   - `e2e/picker-chrome-qa.spec.ts:104` and `e2e/picker-density-qa.spec.ts:175`: "סגור".
   - `e2e/coach-walk.spec.ts`: no hits.
2. **src/data owner**: exercise instructions are still masculine singular ("הורד מוט לאמצע החזה", "שמור על הגב
   ישר"): about 31 lines in `src/data/builtInExercises.ts` and 1-3 each in `src/data/exercises/{calisthenics,
   accessories,core,homeBasics,machines,upperBody,lowerBody}.ts`. They show in the exercise tutorial.
3. **T-162**: `src/components/dashboard/TodaysWorkoutCard.tsx` still says "התחל אימון" and `התחל ${title}`
   (its test asserts /התחל רגליים/). Home's masthead now says "התחלת אימון", so the card should match.
   `src/pages/MyCoach.tsx` has 2 more hits.
4. **T-158**: `src/pages/coach/CoachClients.tsx:323, 343` "נקה סינון". The exercise library now says "ניקוי סינון".
5. **Outside every worker's list**: "רענן דף" in the error boundaries (asserted in
   `src/errors/__tests__/PageErrorBoundary.test.tsx:43` and `src/test/RootErrorBoundary.test.tsx:36`); a few
   strings in `src/services/running/knowledge.ts` (4), `src/services/running/goals.ts` (1),
   `src/services/ai/core.ts` (2), `src/constants/exerciseClassification.ts` (1), `src/AppRouter.tsx` (2).
   I did not check whether these are user-visible.
6. **Legal (lead / fitness-data)**: the text of terms, privacy and coach terms changed. The DB `content_hash` is
   sha256('<doc_type>|<version>') (`supabase/migrations/20260609000100_seed_legal_v1.sql`), not a hash of the
   text, so nothing re-prompts users and no check breaks. The docs are still `isDraft: true`. If the legal
   proof chain is fixed later, compute the hash from this text.
7. Small things I left alone because they are not gender issues: `src/pages/billing/PaywallScreen.tsx:197`
   misspells "אותכם" (should be "אתכם"); `src/pages/cardio/detail/__tests__/CardioDetail.test.tsx:111` asserts the
   absence of a string that exists nowhere in the app, so it always passes; Settings shows "מחובר/ת" for a
   signed-in user and "לא מחוברים לחשבון" for a guest; `תוכן שהעלית` in the terms is still singular (it is not
   masculine in writing).

## Table: every changed line (file:line, before, after)
Generated by `visual-qa/b49/T-157/apply.cjs`. Line numbers are BEFORE the edit; ConfirmExitOverlay.tsx lines after
202 moved by 4 after Biome's re-wrap.

Test assertions changed (old -> new): 'התחל את תוכנית האימון בת 12 השבועות' -> 'התחלת תוכנית ...';
/בחר מהספרייה/ -> /בחירה מהספרייה/ (x4); 'התחל חדש' -> 'התחלה חדשה' (x3); 'נקה את החיפוש' -> 'ניקוי החיפוש';
'נקה סינון' -> 'ניקוי סינון' (x4); 'גרור או השתמש בחצים...' -> 'גררו או השתמשו בחצים...'; 'סגור' -> 'סגירה'
(ExerciseReorder close); 'אין לך הרשאה לנהל משתמשים' -> 'אין לכם ...'; 'נסה שוב' -> 'נסו שוב' (x2);
'המרחק הארוך ביותר שלך' -> '... שלכם'; /חשב מהפרופיל/ -> /חישוב מהפרופיל/; '...בפרופיל שלך.' -> '...שלכם.';
/הוסף תרגיל/ -> /הוספת תרגיל/ (x4); 'חפש תרגיל' -> 'חיפוש תרגיל' (x2); /הסר Bench Press/ -> /הסרת Bench Press/;
'צור תבנית' -> 'יצירת תבנית'; 'שמור תבנית' -> 'שמירת תבנית'.

| file:line (before) | before | after |
|---|---|---|
| `src/pages/AccessibilityStatement.tsx:137` | אינו נגיש עבורך, | אינו נגיש עבורכם, |
| `src/pages/admin/AdminUsers.tsx:30` | אין לך הרשאה לנהל משתמשים | אין לכם הרשאה לנהל משתמשים |
| `src/pages/admin/AdminUsers.tsx:32` | נסה שוב | נסו שוב |
| `src/pages/admin/AdminUsers.tsx:34` | נסה שוב | נסו שוב |
| `src/pages/admin/AdminUsers.tsx:191` | נסה שוב | נסו שוב |
| `src/pages/admin/CoachRequestsPanel.tsx:32` | אין לך הרשאה לנהל בקשות | אין לכם הרשאה לנהל בקשות |
| `src/pages/admin/CoachRequestsPanel.tsx:32` | נסה שוב | נסו שוב |
| `src/pages/admin/CoachRequestsPanel.tsx:88` | נסה שוב | נסו שוב |
| `src/pages/billing/PaywallScreen.tsx:67` | ייצוא האימונים שלך ל-CSV | ייצוא האימונים שלכם ל-CSV |
| `src/pages/cardio/CardioDetail.tsx:210` | המרחק הארוך ביותר שלך: | המרחק הארוך ביותר שלכם: |
| `src/pages/cardio/live/geoSource.ts:64` | 'האימון שלך נמדד' | 'האימון שלכם נמדד' |
| `src/pages/community/CommunityFeed.tsx:275` | התוכן שלו לא יוצג לך. | התוכן שלו לא יוצג לכם. |
| `src/pages/community/CommunityFeed.tsx:399` | 'טען עוד' | 'הצגת עוד' |
| `src/pages/Dashboard.tsx:339` | 'התחל אימון' | 'התחלת אימון' |
| `src/pages/Dashboard.tsx:351` | 'התחל אימון' | 'התחלת אימון' |
| `src/pages/Login.tsx:116` | דלג לתוכן | דילוג לתוכן |
| `src/pages/nutrition/components/AddMealModal.tsx:104` | title="הוסף ארוחה" | title="הוספת ארוחה" |
| `src/pages/nutrition/components/AddMealModal.tsx:125` | שמור ארוחה{ | שמירת ארוחה{ |
| `src/pages/nutrition/components/AddMealModal.tsx:234` | aria-label="הוסף חצי מנה" | aria-label="הוספת חצי מנה" |
| `src/pages/nutrition/components/AddMealModal.tsx:199` | aria-label="הפחת חצי מנה" | aria-label="הפחתת חצי מנה" |
| `src/pages/nutrition/components/AddMealModal.tsx:267` | הסר | הסרה |
| `src/pages/nutrition/components/AddMealModal.tsx:410` | הקש להוספת מנה | הקישו להוספת מנה |
| `src/pages/nutrition/components/AddMealModal.tsx:411` | `הוסף ${food.name}` | `הוספת ${food.name}` |
| `src/pages/nutrition/components/BarcodeScanner.tsx:389` | aria-label="הוסף חצי מנה" | aria-label="הוספת חצי מנה" |
| `src/pages/nutrition/components/BarcodeScanner.tsx:367` | aria-label="הפחת חצי מנה" | aria-label="הפחתת חצי מנה" |
| `src/pages/nutrition/components/BarcodeScanner.tsx:413` | הוסף | הוספה |
| `src/pages/nutrition/components/CalorieHero.tsx:59` | ערוך יעדים | עריכת יעדים |
| `src/pages/nutrition/components/CalorieHero.tsx:78` | ערוך יעדים | עריכת יעדים |
| `src/pages/nutrition/components/FoodLibrary.tsx:235` | הוסף | הוספה |
| `src/pages/nutrition/components/GoalsEditor.tsx:205` | title="ערוך יעדים" | title="עריכת יעדים" |
| `src/pages/nutrition/components/GoalsEditor.tsx:225` | שמור יעדים | שמירת יעדים |
| `src/pages/nutrition/components/GoalsEditor.tsx:274` | חשב מהפרופיל (TDEE) | חישוב מהפרופיל (TDEE) |
| `src/pages/nutrition/components/MealLog.tsx:21` | 'הוסף ארוחה' | 'הוספת ארוחה' |
| `src/pages/nutrition/components/MealLog.tsx:66` | aria-label="מחק ארוחה" | aria-label="מחיקת ארוחה" |
| `src/pages/nutrition/components/MealPresetCard.tsx:114` | הוסף מהיר | הוספה מהירה |
| `src/pages/nutrition/components/shared/FoodSearchInput.tsx:22` | 'חפש מזון...' | 'חפשו מזון...' |
| `src/pages/nutrition/hooks/useNutritionData.ts:185` | label: 'בטל', | label: 'ביטול', |
| `src/pages/Nutrition.tsx:140` | &quot;הוסף ארוחה&quot; | &quot;הוספת ארוחה&quot; |
| `src/pages/Nutrition.tsx:328` | aria-label="הוסף ארוחה" | aria-label="הוספת ארוחה" |
| `src/pages/Program.tsx:370` | אפס את ההתקדמות בתוכנית | איפוס ההתקדמות בתוכנית |
| `src/pages/Program.tsx:377` | האימונים השמורים שלך לא יושפעו. | האימונים השמורים שלכם לא יושפעו. |
| `src/pages/Program.tsx:378` | confirmLabel="אפס" | confirmLabel="איפוס" |
| `src/pages/Program.tsx:427` | האימון הבא שלך | האימון הבא שלכם |
| `src/pages/Program.tsx:451` | 'התחל את האימון' | 'התחלת האימון' |
| `src/pages/Program.tsx:695` | התחל אימון זה | התחלת אימון זה |
| `src/pages/progress/modals/AddMeasurementModal.tsx:84` | label="שמור מידות" | label="שמירת מידות" |
| `src/pages/progress/modals/AddRecoveryModal.tsx:73` | label="שמור" | label="שמירה" |
| `src/pages/progress/modals/AddWeightModal.tsx:63` | label="שמור" | label="שמירה" |
| `src/pages/progress/tabs/MeasurementsSection.tsx:132` | הוסף מידות ראשונות | הוספת מידות ראשונות |
| `src/pages/progress/tabs/MeasurementsSection.tsx:147` | הוסף מדידה | הוספת מדידה |
| `src/pages/progress/tabs/RecoveryTab.tsx:71` | ציון ההתאוששות שלך עומד על | ציון ההתאוששות שלכם עומד על |
| `src/pages/progress/tabs/RecoveryTab.tsx:101` | עדכן | עדכון |
| `src/pages/progress/tabs/RecoveryTab.tsx:198` | עדיין לא דיווחת על ההתאוששות שלך | עדיין לא דיווחתם על ההתאוששות שלכם |
| `src/pages/progress/tabs/RecoveryTab.tsx:201` | התחל דיווח | התחלת דיווח |
| `src/pages/progress/tabs/StrengthSection.tsx:465` | 'הצג פחות' | 'הצגת פחות' |
| `src/pages/progress/tabs/StrengthSection.tsx:468` | הצג הכל · | הצגת הכל · |
| `src/pages/settings/sections/ProfileEditSection.tsx:416` | לצפות בפרופיל שלך. | לצפות בפרופיל שלכם. |
| `src/pages/settings/sections/GuidanceSection.tsx:25` | aria-label="הצג הדרכה מחדש" | aria-label="הצגת ההדרכה מחדש" |
| `src/pages/settings/sections/GuidanceSection.tsx:27` | הצג | הצגה |
| `src/pages/templates/components/CreateTemplateModal.tsx:133` | 'תן שם לתבנית' | 'תנו שם לתבנית' |
| `src/pages/templates/components/CreateTemplateModal.tsx:145` | נסה שוב. | נסו שוב. |
| `src/pages/templates/components/CreateTemplateModal.tsx:145` | נסה שוב. | נסו שוב. |
| `src/pages/templates/components/CreateTemplateModal.tsx:306` | `הסר ${ex.exerciseName}` | `הסרת ${ex.exerciseName}` |
| `src/pages/templates/components/CreateTemplateModal.tsx:334` | 'הוסף תרגיל ראשון' : 'הוסף תרגיל' | 'הוספת תרגיל ראשון' : 'הוספת תרגיל' |
| `src/pages/templates/components/CreateTemplateModal.tsx:365` | בחר תרגיל | בחרו תרגיל |
| `src/pages/templates/components/CreateTemplateModal.tsx:376` | aria-label="סגור את רשימת התרגילים" | aria-label="סגירת רשימת התרגילים" |
| `src/pages/templates/components/CreateTemplateModal.tsx:385` | placeholder="חפש תרגיל…" | placeholder="חפשו תרגיל…" |
| `src/pages/templates/components/CreateTemplateModal.tsx:386` | aria-label="חפש תרגיל" | aria-label="חיפוש תרגיל" |
| `src/pages/templates/components/CreateTemplateModal.tsx:417` | נסה שם אחר. | נסו שם אחר. |
| `src/pages/templates/components/CreateTemplateModal.tsx:514` | isEditing ? 'שמור תבנית' : 'צור תבנית' | isEditing ? 'שמירת תבנית' : 'יצירת תבנית' |
| `src/pages/templates/components/TemplateCard.tsx:175` | `הוסף תרגילים לתבנית: ${template.name}` : `התחל אימון: ${template.name}` | `הוספת תרגילים לתבנית: ${template.name}` : `התחלת אימון: ${template.name}` |
| `src/pages/templates/components/TemplateCard.tsx:181` | הוסף תרגילים | הוספת תרגילים |
| `src/pages/templates/components/TemplateCard.tsx:186` | התחל אימון | התחלת אימון |
| `src/pages/templates/components/TemplateCard.tsx:201` | `ערוך תבנית:  | `עריכת תבנית:  |
| `src/pages/templates/components/TemplateCard.tsx:217` | 'הסר ממועדפים' : 'הוסף למועדפים' | 'הסרה ממועדפים' : 'הוספה למועדפים' |
| `src/pages/templates/components/TemplateCard.tsx:242` | `שכפל תבנית:  | `שכפול תבנית:  |
| `src/pages/templates/components/TemplateCard.tsx:260` | `מחק תבנית:  | `מחיקת תבנית:  |
| `src/pages/templates/components/TemplateList.tsx:79` | לחץ על הכפתור, תן לתבנית שם והוסף לה תרגילים. | לחצו על הכפתור, תנו לתבנית שם והוסיפו לה תרגילים. |
| `src/pages/templates/components/TemplateList.tsx:88` | צור תבנית ראשונה | יצירת תבנית ראשונה |
| `src/pages/templates/components/TemplateStates.tsx:53` | נסה שוב | נסו שוב |
| `src/pages/templates/components/TemplateStates.tsx:56` | נסה שוב | נסו שוב |
| `src/pages/Templates.tsx:75` | aria-label="צור תבנית חדשה" | aria-label="יצירת תבנית חדשה" |
| `src/pages/Templates.tsx:107` | &quot;התחל אימון&quot; פותח את האימון לפי התבנית. &quot;ערוך&quot; מוסיף ומוריד | &quot;התחלת אימון&quot; פותחת את האימון לפי התבנית. &quot;עריכה&quot; מוסיפה ומורידה |
| `src/pages/WorkoutDetail.tsx:429` | 'נסה להוסיף סט | 'נסו להוסיף סט |
| `src/pages/WorkoutDetail.tsx:431` | 'המשך לעקוב אחר ההתקדמות שלך לאורך זמן.' | 'המשיכו לעקוב אחר ההתקדמות שלכם לאורך זמן.' |
| `src/pages/WorkoutDetail.tsx:504` | שתף אימון | שיתוף אימון |
| `src/pages/WorkoutDetail.tsx:525` | שתף אימון | שיתוף אימון |
| `src/components/billing/PremiumLock.tsx:159` | שדרג/י לפרו | שדרגו לפרו |
| `src/components/billing/PremiumLock.tsx:182` | גלה עוד | גלו עוד |
| `src/components/community/PostCard.tsx:380` | 'בטל לייק' | 'ביטול לייק' |
| `src/components/community/PostCard.tsx:514` | התוכן שלו לא יוצג לך. | התוכן שלו לא יוצג לכם. |
| `src/components/community/PostComposer.tsx:167` | aria-label="שלח פוסט" | aria-label="שליחת פוסט" |
| `src/components/community/PostComposer.tsx:193` | <span>שלח</span> | <span>שליחה</span> |
| `src/components/dashboard/ProgramCard.tsx:204` | פתח | פתיחה |
| `src/components/dashboard/ProgramCard.tsx:220` | aria-label="התחל את תוכנית האימון בת 12 השבועות" | aria-label="התחלת תוכנית האימון בת 12 השבועות" |
| `src/components/dashboard/StartWorkoutSheet.tsx:124` | title="התחל אימון" | title="התחלת אימון" |
| `src/components/guidance/guidanceSteps.tsx:36` | לחצו סיים אימון. | לחצו סיום אימון. |
| `src/components/nutrition/WaterTracker.tsx:322` | aria-label="הסר כוס מים" | aria-label="הסרת כוס מים" |
| `src/components/nutrition/WaterTracker.tsx:341` | `הוסף כוס ( | `הוספת כוס ( |
| `src/components/nutrition/WaterTracker.tsx:363` | `הוסף ${amount} מ״ל` | `הוספת ${amount} מ״ל` |
| `src/components/pwa/PWAUpdatePrompt.tsx:96` | רענן | רענון |
| `src/components/templates/EmbeddedTemplatePicker.tsx:52` | `בחר תבנית ${ | `בחירת תבנית ${ |
| `src/components/templates/EmbeddedTemplatePicker.tsx:189` | צור תבנית במסך התבניות | צרו תבנית במסך התבניות |
| `src/components/ui/AnnualPasswordInput.tsx:126` | 'הסתר סיסמה' : 'הצג סיסמה' | 'הסתרת סיסמה' : 'הצגת סיסמה' |
| `src/components/ui/BottomNav.tsx:476` | 'האימון האישי שלך' | 'האימון האישי שלכם' |
| `src/components/workout/active/useWorkoutHandlers.ts:187` | label: 'בטל', | label: 'ביטול', |
| `src/components/workout/components/AlternativesSheet.tsx:180` | בחר מהספרייה | בחירה מהספרייה |
| `src/components/workout/components/DraftConflictDialog.tsx:125` | התחל חדש —  | התחלה חדשה —  |
| `src/components/workout/components/DraftConflictDialog.tsx:154` | התחל חדש | התחלה חדשה |
| `src/components/workout/components/DropSetSheet.tsx:119` | שמור | שמירה |
| `src/components/workout/components/DropSetSheet.tsx:212` | aria-label="הגדל משקל" | aria-label="הגדלת משקל" |
| `src/components/workout/components/DropSetSheet.tsx:250` | aria-label="הגדל חזרות" | aria-label="הגדלת חזרות" |
| `src/components/workout/components/DropSetSheet.tsx:188` | aria-label="הפחת משקל" | aria-label="הפחתת משקל" |
| `src/components/workout/components/DropSetSheet.tsx:233` | aria-label="הפחת חזרות" | aria-label="הפחתת חזרות" |
| `src/components/workout/components/DropSetSheet.tsx:262` | `מחק מקטע ${ | `מחיקת מקטע ${ |
| `src/components/workout/components/DropSetSheet.tsx:300` | הוסף מקטע | הוספת מקטע |
| `src/components/workout/components/ExerciseDisplay.tsx:649` | label: 'בטל סופרסט', | label: 'ביטול סופרסט', |
| `src/components/workout/components/ExerciseDisplay.tsx:919` | הוסף סט | הוספת סט |
| `src/components/workout/components/ExerciseDisplay.tsx:983` | aria-label="דלג על סט החימום" | aria-label="דילוג על סט החימום" |
| `src/components/workout/components/ExerciseDisplay.tsx:986` | דלג על סט החימום | דילוג על סט החימום |
| `src/components/workout/components/ExerciseDisplay.tsx:1235` | label="הוסף סט" | label="הוספת סט" |
| `src/components/workout/components/ExerciseDisplay.tsx:1240` | ariaLabel="הוסף סט לתרגיל" | ariaLabel="הוספת סט לתרגיל" |
| `src/components/workout/components/ExerciseDisplay.tsx:1267` | ariaLabel="בטל סט אחרון" | ariaLabel="ביטול סט אחרון" |
| `src/components/workout/components/ExerciseFilter.tsx:176` | aria-label="נקה את החיפוש" | aria-label="ניקוי החיפוש" |
| `src/components/workout/components/ExerciseFilter.tsx:253` | aria-label="נקה סינון" | aria-label="ניקוי סינון" |
| `src/components/workout/components/ExerciseNav.tsx:234` | aria-label="הוסף תרגיל" | aria-label="הוספת תרגיל" |
| `src/components/workout/components/InlineRestTimer.tsx:222` | 'כווץ את טיימר המנוחה' : 'הרחב את טיימר המנוחה' | 'כיווץ טיימר המנוחה' : 'הרחבת טיימר המנוחה' |
| `src/components/workout/components/InlineRestTimer.tsx:353` | aria-label="הפחת 15 שניות" | aria-label="הפחתת 15 שניות" |
| `src/components/workout/components/InlineRestTimer.tsx:379` | aria-label="הוסף 15 שניות" | aria-label="הוספת 15 שניות" |
| `src/components/workout/components/InlineRestTimer.tsx:405` | aria-label="דלג על המנוחה" | aria-label="דילוג על המנוחה" |
| `src/components/workout/components/InlineRestTimer.tsx:420` | דלג | דילוג |
| `src/components/workout/components/InlineRestTimer.tsx:518` | התחל את הסט הבא | התחלת הסט הבא |
| `src/components/workout/components/PlanSetRow.tsx:68` | `הפחת ${ariaLabel}` | `הפחתת ${ariaLabel}` |
| `src/components/workout/components/PlanSetRow.tsx:103` | `הוסף ${ariaLabel}` | `הוספת ${ariaLabel}` |
| `src/components/workout/components/PlanSetRow.tsx:209` | `הסר סט ${ | `הסרת סט ${ |
| `src/components/workout/components/RPEPicker.tsx:126` | בחר ערך | בחרו ערך |
| `src/components/workout/components/SetEditBottomSheet.tsx:221` | aria-label="הגדל משקל" | aria-label="הגדלת משקל" |
| `src/components/workout/components/SetEditBottomSheet.tsx:282` | aria-label="הגדל חזרות" | aria-label="הגדלת חזרות" |
| `src/components/workout/components/SetEditBottomSheet.tsx:188` | aria-label="הפחת משקל" | aria-label="הפחתת משקל" |
| `src/components/workout/components/SetEditBottomSheet.tsx:250` | aria-label="הפחת חזרות" | aria-label="הפחתת חזרות" |
| `src/components/workout/components/SetEditBottomSheet.tsx:366` | שמור | שמירה |
| `src/components/workout/components/SetInputCard.tsx:130` | `הפחת ${label}` | `הפחתת ${label}` |
| `src/components/workout/components/SetInputCard.tsx:168` | `הגדל ${label}` | `הגדלת ${label}` |
| `src/components/workout/components/SetInputCard.tsx:211` | — הקש לעריכה | — הקישו לעריכה |
| `src/components/workout/components/SetInputCard.tsx:297` | `השתמש בערך הקודם  | `שימוש בערך הקודם  |
| `src/components/workout/components/SupersetPicker.tsx:150` | aria-label="סגור" | aria-label="סגירה" |
| `src/components/workout/components/WorkoutAriaLive.tsx:16` | 'המנוחה הסתיימה, התחל סט' | 'המנוחה הסתיימה, התחילו סט' |
| `src/components/workout/components/WorkoutHeader.tsx:197` | 'בטל אימון' | 'ביטול אימון' |
| `src/components/workout/components/WorkoutHeader.tsx:300` | 'השהה אימון' | 'השהיית אימון' |
| `src/components/workout/components/WorkoutHeader.tsx:339` | 'סיים אימון' | 'סיום אימון' |
| `src/components/workout/core/OverlayErrorBoundary.tsx:51` | האימון שלך לא נפגע. | האימון שלכם לא נפגע. |
| `src/components/workout/core/OverlayErrorBoundary.tsx:57` | סגור וחזור לאימון | סגירה וחזרה לאימון |
| `src/components/workout/ExerciseReorder.tsx:223` | 'בחר תרגילים לסופרסט' | 'בחרו תרגילים לסופרסט' |
| `src/components/workout/ExerciseReorder.tsx:289` | 'בחר תרגילים לסופרסט' | 'בחרו תרגילים לסופרסט' |
| `src/components/workout/ExerciseReorder.tsx:299` | 'גרור כדי לשנות סדר' | 'גררו כדי לשנות סדר' |
| `src/components/workout/ExerciseReorder.tsx:331` | צור סופרסט | יצירת סופרסט |
| `src/components/workout/ExerciseReorder.tsx:343` | aria-label="צור סופרסט" | aria-label="יצירת סופרסט" |
| `src/components/workout/ExerciseReorder.tsx:380` | שמור | שמירה |
| `src/components/workout/ExerciseReorder.tsx:395` | 'בטל' : 'סגור' | 'ביטול' : 'סגירה' |
| `src/components/workout/ExerciseReorder.tsx:482` | הוסף תרגילים באימון | הוסיפו תרגילים באימון |
| `src/components/workout/ExerciseSelector/index.tsx:327` | aria-label="סגור" | aria-label="סגירה" |
| `src/components/workout/ExerciseTutorial.tsx:193` | 'שכב על הספסל | 'שכבו על הספסל |
| `src/components/workout/ExerciseTutorial.tsx:194` | 'אחז ברוחב כתפיים וחצי, | 'אחזו ברוחב כתפיים וחצי, |
| `src/components/workout/ExerciseTutorial.tsx:195` | 'הורד את המוט לאמצע החזה בשליטה' | 'הורידו את המוט לאמצע החזה בשליטה' |
| `src/components/workout/ExerciseTutorial.tsx:196` | 'דחף למעלה בקו ישר | 'דחפו למעלה בקו ישר |
| `src/components/workout/ExerciseTutorial.tsx:199` | 'שמור על הגב צמוד לספסל' | 'שמרו על הגב צמוד לספסל' |
| `src/components/workout/ExerciseTutorial.tsx:200` | 'אל תנעל את המרפקים לחלוטין' | 'אל תנעלו את המרפקים לחלוטין' |
| `src/components/workout/ExerciseTutorial.tsx:204` | 'עמוד ברוחב כתפיים, מוט | 'עמדו ברוחב כתפיים, מוט |
| `src/components/workout/ExerciseTutorial.tsx:206` | 'רד עד שהירכיים | 'רדו עד שהירכיים |
| `src/components/workout/ExerciseTutorial.tsx:207` | 'שמור על הגב ישר, משקל על העקבים' | 'שמרו על הגב ישר, משקל על העקבים' |
| `src/components/workout/ExerciseTutorial.tsx:208` | 'דחף דרך העקבים, אל תנעל את הברכיים' | 'דחפו דרך העקבים, אל תנעלו את הברכיים' |
| `src/components/workout/ExerciseTutorial.tsx:211` | 'עמוד קרוב למוט, | 'עמדו קרוב למוט, |
| `src/components/workout/ExerciseTutorial.tsx:212` | 'אחז ברוחב כתפיים, שמור על זווית ישרה בגב' | 'אחזו ברוחב כתפיים, שמרו על זווית ישרה בגב' |
| `src/components/workout/ExerciseTutorial.tsx:213` | 'הרם עם הרגליים, שמור על הגב ישר' | 'הרימו עם הרגליים, שמרו על הגב ישר' |
| `src/components/workout/ExerciseTutorial.tsx:214` | 'נעל את הירכיים, כתפיים לאחור' | 'נעלו את הירכיים, כתפיים לאחור' |
| `src/components/workout/ExerciseTutorial.tsx:217` | 'אל תעגל את הגב - זו | 'אל תעגלו את הגב - זו |
| `src/components/workout/ExerciseTutorial.tsx:218` | 'השתמש בחגורת אימון למשקולות כבדות' | 'השתמשו בחגורת אימון למשקולות כבדות' |
| `src/components/workout/ExerciseTutorial.tsx:331` | לא הצלחתי לענות כרגע. נסה שוב. | לא הצלחתי לענות כרגע. נסו שוב. |
| `src/components/workout/ExerciseTutorial.tsx:461` | aria-label="סגור את המאמן" | aria-label="סגירת המאמן" |
| `src/components/workout/history/WorkoutHistory.tsx:656` | התחל את האימון הראשון | התחילו את האימון הראשון |
| `src/components/workout/history/WorkoutHistory.tsx:659` | התחל עכשיו | התחילו עכשיו |
| `src/components/workout/history/WorkoutHistory.tsx:691` | התחל להתאמן כדי לרשום את האימון הראשון שלך | התחילו להתאמן כדי לרשום את האימון הראשון שלכם |
| `src/components/workout/hooks/useWorkoutSave.ts:296` | label: 'נסה שוב', | label: 'נסו שוב', |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:202` | 'סיים אימון?' | 'לסיים אימון?' |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:221` | 'האימון יישמר בהיסטוריה שלך' | 'האימון יישמר בהיסטוריה שלכם' |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:340` | 'יש לך סט אחד | 'יש לכם סט אחד |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:343` | יש לך <span | יש לכם <span |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:452` | 'סיים ושמור' | 'סיום ושמירה' |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:454` | 'בטל אימון' | 'ביטול אימון' |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:484` | שמור כתבנית | שמירה כתבנית |
| `src/components/workout/overlays/ConfirmExitOverlay.tsx:511` | חזור | חזרה |
| `src/components/workout/overlays/NumpadOverlay.tsx:211` | return 'מחק'; | return 'מחיקה'; |
| `src/components/workout/overlays/NumpadOverlay.tsx:336` | `הפחת ${inc}` | `הפחתת ${inc}` |
| `src/components/workout/overlays/NumpadOverlay.tsx:385` | `הוסף ${inc}` | `הוספת ${inc}` |
| `src/components/workout/overlays/NumpadOverlay.tsx:700` | aria-label="נקה את הערך" | aria-label="ניקוי הערך" |
| `src/components/workout/overlays/NumpadOverlay.tsx:702` | נקה | ניקוי |
| `src/components/workout/overlays/PlateCalculatorOverlay.tsx:110` | aria-label="סגור" | aria-label="סגירה" |
| `src/components/workout/overlays/PlateCalculatorOverlay.tsx:340` | aria-label="הפחת" | aria-label="הפחתה" |
| `src/components/workout/overlays/PlateCalculatorOverlay.tsx:388` | aria-label="הגדל" | aria-label="הגדלה" |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:184` | aria-label="סגור" | aria-label="סגירה" |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:243` | label="שמור מסך דלוק" | label="השארת מסך דלוק" |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:280` | description="התחל מנוחה | description="התחלת מנוחה |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:286` | description="הוסף סט חדש | description="הוספת סט חדש |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:328` | label="הצג הנחיות | label="הצגת הנחיות |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:338` | label="הצג הנחיות | label="הצגת הנחיות |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:403` | description="הצג  | description="הצגת  |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:409` | description="הצג  | description="הצגת  |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:415` | description="הצג  | description="הצגת  |
| `src/components/workout/overlays/WorkoutSettingsOverlay.tsx:421` | description="הצג  | description="הצגת  |
| `src/components/workout/QuickExerciseForm.tsx:175` | aria-label="סגור" | aria-label="סגירה" |
| `src/components/workout/QuickExerciseForm.tsx:240` | >בחר (אופציונלי)< | >בחרו (אופציונלי)< |
| `src/components/workout/QuickExerciseForm.tsx:317` | שמור לרשימה שלי | שמירה לרשימה שלי |
| `src/components/workout/QuickExerciseForm.tsx:341` | הוסף תרגיל | הוספת תרגיל |
| `src/components/workout/reorder/ExerciseReorderItem.tsx:118` | `גרור או השתמש בחצים לשינוי סדר | `גררו או השתמשו בחצים לשינוי סדר |
| `src/components/workout/reorder/ExerciseReorderItem.tsx:295` | 'כווץ' : 'הרחב' | 'כיווץ' : 'הרחבה' |
| `src/components/workout/reorder/ExerciseReorderItem.tsx:325` | aria-label="מחק תרגיל" | aria-label="מחיקת תרגיל" |
| `src/components/workout/reorder/ExerciseReorderItem.tsx:415` | לחץ שוב למחיקה | לחצו שוב למחיקה |
| `src/components/workout/reorder/SetEditRow.tsx:337` | שמור | שמירה |
| `src/components/workout/reorder/SetEditRow.tsx:442` | 'מחק סט' | 'מחיקת סט' |
| `src/components/workout/states/PreWorkoutScreen.tsx:295` | aria-label="סגור וחזור למסך הבית" | aria-label="סגירה וחזרה למסך הבית" |
| `src/components/workout/states/PreWorkoutScreen.tsx:500` | האימון הראשון שלך | האימון הראשון שלכם |
| `src/components/workout/states/PreWorkoutScreen.tsx:565` | `התחל את האימון שהמאמן הקצה:  | `התחלת האימון שהמאמן הקצה:  |
| `src/components/workout/states/PreWorkoutScreen.tsx:626` | `התחל את היום הנוכחי בתוכנית האימון:  | `התחלת היום הנוכחי בתוכנית האימון:  |
| `src/components/workout/states/PreWorkoutScreen.tsx:689` | התבניות שלך | התבניות שלכם |
| `src/components/workout/states/PreWorkoutScreen.tsx:736` | `התחל תבנית  | `התחלת תבנית  |
| `src/components/workout/states/WorkoutPlanScreen.tsx:261` | הוסף תרגיל כדי להתחיל לתכנן | הוסיפו תרגיל כדי להתחיל לתכנן |
| `src/components/workout/states/WorkoutPlanScreen.tsx:332` | `הסר ${ex.name} מהתוכנית` | `הסרת ${ex.name} מהתוכנית` |
| `src/components/workout/states/WorkoutPlanScreen.tsx:403` | הוסף סט | הוספת סט |
| `src/components/workout/states/WorkoutPlanScreen.tsx:456` | הוסף תרגיל | הוספת תרגיל |
| `src/components/workout/states/WorkoutPlanScreen.tsx:477` | aria-label="התחל אימון לפי התוכנית" | aria-label="התחלת אימון לפי התוכנית" |
| `src/components/workout/states/WorkoutPlanScreen.tsx:480` | התחל אימון | התחלת אימון |
| `src/components/workout/states/WorkoutPlanScreen.tsx:505` | confirmLabel="הוסף לתוכנית" | confirmLabel="הוספה לתוכנית" |
| `src/components/workout/WorkoutGoalSelector.tsx:48` | >בחר מטרה< | >בחרו מטרה< |
| `src/components/workout/WorkoutGoalSelector.tsx:65` | ותעזור לך לעקוב | ותעזור לכם לעקוב |
| `src/components/workout/WorkoutGoalSelector.tsx:160` | סגור | סגירה |
| `src/content/legal/legalDocs.ts:62` | אם אינך מסכים לתנאי כלשהו — אנא הימנע משימוש באפליקציה. | אם אינכם מסכימים לתנאי כלשהו — אנא הימנעו משימוש באפליקציה. |
| `src/content/legal/legalDocs.ts:63` | בעת עדכון מהותי תתבקש לאשר | בעת עדכון מהותי תתבקשו לאשר |
| `src/content/legal/legalDocs.ts:69` | במדינת מגוריך | במדינת מגוריכם |
| `src/content/legal/legalDocs.ts:70` | בהרשמה אתה מצהיר כי הפרטים שמסרת נכונים וכי אתה כשיר משפטית | בהרשמה אתם מצהירים כי הפרטים שמסרתם נכונים וכי אתם כשירים משפטית |
| `src/content/legal/legalDocs.ts:77` | 'התייעץ עם רופא | 'התייעצו עם רופא |
| `src/content/legal/legalDocs.ts:77` | אם יש לך מצב רפואי קיים, פציעה, או שאת בהיריון. הפסק כל פעילות ופנה לעזרה רפואית | אם יש לכם מצב רפואי קיים, פציעה או היריון. הפסיקו כל פעילות ופנו לעזרה רפואית |
| `src/content/legal/legalDocs.ts:77` | על אחריותך בלבד | על אחריותכם בלבד |
| `src/content/legal/legalDocs.ts:83` | 'אתה אחראי לשמירת סודיות פרטי ההתחברות שלך ולכל פעילות המתבצעת בחשבונך. | 'אתם אחראים לשמירת סודיות פרטי ההתחברות שלכם ולכל פעילות המתבצעת בחשבונכם. |
| `src/content/legal/legalDocs.ts:88` | בעת השימוש באפליקציה אתה מתחייב שלא: | בעת השימוש באפליקציה אתם מתחייבים שלא: |
| `src/content/legal/legalDocs.ts:99` | האחריות לתוכן שתפרסם היא שלך בלבד. | האחריות לתוכן שתפרסמו היא שלכם בלבד. |
| `src/content/legal/legalDocs.ts:129` | את גישתך לאפליקציה | את גישתכם לאפליקציה |
| `src/content/legal/legalDocs.ts:129` | באפשרותך למחוק את חשבונך בכל עת | באפשרותכם למחוק את חשבונכם בכל עת |
| `src/content/legal/legalDocs.ts:157` | ומהן זכויותיך. אנו מחויבים להגנה על פרטיותך | ומהן זכויותיכם. אנו מחויבים להגנה על פרטיותכם |
| `src/content/legal/legalDocs.ts:166` | בכפוף להסכמתך) | בכפוף להסכמתכם) |
| `src/content/legal/legalDocs.ts:183` | רק לאחר הסכמתך) | רק לאחר הסכמתכם) |
| `src/content/legal/legalDocs.ts:202` | את המידע האישי שלך ואיננו | את המידע האישי שלכם ואיננו |
| `src/content/legal/legalDocs.ts:202` | CCPA, באפשרותך לממש | CCPA, באפשרותכם לממש |
| `src/content/legal/legalDocs.ts:206` | heading: 'זכויותיך', | heading: 'זכויותיכם', |
| `src/content/legal/legalDocs.ts:207` | בכפוף לדין החל, באפשרותך לממש | בכפוף לדין החל, באפשרותכם לממש |
| `src/content/legal/legalDocs.ts:209` | עותק של המידע שלך ( | עותק של המידע שלכם ( |
| `src/content/legal/legalDocs.ts:211` | מחיקת חשבונך והמידע שלך ( | מחיקת חשבונכם והמידע שלכם ( |
| `src/content/legal/legalDocs.ts:218` | כל עוד חשבונך פעיל | כל עוד חשבונכם פעיל |
| `src/content/legal/legalDocs.ts:230` | רק לאחר קבלת הסכמתך. באפשרותך לנהל | רק לאחר קבלת הסכמתכם. באפשרותכם לנהל |
| `src/content/legal/legalDocs.ts:256` | כמאמן, אתה האחראי הבלעדי לתוכן, לבטיחות ולהתאמה של תוכניות האימון והתזונה שאתה מספק למתאמנים. עליך להחזיק | כמאמנים, אתם האחראים הבלעדיים לתוכן, לבטיחות ולהתאמה של תוכניות האימון והתזונה שאתם מספקים למתאמנים. עליכם להחזיק |
| `src/content/legal/legalDocs.ts:262` | בעת גישה לנתוני מתאמנים אתה מעבד מידע אישי ומתחייב לשמור | בעת גישה לנתוני מתאמנים אתם מעבדים מידע אישי ומתחייבים לשמור |
