# T-153 report: fake-coach Playwright harness + walk of every coach screen

Status: DONE. Harness built, all 17 coach screens/tabs walked in light and dark, 9 defects fixed in
files I own, the rest ranked below. Started 03:10, finished 04:15.

## 1. What changed, in plain words

**Before:** nobody had seen the coach screens in a browser. They need a signed-in coach, and we may
not create users on the live project.

**After:** `e2e/coach-walk.spec.ts` signs a fake coach in and runs the real app against a fake
backend that lives inside the test. Nothing reaches the live project: every call to the project
host is answered from in-memory tables, and anything the tables do not cover is answered empty and
logged as `UNKNOWN` (0 such calls in the final runs). The fake coach has 6 trainees, one per roster
state: active (Dana), at risk 10 days (Uri), inactive 20 days (Michal), new and never trained (Yossi),
paused (Noa), and one with no display name. They come with workouts (strength and runs), schedule
rows, a program, messages, a group chat, a check-in with a photo, notes, a reminder, invites,
weight, measurements and nutrition. The walk visits 17 screens and tabs, saves light and dark
screenshots (82 PNGs in `visual-qa/b48/T-153/`), and fails on any page error, any Hebrew error
banner, a page that blanks after rendering, or a coach route that bounces the coach away.

Fixed on the coach screens:
1. **The 1:1 chat did not say who you are talking to.** The header read "הודעות / Messages" for
   every thread. It now shows the trainee's name, or the coach's name on the trainee side.
2. **A paused trainee could not be resumed from their own screen**, and the screen nagged the
   coach about it: "לא התאמן 30 ימים — שווה לבדוק מה קורה" plus an orange "לא פעיל". The screen
   now says "מושהה — אין צורך במעקב עד שתחזירו לפעיל", the status card reads "מושהה", and a
   "החזרה לפעיל" button resumes the trainee. It shows the same seat-limit message as the roster.
3. **"לפני 1 ימים"** (bad Hebrew) on a trainee who trained yesterday. It now reads אתמול /
   לפני יומיים / לפני N ימים.
4. **Two different "מצב" values on one screen:** the header said "מצב: פעיל" while the card under
   it said "בסיכון". The header now shows the link state only when it is unusual (paused, pending,
   ended).
5. **The inactive-trainee sentence was in the masculine** ("לא התאמן"), which is wrong for a woman.
   It now reads "20 ימים בלי אימון — שווה לבדוק מה קורה".
6. **English developer subtitles** "Programs", "Messages" and "Groups" are gone from those tabs.
7. **Invites:** a long email ran under the four action buttons and could not be read. It now wraps.
   The seat-cap notice said "5 מתאמנים" whatever the real limit was; it now shows the coach's real
   limit. The list was titled "הזמנות פתוחות" but also listed accepted codes; it is now
   "הזמנות שנוצרו".
8. **The program-library hint pointed to a button that did not exist.** It said to choose
   "בניית תוכנית", but the button was labelled "בנה תוכנית". The button now reads
   "בניית תוכנית", and the hint names the tab ("אימונים") and uses the app's plural voice.
9. **Smaller items:** the reminder weekday buttons were 36 px and are now 44 px.
   "ימים (אופציונלי — ריק = כל יום)" now reads "ימים (בלי בחירה: כל יום)". The shared load-error
   text and its retry button are gender-neutral ("בדקו… ונסו שוב"). In the inbox, today's last
   message shows its time instead of today's date, yesterday's shows "אתמול", and the unread marker
   "הם:" is now "חדש:". The empty-state and create-button copy in programs and invites is
   gender-neutral.

## 2. Files touched

New:
- `e2e/fixtures/fakeSupabase.ts`: the session seed plus a fake PostgREST (filters, `or`/`and`,
  order, limit, `count=exact` HEAD, FK-hint embeds, single/maybeSingle, insert, upsert, update,
  delete), RPCs (`coach_thread_summaries`, `group_thread_summaries`, `set_group_members`, consent,
  entitlement), storage signed URLs with a placeholder photo, edge functions, auth endpoints, and a
  mocked realtime socket that never connects.
- `e2e/fixtures/coachFixtures.ts`: the tables, with dates relative to "now".
- `e2e/coach-walk.spec.ts`: 15 tests and 17 screens. Per-action timeout 4 s, per-test 60 s, one
  worker, retries 0.

Fixed (all inside my Ownership list):
- `src/pages/coach/MessageThread.tsx`: the header shows the other person's name.
- `src/pages/coach/client/tabs/OverviewTab.tsx`: paused verdict, status card and resume button;
  `lastActivityLabel`; gender-neutral inactive sentence.
- `src/pages/coach/ClientDetail.tsx`: header link-state line only when not active; reloads after a
  resume.
