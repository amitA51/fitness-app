# T-141 report — onboarding that asks the right questions and ends in a first workout

## Research (4 searches: Fitbod help center, Trainerize help center, Hevy/screensdesign teardowns, NTC/Ladder sites)
1. Fitbod asks, in order: goal -> experience (beginner/intermediate/advanced) -> available equipment (gym / home / bodyweight) -> schedule, then hands you a generated workout immediately. Skipping onboarding is allowed; every answer is editable later in "Gym Profile / My Plan".
2. Fitbod's workout length setting changes how many muscle groups fit in a session (30 min forces it to prioritise) — length is a real input, not a vanity question.
3. Hevy asks almost nothing up front (account, units, notifications, Health) and teaches by letting you log; questions are spread through first use, not front-loaded.
4. Strong: zero questionnaire — straight into an empty logger with starter routines. Fast, but a beginner has nowhere to start.
5. Trainerize (coach platform): the client arrives via the coach's invite link/email, sets a password, fills a basic profile, then the COACH's onboarding form. The invite comes first; the trainee does not "choose a coach" in-app.
6. Ladder: a short quiz (goal, experience, where you train, days/week) whose only output is "the plan that matches you" — the end of the quiz IS the recommendation.
7. Nike Training Club: experience level + workouts per week + session length -> recommended plan; workouts span 5–50 min, filtered by equipment and location.
8. Common pattern: 4–6 questions, big tappable cards, one question per screen, everything skippable except identity, and the last screen is a concrete first action ("Start workout"), not a recap.
9. 2–3 preference questions measurably improve engagement, but only when each answer visibly changes what the user sees next.
10. Applied here: who-are-you first (routes invite holders and coaches out early, like Trainerize), then goal / what you train / schedule / where you train / name, and the last screen is one matched workout with "התחילו עכשיו".

## 1. What changed (plain words)
Before: 3 screens — a welcome that asked nothing, name + optional weight/experience, goal cards; then the user landed on home.

After: up to 6 question screens with progress dots, then a real first workout.
1. **מי אתם** — 3 big cards: "מתאמן/ת לבד", "יש לי מאמן" (opens a code field), "אני מאמן/ת".
   - Invite code typed -> after the questions (no first-workout screen) the app opens `/join?code=<code>`. Also on skip. No code -> continues as a trainee.
   - Coach -> asks only the name, writes localStorage `coach_intent=true`, lands on home. No role is written anywhere (coach status stays admin-assigned).
2. **מה המטרה שלכם?** — the same 5 goal cards; a tap still answers and advances. Cards are now one row each (icon beside text), so all 5 fit on a 390×844 screen (before, the 5th was below the fold).
3. **במה אתם מתאמנים?** — multi-select chips: כוח / חדר כושר, ריצה, הליכה, אופניים, שחייה, HIIT / פונקציונלי, יוגה / פילאטיס, משחקי כדור / פאדל.
4. **איך נראה שבוע אימונים?** — experience (מתחילים / בינוני / מנוסים), days per week (2–6), session length (30/45/60/75+).
5. **איפה אתם מתאמנים?** — חדר כושר / בבית, עם משקולות / משקל גוף בלבד -> `EquipmentAccess` ('gym' / 'home_minimal' / 'bodyweight').
6. **בואו נכיר** — name (the only required field), optional weight and height. Age is NOT asked: the age gate asks a date of birth right after onboarding.
7. **End: "האימון הראשון שלכם"** — one card with the matched workout, exercise count and "כ־41 דק׳". "התחילו עכשיו" opens that workout with its exercises loaded; "אחר כך" goes home. A cardio-only user (picked ריצה/הליכה/אופניים/שחייה and not כוח) gets their cardio activity instead, and "התחילו עכשיו" opens the live tracker.

Every question is optional except the name: "הבא" with nothing picked skips a screen; tapping a selected chip/card again clears it. "דלגו" (all question screens) still opens the confirm dialog and keeps everything typed, including the invite code.

