# T-165 report: coached trainee's home and "המאמן שלי" put the coach first

Status: DONE. The brief's Verify section is met. Time used: about 40 of the 75 minutes.

## 1. What changed (before -> after, plain words)

**Home, coached trainee with the coach's workout today**
- Before: under the coach's card "האימון של היום" came a big mint "בחרו תבנית מוכנה" (first-run) or the
  big mint "התחלת אימון" slab (returning). Both were louder than the coach's own small "התחילו" button.
  The header said "היום: התחילו אימון מהכפתור למטה".
- After: the coach's "התחילו" is the only strong button. The big mint button is replaced by one quiet
  line, "בחירת אימון אחר", which opens the same start sheet. The header says
  "היום: <שם האימון> מהמאמן". The first-run "לחצו על הכפתור למעלה" hint is hidden, since that button is gone.
- Guard: this happens only when the card itself reports a workout today (`onHasScheduleChange`). If the
  card failed or is still loading, the page keeps its usual start button.

**Home, coached trainee with nothing today**
- After: the header names what the coach planned next: "האימון הבא מהמאמן: <שם>, מחר" /
  "…, ביום שבת" / "…, ב־5 בנובמבר" (looks 14 days ahead). With nothing planned, it is the usual calm home.
  The first-run card no longer shows "יש לכם קוד מאמן?" to someone who already has a coach.

**Home, not coached:** unchanged. No new request: the shared, cached coach-link check says "nobody"
first, so the schedule is never read.

**"המאמן שלי"**
- Unread: the message button on the coach row shows the count (badge "2"). A screen reader hears
  "שליחת הודעה למאמן, 2 הודעות שלא נקראו", or "הודעה אחת שלא נקראה" for one. It uses the same count
  function as the bottom-nav badge.
- Errors: when the coach list fails to load, the trainee sees "לא ניתן לטעון את הנתונים…" with
  "נסו שוב". Before, the trainee saw "עדיין אין לכם מאמן" plus the connect-code form. The connect form
  now appears only after a read that worked and found no coach. Before, it also flashed during every
  load. A failed assignments read shows its own error, not "nothing sent yet".
- Home's "התחברות למאמן" card also stays hidden on a failed read instead of prompting a coached trainee.
- Page trim (cut or moved, and why):
  - MOVED: what the coach sent (notes, programs with the start button) now comes BEFORE the weekly
    check-in form. That form is about 1.3 screens tall and pushed the coach's sends below the fold.
  - CUT: the explainer paragraph "תוכניות האימון מופיעות במסך האימון. כאן מרוכזת היסטוריית כל מה
    שהמאמן שלח אליך." It explained the screen instead of helping. Half of it was wrong, because
    programs start right here. It was also in the singular ("אליך").
  - RENAMED: "היסטוריית שיוכים" -> "מה המאמן שלח"; empty title -> "המאמן עדיין לא שלח דבר".
    "שיוך" is our internal word, not the trainee's.
  - CUT with one coach: "מאת <מאמן>" on every card, because the coach row already names the only
    coach. With 2+ coaches it stays.
  - FIXED: the group-chat unread pill used `--fs-primary`/`--fs-accent`, which the coach inbox already
    documented as invisible in dark. It now uses `--btn-primary-*`, like the new badge.

## 2. Files touched
- `src/services/coach/relationshipService.ts`: `listMyCoaches(status, { throwOnError })`
- `src/services/coach/assignmentService.ts`: `listMyAssignments({ throwOnError })`. Both follow the
  existing `listCoachAssignments(clientId, { throwOnError })` opt-in. The default is still `[]`, so
  `ActiveWorkoutNew.tsx:153` and `useNutritionData.ts:347` (not mine) behave as before.
- `src/pages/MyCoach.tsx`: throwOnError reads, `knownNoCoach`, `useUnreadByCoach`, `UnreadBadge`,
  `unreadLabel`, section order and trim, `AssignmentCard.coachName: string | null`.
- `src/pages/Dashboard.tsx`: `useCoachPlan`, `pickCoachFocus`, `coachHeaderLine`, `upcomingDayLabel`,
  quiet start line, `FirstRunHero.hasCoach`, `FindCoachCard` throwOnError.