- `src/pages/coach/CoachInvites.tsx`: email wrap and bidi, real seat limit, section title, copy.
- `src/pages/coach/CoachPrograms.tsx`: no English subtitle; hint and empty-state copy.
- `src/pages/coach/CoachMessages.tsx`: no English subtitle; time or "אתמול" in the preview; "חדש:".
- `src/pages/coach/CoachGroups.tsx`: no English subtitle.
- `src/pages/coach/client/tabs/TrainingTab.tsx`: button label "בניית תוכנית".
- `src/pages/coach/client/RemindersBox.tsx`: 44 px weekday buttons; hint copy.
- `src/pages/coach/_shared.tsx`: gender-neutral `SectionError` copy.
- `src/pages/coach/client/__tests__/overviewVerdict.test.ts`: +6 tests (paused, gender-neutral,
  `lastActivityLabel`).

Not in the repo (runner aids):
- `$env:KIROCREW_SCRATCH\t153-run.ps1`: starts Vite on 3153 and Playwright, with
  `WaitForExit(640 s)`, and kills both in `finally`.
- `visual-qa/b48/T-153/vite.frozen.config.mjs` (gitignored): the repo Vite config with `hmr:false`
  and the file watcher off. See section 4 for why it exists.

Note: `git status` also lists `CoachClients.tsx`, `rosterPrimitives.tsx`,
`CoachClients.t146.test.tsx` and `coachAnalytics.ts` as modified. Those are T-152's edits. I did
not touch them.

## 3. Commands run and real results

- `npx biome check --write <my 14 files>`, then `npx biome check <same>`: exit 0, "No fixes applied".
- `npx tsc --noEmit` (whole repo): exit 0, **0 errors** (none in my files, none elsewhere at the time).
- The e2e files are outside the repo tsconfig (`include: ["src"]`), so I also ran a strict
  standalone check:
  `npx tsc --ignoreConfig --noEmit --strict --skipLibCheck --target es2022 --lib es2022,dom --module esnext --moduleResolution bundler --types node e2e/coach-walk.spec.ts e2e/fixtures/*.ts`.
  Result: exit 0.
- `npx vitest run src/pages/coach/client/__tests__/overviewVerdict.test.ts src/pages/coach/CoachMessages.tablistRtl.test.tsx src/pages/coach/__tests__/resolveCoachBackTarget.test.ts src/pages/coach/__tests__/CoachClients.t146.test.tsx`:
  **4 files, 30 tests passed**. After the last edit, overviewVerdict and tablistRtl: 2 files,
  21 tests passed.
- E2E, each run is `npx playwright test e2e/coach-walk.spec.ts --project="Mobile Chrome (Pixel 5)" --global-timeout=600000 --reporter=list --output=<scratch>`
  under `Start-Process` + `WaitForExit` + kill:
  - r1: 15 passed (54.3 s).
  - **r2: Playwright's node process crashed 4 s in** (exit -1073740791 = 0xC0000409), while
    starting the config's `webServer` (`vite preview --port 4173`), before any test ran. No test
    output. I count this as a harness-infrastructure failure, not a pass.
  - r3: 15 passed (52.4 s). r4: 15 passed (56.4 s). r5: 15 passed (54.2 s). r6: 15 passed (54.3 s).
  - So **4 green in a row (r3 to r6)** after the crash. Every run had 0 HMR events and 0 UNKNOWN
    calls.
  - Plain repo dev server, without the frozen config: 15 passed (56.1 s).
- I opened every screenshot myself, one image per read, light and dark, on the walk before the fixes
  and again on the changed screens after them (thread header, invites, paused trainee, inbox).

## 4. What I could NOT verify, and why

- **Real Supabase behaviour.** The fake answers what the code asks for. RLS, real FK embeds, and
  the real `coach_thread_summaries` / `group_thread_summaries` output shapes are assumed from the
  service code, not checked against the server. In particular, `getProfilesByIds` in the thread
  header assumes RLS lets a coach read a linked trainee's `profiles` row (and the reverse). The
  roster already reads the same row through an FK embed, but the direct `.in('id', …)` read was
  not run against the live project.
- **The resume button's seat-limit path.** The fake never returns `seat_limit_reached`, so only the
  happy path ran.
- **Writes during the walk.** The walk only reads. Sending, scheduling and editing were not
  exercised.
- **Native shells (Android/iOS).** This is Chromium at 390x844 only.
- **Why the frozen Vite config exists.** Other workers' edits hot-reloaded the app mid-run: in run
  2, HMR touched CoachContext, AppRouter and DataContext. Pages remounted between the assertion and
  the screenshot. One tab shot came out as a skeleton, and another showed the wrong tab. In run 1,
  a half-written `dataService.ts` made the app fail to boot. The frozen config stops this. On a
  quiet tree the plain dev server passes too (shown above).