What each answer changes (the types.ts rule — each consumer is named in the comment block at the top of `src/pages/onboarding/types.ts`):
| Answer | Effect, wired in this task |
|---|---|
| מי אתם | invite -> `/join?code=`; coach -> `coach_intent` + short flow; funnel event `onboarding_completed` now carries `persona` |
| מטרה | weightGoal (as before), athlete profile, first-workout matcher |
| במה מתאמנים | matcher (cardio-only -> cardio session); `leadsWithCardio(getTrainingInterests())` for home row order — **home wiring needs T-149, see below** |
| ניסיון / ימים / אורך | matcher (beginner or 2–3 days -> full body; 4+ days with strength/muscle goal -> split day; length breaks ties); `getDeclaredDaysPerWeek()` for the weekly target — **home wiring needs T-149** |
| איפה | matcher never offers a gym-only template to home/bodyweight; `normalizeProfile` reads it (test proves `readAthleteProfile().equipment`) |
| שם / משקל / גובה | profile (as before); weight feeds calorie estimates |

Important finding fixed on the way: built-in templates are stored under a fresh random id (and only seeded when /templates is first opened), so `/workout/builtin-full-body` would open an EMPTY workout. `src/pages/onboarding/firstWorkout.ts` seeds the library exactly as the templates screen does (only when it holds nothing) and routes to the stored copy's id. Verified in the browser: the workout opened with "לחיצת חזה | Bench Press", set 1 of 4, 8 reps.

## 2. Files touched
New:
- `src/services/trainingProfile.ts` — `normalizeTrainingProfile`, `readTrainingProfile`, `getTrainingInterests`, `getDeclaredDaysPerWeek`, `leadsWithCardio`, `estimateTemplateMinutes`, `TEMPLATE_FIT`, `pickFirstWorkout` (pure).
- `src/services/__tests__/trainingProfile.test.ts`
- `src/pages/onboarding/firstWorkout.ts` — `answersFrom`, `resolveStoredTemplateId`, `routeForPick` (never rejects; 3 s cap, falls back to `/`).
- `src/pages/onboarding/components/Choice.tsx` — `ChoiceChip`, `ChoiceCard`, `GroupLabel`, `StepFrame`.
- `src/pages/onboarding/steps/WhoStep.tsx`, `InterestsStep.tsx`, `ScheduleStep.tsx`, `EquipmentStep.tsx`, `FirstWorkoutStep.tsx`
- `src/pages/onboarding/__tests__/firstWorkout.test.ts`
Modified:
- `src/pages/OnboardingFlow.tsx` — new step switch, end screen, skip routes the invite, content clears the skip row.
- `src/pages/onboarding/types.ts` — new fields + consumer table, `STEPS` / `COACH_STEPS` / `INVITED_STEPS` / `stepsFor`.
- `src/pages/onboarding/useOnboardingWizard.ts` — step list follows the who-are-you answer; name gate on 'about'. Kept: draft in sessionStorage, index clamp, `goNext` plain-object guard.
- `src/pages/onboarding/steps/GoalsStep.tsx` — same cards via `ChoiceCard`, single-tap kept.
- `src/pages/onboarding/steps/ProfileStep.tsx` — name + weight + height; experience moved to the schedule step.
- `src/appOnboarding.ts` — `postOnboardingDestination` (`/join?code=`), `COACH_INTENT_KEY = 'coach_intent'`, written on complete and skip; a trainee answer on a re-run clears it.
- `src/AppRouter.tsx` — one line: funnel event adds `persona`.
- `src/services/intelligence/profile.ts` — comments only (equipment is collected again); no logic change.
- `src/pages/onboarding/__tests__/onboardingFlow.completion.test.tsx`, `onboardingFlow.logic.test.ts` — rewritten for the new flow.
- `e2e/onboarding-qa.spec.ts` — rewritten: 3 branches × light/dark, screenshots to `visual-qa/b47/T-141/`.
Deleted: `src/pages/onboarding/steps/WelcomeStep.tsx` (the screen that collected nothing; nothing imports it).
Screenshots: `visual-qa/b47/T-141/` (34 PNGs, light + dark, 390×844).

