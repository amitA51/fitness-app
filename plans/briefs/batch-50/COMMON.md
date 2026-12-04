# Batch 50 — rules every worker follows (read this first)

Repo `C:\Users\amit0\Desktop\fitness-app` — Sparkos Fitness, a Hebrew RTL fitness PWA (React 19 + Vite 5 +
TS + Tailwind, IndexedDB offline-first + Supabase sync, Capacitor 8 shells in `android/` and `ios/`).
Branch `overhaul/2026-10-28`, HEAD `5c53eb7`. Baseline measured by the lead 2026-10-29 12:55 on a quiet
tree: `npm run verify` clean (999 files), `vitest run` = 318 files / 3105 tests all green,
`npm run build:release` OK, Android `assembleDebug` OK (no Firebase in the merged manifest),
`e2e/coach-walk.spec.ts` + `e2e/trainee-walk.spec.ts` 22/22, every other e2e spec except
`settings-s20` 42/42 (Desktop Chrome).

## The owner's goal (Amit, 2026-10-28)
He wants to start marketing this app to fitness coaches so they can follow their trainees. It must work
end to end on Android and iPhone, be comfortable, cover every sport mode, exercise and combination, hide
what should be hidden (less visual load, focus on what matters), be reliable, with sign-in (Google and
more) that works, a Settings screen with no dead buttons, and a first-run flow that asks the right
questions and genuinely helps a new user start. Improvements are welcome — this branch is revertible.
He does not want Firebase. The reason is PRIVACY (user data flowing to Google), not complexity.

## What earlier batches did (do not redo, build on it)
- Batch 47: onboarding (who / goal / sports / week / where / name -> first workout), Settings cleanup,
  324 exercises + 17 equipment kinds + timed holds, 28 cardio activities, interval timer, circuits, coach
  at-risk status + paused section + coach-request funnel (migration FILE), Android back button
  (`src/platform/backButton.ts`, `useDismissible` / `useBackHandler`), keyboard plugin, App Links.
- Batch 48: coach roster buckets (`coachAnalytics.ts` `computeRosterStanding`, `rosterBucketMeta`), planned
  workouts become "done" (`useWorkoutSave.ts` `sessionReconcileInput`), Apple Health / Health Connect
  import, welcome-first launch (`src/pages/login/firstLaunch.ts`), 6 home templates, one weight, one name.
- Batch 49: plural voice across ~300 strings, coach home + roster share one rule, coach data bounded to
  36 days and paged, nutrition hidden on coach screens, iPhone push via APNs (`src/services/push/**`,
  `supabase/functions/coach-push-send/apns.ts`, `PushRationaleCard`), trainee walk with a fake backend.
  Reports: `plans/briefs/batch-49/T-15x-REPORT.md`, `T-16x-REPORT.md`. T-162's ranked list of trainee
  defects is the source of several batch-50 tasks: `plans/briefs/batch-49/T-162-REPORT.md` section 5.

## Hard rules
- Touch ONLY the files in your brief's Ownership list. Other workers edit other files at the same time.
  If you need a change outside your list, write it under "Needs from others" in your report instead.
- No git write commands (no add/commit/stash/checkout/reset). The lead commits. (T-169 alone may run
  `git worktree add/remove` for its isolated run, as T-161 did.)
- Never write to the live Supabase project (`qxhgmqxiomidmimpnjvs`): no migrations applied, no inserts,
  no auth users created, no secrets changed. New migrations go in `supabase/migrations/` as FILES only,
  named `20261029xxxxxx_<name>.sql` with a number after 20261029000400, each with a pgTAP test in
  `supabase/tests/`. Use YOUR task's block: T-163 -> 000500-000599, T-164 -> 000600, T-165 -> 000700,
  T-166 -> 000800, T-167 -> 000900, T-170 -> 001000.
- Never run `npm run format`, `biome check --apply ./src` or anything repo-wide that rewrites files.
  Format only your own files: `npx biome check --write <file> <file>`.
- Do not run the full test suite. Run only the test files for code you touched:
  `npx vitest run <path> <path>`. The lead runs the full gate after everyone returns.