- Tests: `src/services/coach/__tests__/relationshipService.trainee.test.ts` (new),
  `src/services/coach/__tests__/assignmentService.guard.test.ts` (+3),
  `src/pages/__tests__/MyCoach.t165.test.tsx` (new), `src/pages/__tests__/Dashboard.coachFocus.test.tsx` (new).
- `src/services/coach/messageService.ts`: NOT edited. The existing `getUnreadCount(knownLinks)` is
  reused as is.
- Gitignored: `visual-qa/b50/T-165/` (`t165.spec.ts`, `pw.config.ts`, `run.ps1`, `run-walk.ps1`,
  screenshots, `result.txt`, logs).

## 3. Commands and real results
- `npx vitest run` on my 5 test files (MyCoach.t165, Dashboard.coachFocus, Dashboard.pageShell,
  relationshipService.trainee, assignmentService.guard): **5 files, 31 tests passed**.
- `npx tsc --noEmit`: exit 0, **0 errors** (whole repo at the time of the run).
- `npx biome check <my 8 files>`: exit 0, no fixes. `npx biome format <my 8 files>`: exit 0.
- Browser (`visual-qa/b50/T-165/run.ps1`, vite on 127.0.0.1:3165, fake backend, server stopped
  in the same call, 0 listeners on 3165 afterwards): **4 passed**. `result.txt`:
  - home-today masthead "היום: יום A: גוף מלא מהמאמן"; first-run hero false; mint "בחרו תבנית
    מוכנה" false; "בחירת אימון אחר" true.
  - home-next masthead "האימון הבא מהמאמן: יום A: גוף מלא, ביום שבת" (today is Thursday; +2 days).
  - my-coach button "שליחת הודעה למאמן, 2 הודעות שלא נקראו", badge "2"; badge light
    rgb(22,41,45) bg / rgb(67,199,165) text; dark rgb(77,220,187) bg / rgb(7,20,18) text.
  - my-coach-error (coach-list GET answered 500): SectionError true, "no coach" false, connect form false.
- Screenshots opened one by one: home-today light + dark, home-next light + dark, my-coach light
  (before and after the trim) + dark, my-coach-light-2, my-coach-error light + dark. All readable in both themes.
- Existing `e2e/trainee-walk.spec.ts` (T-163's file, run unchanged) on my port, output to
  `visual-qa/b50/T-165/walk/`: **7 passed (1.6 m)**. Its `getByRole('button', { name: 'שליחת הודעה
  למאמן' })` still matches, because Playwright matches the name as a substring.

## 4. Not verified
- A real phone (Android/iPhone). Checked at 390x844 in Desktop Chrome only.
- A returning coached trainee (with history) in the browser: the fixture has no sessions. Covered
  by a unit test only.
- The `hebrew-content-writer` / `hebrew-rtl-best-practices` skills are not in this agent's skill
  scope (`skill_search` finds nothing for "hebrew"). Copy follows COMMON.md's voice rules instead.
- Known stale state: if the trainee taps "דלגו" on today's coach workout, the card updates but the
  header still says "היום: … מהמאמן" and the big start button stays hidden until home is opened again.
  Home reads the plan on mount, and the card's boolean signal does not change on a skip (see Needs 1).

## 5. Needs from others / follow-ups, ranked
1. **T-166 (`TodaysWorkoutCard.tsx`)**: an `onScheduleChange?(items: ScheduledWorkout[])` prop, or
   make `onHasScheduleChange` mean "has a PLANNED workout today". Home could then follow skips at once
   and drop its own today read (it would still read the next 13 days). Until then, the stale state in
   section 4 remains.
2. **T-163 (trainee walk)**: optionally assert the new home and "המאמן שלי" behaviour in the walk
   (no mint "בחרו תבנית מוכנה" under the coach card, unread count in the message button's name,
   "מה המאמן שלח" before the check-in form). My own `visual-qa/b50/T-165/t165.spec.ts` shows how,
   including a 500 injected only on the coach-list read.
3. Copy review by a Hebrew writer: "בחירת אימון אחר", "האימון הבא מהמאמן: …", "מה המאמן שלח",
   "המאמן עדיין לא שלח דבר". With a fixture title that has its own colon, the header reads
   "היום: יום A: גוף מלא מהמאמן". That is correct, just busy.