## 3. Commands and real results
- `npx vitest run src/pages/onboarding src/services/__tests__/trainingProfile.test.ts` -> **6 files, 59 tests passed** (the "JSON parse failed" log lines come from the deliberate corrupt-payload test).
- `npx biome check` on all my files (25) -> clean, no fixes. Formatted only my files with `npx biome format --write <files>`.
- `npx tsc --noEmit` -> **exit 0** at 00:36 (0 errors anywhere; earlier runs had errors only in other workers' files).
- Browser (vite on 3141, playwright-cli session b47-onb, guest with only `skip_auth='true'`), light and dark:
  - trainee: all 7 screens walked -> "התחילו עכשיו" -> `/workout/<uuid>` with the chest+shoulders template loaded.
  - invite: `/join?code=AB12CD` ("הזמנה להתחבר למאמן" page).
  - coach: `/`, `coach_intent=true`.
  - skip: `/`, `onboarding_completed=true`.
  - console errors: 0 in the final run.
  - end-screen tap targets: back 64×56, start 282×56, later 358×50.
- I looked at my own screenshots: who (solo, invite), goal (dark), schedule (light, dark), coach about (dark), first workout (light, dark), after-start, after-invite. Fixed from them: cards stacked vertically (`.template-card` is `display:grid`), "דלגו" overlapping the who title, "41~" bidi flip (now "כ־41 דק׳").

## 4. Could NOT verify
- `npx playwright test e2e/onboarding-qa.spec.ts` was not run: it needs `npm run preview` on 4173 (a build), shared with other workers. The same steps ran through playwright-cli against my dev server.
- A signed-in (non-guest) user accepting an invite: guests cannot accept, and from localhost the edge function `coach-invite-accept` fails CORS. Routing to `/join?code=` is verified; accepting is JoinPage's job (T-146).
- Real phones (iOS safe areas, Android back button) — desktop Chromium at 390×844 only.
- Three visible 41px-tall buttons (89/106/84 px wide) that my tap-target probe counted on the end screen are not in the screenshot. They are probably off-overlay elements, but I did not identify them.

## 5. Needs from others / follow-ups (ranked)
1. **T-149 (Dashboard), weekly target**, `src/pages/Dashboard.tsx` ~line 193: `return progress && progress.status !== 'completed' ? TRAINING_DAYS.length : getDeclaredDaysPerWeek();` (import from `services/trainingProfile`). The same one-liner applies to `src/pages/progress/tabs/OverviewTab.tsx` ~line 104 so Home and Progress agree.
2. **T-149 (Dashboard), row order**: in `renderPopulatedBody()`, when `leadsWithCardio(getTrainingInterests())` render `<RunningNextRow />` before `{!hasCoachSchedule && <ProgramCard />}`. For first-run, `FirstRunHero` could lead with `onCardio` under the same condition.
3. **e2e/journey-t099.spec.ts** (lead): the onboarding pass-through (lines ~315-320 and ~2103-2108) only knows "בואו נתחיל / הבא / המשך / סיום". It will now stop on the end screen and log a HIGH "stuck" finding. Add `'button:has-text("אחר כך")'` (or "התחילו עכשיו") to both selector lists.
4. **T-143 / data, home & bodyweight templates**: every built-in except "בטן + ליבה" needs a gym, so a home or bodyweight trainee is always matched to the core day, and that day still has Cable Crunch and Hanging Leg Raise. A "גוף מלא בבית — משקולות" and a "גוף מלא — משקל גוף" built-in in `src/data/builtInWorkoutTemplates.ts`, plus one line each in `TEMPLATE_FIT` (`src/services/trainingProfile.ts`), would fix it. The matcher test fails until every built-in id has a fit entry.
5. **T-146**: `coach_intent` is written exactly as specified (`localStorage.coach_intent === 'true'`). The coach-branch copy on the who screen says the request is sent "מההגדרות", matching your Settings › CoachSection card. If the Home card also ships, the copy can stay.
6. **WelcomeGuideSheet** ("מה עושים כאן?", `src/components/guidance/WelcomeGuideSheet.tsx`, owner unknown): it opens over the first workout AND over `/join` right after onboarding, and its step 1 tells the user to go back home and pick a template. That fights the new end screen. Suggest suppressing it for the first session when onboarding routed to a workout or `/join`.
7. Minor: the invite-code field is a Latin code inside an RTL input (right-aligned). `MobileInput` has no `dir` prop; it reads fine, but `dir="ltr"` on that input would be cleaner.
