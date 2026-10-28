# T-149 REPORT — less visual load (Home, Progress, Nutrition)

Status: DONE (2026-10-28 23:55 → 2026-10-29 00:42). All 5 units finished. Checks on my files are green.

## 1. What changed (before → after, in plain words)

**Home (Dashboard)**
- The coach's workout for today (the "האימון של היום" card) now comes first, above the generic "התחל אימון"
  button. Before, it sat under the button and under the first-use hint.
- The seven-day strip (which days you trained this week) now sits inside the "השבוע" card, in place of the thin
  progress bar. Before, the strip was in a separate "יומן אימונים" card ~1,100px down with week paging and a
  hint line. That separate card is gone. Older weeks are one tap away: "כל ההיסטוריה" in the week card opens
  Progress → אימונים → היסטוריה, the same link the old card had.
- The program card shows under the week card only while a program is actually running (today's plan). When no
  program is running it is an invitation, so it moved to the bottom of the page. Before, it took the
  second-best spot for everyone, including runners who had never lifted.
- The runner's "הריצה הבאה" row is now fully visible in the first screen (before, the fold cut it).
- Page length at 390px: strength trainee 1,322 → 1,111px, runner 1,344 → 1,145px. The first-run screen for a
  brand-new user is unchanged (924px). It already answers "what now".

**Progress (סקירה)**
- The tab opens with one answer in large type: "אתם מתקדמים" plus one line of evidence ("דדליפט +13 ק״ג מול 4
  השבועות הקודמים"), or "נתקעתם ב{תרגיל}" plus "אותו משקל כמו ב-4 השבועות הקודמים" / "ירידה של N ק״ג…",
  plus how many other lifts are rising. Directly under it is the existing lift card with the numbers. Before,
  the tab opened on an attendance sentence ("השלמתם 2 אימונים השבוע…"), and the lift trend was the 4th block.
- When no lift can be compared yet (a runner, a new lifter), the old attendance sentence still opens the tab.
  Nothing is claimed without data.
- Body → Weight with no weigh-ins: the big empty card became one row, "עדיין לא תועד משקל" with a
  "הוסיפו משקל" button. The button copy changed from "הוסף משקל" to "הוסיפו משקל" (the app's plural voice) in
  both places it appears. The weight chart already hid itself below 2 entries.

**Nutrition**
- The 7-day calorie chart and the 7-day water chart now sit behind one closed row, "7 הימים האחרונים". Before,
  they were two full cards under the meal log. Page length: 2,306 → 1,845px. Today's ring, the macros, water,
  the log and the add button are unchanged and still first.
- **The nutrition screen is switched off in the product** (`src/constants/featureFlags.ts:47`,
  `NUTRITION_TRAINEE_UI_ENABLED = false`, so `/nutrition` redirects home). This change only shows once that
  flag is turned on.

### Above the fold, 390x844 (bottom nav covers ~76px, so the fold is ~768px)
| Screen / user | Before | After |
|---|---|---|
| Home / strength | header, start button, week count, program PROMO, half of last workout. No day strip | header, start button, week count WITH day strip, last workout, templates heading |
| Home / runner | header, start button, week count, strength-program promo, 2/3 of "הריצה הבאה" | header, start button, week count + day strip, "הריצה הבאה" (whole), last run |
| Home / coached trainee | start button, then the coach's card | the coach's card first (code order. Not screenshotted, see 4) |
| Progress / strength | tabs, attendance sentence, week numbers, 8-week bars, part of the lift card | tabs, "אתם מתקדמים" + evidence, the whole lift card, week numbers |
| Progress / runner | unchanged (attendance sentence. Running is T-144's cardio section) | unchanged |
| Nutrition | date, hint, ring, macros, add button | same |

Counting headings + buttons + links over the whole page (`outline-before.json` / `outline-after.json`):
strength Home 21 → 18, runner Home 19 → 16. The count of items above the fold went UP on Home (10 → 17)
because the seven day cells are buttons and now sit in the first screen. That is the intended move.

## 2. Files touched
- `src/pages/Dashboard.tsx`: coach card moved to the top. Week strip passed into the week hero. Program card
  placed by `programActive`. "יומן אימונים" section, week-offset state and paging handlers removed. Skeleton
  updated to the new shape. TODAY / LATER insertion groups commented.
- `src/components/dashboard/WeekHero.tsx`: new optional `strip` (replaces the bar when given) and
  `historyAction` (link in the kicker row). The volume chip moved beside the "השבוע" kicker.
- `src/components/dashboard/WeeklyGrid.tsx`: new optional `compact` (day cells only, no paging row, no hint).
  Default unchanged.
- `src/components/dashboard/TodaysWorkoutCard.tsx`: dropped the card's own `marginTop: 20` (the page stack spaces it).
- `src/pages/progress/progressMetrics.ts`: new pure `progressAnswer()` + `ProgressAnswer` type.
- `src/pages/progress/tabs/OverviewTab.tsx`: `ProgressAnswerLine` + the reorder.
- `src/pages/progress/tabs/WeightSection.tsx`: one-row empty state. Copy "הוסיפו משקל".
- `src/pages/progress/tabs/BodyTab.tsx`: copy "הוסיפו משקל".
- `src/pages/Nutrition.tsx`: history charts inside `AdvancedSection` labelled "7 הימים האחרונים". Unused `FadeIn` import removed.
- NEW `src/pages/progress/__tests__/progressAnswer.test.ts`: 4 tests.
- Screenshots: `visual-qa/b47/T-149/` (112 PNGs + `outline-before.json`, `outline-after.json`, `outline-after-desktop.json`).

## 3. Commands and real results
- `npx tsc --noEmit` → exit 0, 0 errors (whole repo at 00:39. Earlier runs had errors only in other workers' test files).
- `npx biome format --write` + `npx biome check` on the 10 files above → "Checked 10 files. No fixes applied", 0 errors.
- `npx vitest run src/pages/progress src/components/dashboard src/pages/nutrition src/pages/__tests__/Dashboard.pageShell.test.tsx src/pages/__tests__/Nutrition.tablistRtl.test.tsx src/pages/__tests__/Progress.pageShell.test.tsx src/pages/__tests__/Progress.tablistRtl.test.tsx src/__tests__/nutritionRouteGuard.test.tsx`
  → **20 files, 185 tests passed**. No existing assertion needed changing.
- Screenshots: own script (Playwright, Chromium, he-IL, Asia/Jerusalem, reduced motion), Vite on 3149, server
  stopped in the same command each time. No browser session left open. playwright-cli was not used.

## Screenshots to open (all under `C:\Users\amit0\Desktop\fitness-app\visual-qa\b47\T-149\`)
Naming: `<persona>-<screen>-<light|dark>-<width>-<before|after>[-full].png`. Personas: new / strength / runner.
- Home, strength: `strength-home-light-390-before.png` ↔ `strength-home-light-390-after.png` (+ `-dark-`, `-full`)
- Home, runner: `runner-home-dark-390-before-full.png` ↔ `runner-home-dark-390-after-full.png`
- Progress, strength: `strength-progress-light-390-before.png` ↔ `strength-progress-light-390-after.png`
- Body tab, no weight (after only. The extra-state shot was added after the "before" run): `runner-progress-body-light-390-after.png`, `runner-progress-body-dark-390-after.png`
- Nutrition: `strength-nutrition-light-390-before-full.png` ↔ `strength-nutrition-light-390-after-full.png`
- Nutrition history opened: `strength-nutrition-history-open-light-390-after.png`, `...-dark-390-after.png`
- Desktop 1280 (after only): `strength-home-dark-1280-after-desktop.png`, `strength-progress-*-1280-after-desktop.png`, `runner-*-1280-after-desktop.png`

## 4. Not verified, and why
- **The coach card at the top of Home** is not in a screenshot. It renders only for a signed-in trainee whose
  coach scheduled today, and guest mode returns nothing. Checked by code order and by the existing
  `TodaysWorkoutCard.test.tsx` (green). No new service code was needed: it uses `getTodaysScheduledWorkouts`
  from `services/coach/scheduleService`.
- **Nutrition** was captured through a capture-only Vite config outside the repo
  (`C:\Users\amit0\workplace\kirocrew-workspace\subagent_3702b4e1b4c69a0e\vite.t149.config.mjs`). It swaps the
  feature-flag module for a stub with the flag on. In the shipped app the screen stays hidden.
- No "before" desktop shots: I added 1280px after the code had changed. The 1280 "after" shots show the 480px
  column as before.
- One "after" run showed Progress's error screen ("משהו השתבש בעמוד ההתקדמות") for the new user. A rerun with
  console + page-error logging showed no error and the normal empty state. Likely another worker's file
  mid-edit or a Vite reload, but I could not prove it. The lead's full gate should confirm.

## 5. Needs from others / follow-ups (ranked)
1. **`e2e/restdays-qa.spec.ts:155`** clicks "שבוע קודם" on Home. Home no longer pages weeks, so that capture
   step will not find the button. The step should move to the history screen or go (e2e owner / lead).
2. **Rest-day marking lost its hint on Home.** The day cells still toggle a rest day (their aria-label says
   "הקישו לסימון יום מנוחה"), but the one-line hint went with the old card. If the owner wants it findable, a
   one-time CoachMark is the light fix. I did not add one (not asked).
3. **Assigned-but-not-scheduled coach work** (`listMyAssignments` in `services/coach`) is not on Home. Only
   today's schedule is. A product decision is needed before Home shows it.
4. **Runner answer on Progress:** `progressAnswer()` covers lifts only. Runners still get the attendance
   sentence. A cardio answer (pace / distance trend) belongs to T-144's cardio code. The insertion point is the
   `answer ? … : <VerdictLine>` branch at the top of `OverviewTab`.
5. Insertion points left for others: Home `renderPopulatedBody()` has commented TODAY / LATER groups. Rule:
   add to TODAY only what changes the next hour. `WeekHero` takes `strip` / `historyAction` props.
   `AdvancedSection` (progress `SectionCard.tsx`) is the disclosure to reuse.

## Also noticed (not touched)
- Nutrition, dark mode: the calorie number inside the ring ("960" and "/ 2,500 KCAL") is close to invisible,
  dark on dark (`strength-nutrition-dark-390-before.png`). Pre-existing. The ring centre uses the
  `.number` / `.sub` classes.
- Nutrition 7-day calorie and water charts draw flat bars at every value (same before and after).
- Home week numeral: "2 / 3" renders as "2" on the right and "/ 3" on the left, so an RTL reader meets 2, 3, /.
  Pre-existing.
- Start button on Home says "תבנית מוכנה · או אימון ריק" to a runner who only runs.
- In my seed, meal names show "breakfast"/"lunch". That comes from my seed data, not an app bug.