- Typecheck with `npx tsc --noEmit`; report ONLY errors in your own files (others may be mid-edit).
- User-visible Hebrew copy: read the skill `hebrew-content-writer` first (skill_search). RTL layout: skill
  `hebrew-rtl-best-practices`. The app's voice: gender-neutral plural imperative in prose ("בחרו",
  "התחילו"), verbal nouns on buttons ("שמירה", "הוספת סט"). Never masculine singular ("בחר", "שמור").
- Existing design tokens only (`src/styles/`, `--fs-*`). Mint `--fs-accent` = action, lime `--fs-signal`
  = celebration only. Both light and dark must read. Touch targets >= 44px. Numbers `dir="ltr"`, tabular.
- No emoji under `src/` (a test enforces it). No `console.log`. No new npm dependency unless your brief
  says so; if added, pin the exact version.
- A link that leaves the app (email, share, redirect) must not be built from `window.location.origin`:
  inside the apps that is https://localhost. Use `PUBLIC_SITE_ORIGIN` from `src/utils/publicSite.ts` on
  native. `src/test/no-bare-origin-links.test.ts` fails the build otherwise.
- The repo's pre-commit hook blocks any file containing a PEM armor line (BEGIN ... PRIVATE KEY) or an
  `sk-` key. Do not write those strings, even in comments or test fixtures; build them at runtime.
- Write your report file INCREMENTALLY (after each finished unit), so a cut-off loses one unit, not all.

## Browser checks
- EVERY browser script gets a per-action timeout AND a whole-run cap. Playwright: `page.setDefaultTimeout(4000)`,
  `setTimeout(() => process.exit(3), 180_000).unref()` at the top of the script, and run the script with
  `Start-Process node ... -PassThru` + `WaitForExit(200000)` + `Stop-Process` on timeout. A click with no
  timeout retries forever when an overlay covers the target (batch 47 lost an hour to it).
- Before load, seed localStorage so first-run overlays do not cover the page:
  `skip_auth='true'`, `onboarding_completed='true'`, `guidance_welcome_seen_v1='true'`,
  `guidance_hint_workout_v1='true'`, `sparkos_welcome_seen_v1='true'`, and `tracking_consent` =
  `{"necessary":true,"analytics":false,"marketing":false,"version":"2026-06-09","decidedAt":"2026-10-28T22:00:00.000Z"}`.
  To see onboarding, leave out `onboarding_completed`. A starting workout shows a warm-up screen first
  ("דלגו על חימום").
- Server: build-free dev server on YOUR port only, `npx vite --port <N> --strictPort --host 127.0.0.1`,
  started and stopped inside the SAME shell command (`try/finally`). A process started in one shell call
  dies when that call ends. Ports 5173 and 3150 are the LEAD's (5173 is open in Amit's browser right now):
  never start, stop or connect to them.
- Shell output truncates at the first Hebrew character while still exiting 0. Write script output to a file
  and read it with the read tool.
- Screenshots go under `visual-qa/b50/<your-task-id>/` (gitignored), named `<screen>-<light|dark>.png`,
  viewport 390x844. Open them yourself with the image reader (ONE image per read call) before you claim
  anything about how a screen looks.
- Another worker's edit hot-reloads your dev server mid-run: if a screenshot shows a half-loaded page,
  re-run before calling it a defect.

## The fake-backend harness (T-153, T-162)
`e2e/fixtures/fakeSupabase.ts` + `e2e/fixtures/coachFixtures.ts` / `traineeFixtures.ts` run the real app
signed in against an in-memory Supabase. Run a walk on your port, in ONE shell command:
`$env:PW_SKIP_WEBSERVER='1'; $env:COACH_WALK_BASE_URL='http://127.0.0.1:<PORT>'` (or `TRAINEE_WALK_BASE_URL`),
then `npx playwright test e2e/coach-walk.spec.ts "--project=Desktop Chrome" --global-timeout=600000`
with the dev server started and stopped around it. The project name must stay ONE quoted argument.
Without `PW_SKIP_WEBSERVER` the config also starts `vite preview` on 4173, which once outlived its runner.

## Report (your final message AND `plans/briefs/batch-50/<TASK>-REPORT.md`)
1. What changed, before -> after, in plain words a non-developer understands.
2. Files touched (exact paths).
3. Commands run and their real results (test counts, tsc errors in your files: 0).
4. What you could NOT verify, and why.
5. Needs from others / follow-ups, ranked.