- **The full test suite.** Not run, per COMMON.

## 5. Needs from others, and follow-ups, ranked

1. **Lead/owner decision: the coach Nutrition surfaces show data ordinary trainees cannot write.**
   The trainee `/nutrition` screen sits behind `NutritionGuard`, which admits app admins only while
   `NUTRITION_TRAINEE_UI_ENABLED` is off. Yet the coach sees a "תזונה" tab, a calorie target, a
   calorie row in the week grid, "רצף עמידה ביעד", and a nutrition block in the report. For a real
   trainee all of these stay empty or zero forever. Suggestion: hide them behind the same flag,
   which is in files I own (ClientDetail tabs, WeekGrid, OverviewTab, ClientReport, AssignBox). I
   did not do it because the owner has not decided whether nutrition stays.
2. **T-152 (`CoachClients.tsx` / `rosterPrimitives.tsx`):**
   - The roster labels disagree with the rest of the app. The roster shows at_risk as
     "צריך תשומת לב" and inactive as "בסיכון", while `clientStatusMeta`, the coach home and the
     trainee screen say "בסיכון" and "לא פעיל". A coach sees Uri as "בסיכון" on one screen and
     "צריך תשומת לב" on the next.
   - "בסדר 3" counts the never-trained trainee as fine.
   - The percent column (100% / 0% / —) has no label or unit.
   - The coach home row says "ללא אימון 1 ימים" (`rosterPrimitives.tsx:335`, same bug as my fix 3)
     for Dana, who trained yesterday, and shows it in orange.
   - A trainee with no display name shows as "מתאמן". Two of them could not be told apart. The
     email or invite label would be a better fallback.
3. **Overview "רצפים" strip (mine, left as is: product call).** It counts consecutive calendar days
   inside the same 7 days the grid above already shows. For strength training with rest days the
   "current" streak is nearly always 0 (Dana trained yesterday and shows 0). The numbers also have
   no unit. Suggestion: remove the strip, or switch it to weeks-in-a-row.
4. **Recent-sessions list (`TrainingTab.tsx`, mine).** Every strength session is titled
   "אימון · <date>", with the date repeated in the line under it. `toCanonicalSession` drops
   `title`, so the coach cannot tell an upper-body day from a legs day. Suggestion: use the first
   exercise name plus "ועוד N" (as the trainee history does), and show the date once.
5. **Masculine-singular imperatives left in coach copy** (mine, not done for time). Examples:
   "הוסף תרגיל", "הוסף יום", "שמור בספרייה", "שייך תוכנית" (ProgramBuilder); "צור", "שמור חברים",
   "שלח עדכון לקבוצה", "מחק קבוצה" (CoachGroups); "שלח המלצה", "שייך יעד תזונה" (AssignBox);
   "הוסף תזכורת", "מחק" (RemindersBox); "הוסף הערה" (NotesBox); "הקלד הודעה…" and the "שלח"
   aria-label (MessageThread/GroupThread); "שתף הזמנה", "העתק קישור" aria-labels (CoachInvites).
   A copy pass needs the `hebrew-content-writer` skill. Check `CreateTemplateModal.test.tsx`
   first: it clicks "הוסף תרגיל", but on a different component.
6. **Charts (`TrendChartCard`, owner unknown).** The volume and weight charts have no y-axis values
   or units. The x labels are very faint in light mode, and the newest weight label is missing. The
   time axis runs left-to-right, while the week grid runs right-to-left.
7. **Dark mode:** the unread-count badge in the inbox (dark circle on a dark row) barely shows.
8. **Invites row:** the email now wraps, but the 4 icon buttons still squeeze the text column. A
   second row for actions would read better.
9. **Groups list:** a group row is an expand toggle with no chevron or other cue that it opens.
10. **Lead (`playwright.config.ts`, not mine):** the config always starts `vite preview` on 4173,
    even for this spec, which uses its own dev server. Run r2 crashed during that start. A switch
    (for example, skip `webServer` when `COACH_WALK_BASE_URL` is set) would remove both the crash
    risk and the extra server.

## How to re-run

```
npx vite --port 3153 --strictPort --host 127.0.0.1        # in the same shell command as:
npx playwright test e2e/coach-walk.spec.ts --project="Mobile Chrome (Pixel 5)" --global-timeout=600000
```
Or use `& "$env:KIROCREW_SCRATCH\t153-run.ps1" -Tag x`, which does both, bounded, with the frozen
config (`-PlainVite` for the repo config). Screenshots and `fake-supabase.log` go to
`visual-qa/b48/T-153/`.
