# Batch 48 — rules every worker follows (read this first)

Repo `C:\Users\amit0\Desktop\fitness-app` — Sparkos Fitness, a Hebrew RTL fitness PWA (React 19 + Vite 5 +
TS + Tailwind, IndexedDB offline-first + Supabase sync, Capacitor 8 shells in `android/` and `ios/`).
Branch `overhaul/2026-10-28`, HEAD `b81e381`. Baseline measured by the lead 2026-10-29 03:05 on a quiet
tree: `npm run verify` clean (958 files), `vitest run` = 292 files all green (2788 tests before the lead's
last 5), `npm run build:release` OK.

## The owner's goal (Amit, 2026-10-28)
He wants to start marketing this app to fitness coaches so they can follow their trainees. It must work
end to end on Android and iPhone, be comfortable, cover every sport mode, exercise and combination, hide
what should be hidden (less visual load, focus on what matters), be reliable, with sign-in (Google and
more) that works, a Settings screen with no dead buttons, and a first-run flow that asks the right
questions and genuinely helps a new user start. Improvements are welcome — this branch is revertible.
He does not want Firebase. The reason is PRIVACY (user data flowing to Google), not complexity.

## What batch 47 already did (do not redo, build on it)
Onboarding (who / goal / sports / week / where / name -> first workout), Settings cleanup for guests,
324 exercises + 17 equipment kinds + timed holds, 28 cardio activities, interval timer, circuits,
coach at-risk status + paused section + coach-request funnel (migration FILE, not applied), Android back
button (`src/platform/backButton.ts`, `useDismissible` / `useBackHandler`), keyboard plugin, App Links.
Reports: `plans/briefs/batch-47/T-14x-REPORT.md`. Research: `plans/RESEARCH-2026-10-28.md`.

## Hard rules
- Touch ONLY the files in your brief's Ownership list. Other workers edit other files at the same time.
  If you need a change outside your list, write it under "Needs from others" in your report instead.
- No git write commands (no add/commit/stash/checkout/reset). The lead commits.
- Never write to the live Supabase project (`qxhgmqxiomidmimpnjvs`): no migrations applied, no inserts,
  no auth users created, no secrets changed. New migrations go in `supabase/migrations/` as FILES only,
  named `20261029xxxxxx_<name>.sql`, each with a pgTAP test in `supabase/tests/`.
- Never run `npm run format`, `biome check --apply ./src` or anything repo-wide that rewrites files.
  Format only your own files: `npx biome check --write <file> <file>`.
- Do not run the full test suite. Run only the test files for code you touched:
  `npx vitest run <path> <path>`. The lead runs the full gate after everyone returns.
- Typecheck with `npx tsc --noEmit`; report ONLY errors in your own files (others may be mid-edit).
- User-visible Hebrew copy: read the skill `hebrew-content-writer` first (skill_search). RTL layout: skill
  `hebrew-rtl-best-practices`. Gender-neutral plural imperative ("בחרו", "התחילו") is the app's voice.
- Existing design tokens only (`src/styles/`, `--fs-*`). Mint `--fs-accent` = action, lime `--fs-signal`
  = celebration only. Both light and dark must read. Touch targets >= 44px. Numbers `dir="ltr"`, tabular.
- No emoji under `src/` (a test enforces it). No `console.log`. No new npm dependency unless your brief
  says so; if added, pin the exact version.
- A link that leaves the app (email, share, redirect) must not be built from `window.location.origin`:
  inside the apps that is https://localhost. Use `PUBLIC_SITE_ORIGIN` from `src/utils/publicSite.ts` on
  native. `src/test/no-bare-origin-links.test.ts` fails the build otherwise.
- Write your report file INCREMENTALLY (after each finished unit), so a cut-off loses one unit, not all.

## Browser checks — the rules that cost batch 47 an hour
- EVERY browser script gets a per-action timeout AND a whole-run cap. Playwright: `page.setDefaultTimeout(4000)`,
  `setTimeout(() => process.exit(3), 180_000).unref()` at the top of the script, and run the script with
  `Start-Process node ... -PassThru` + `WaitForExit(200000)` + `Stop-Process` on timeout. A click with no
  timeout retries forever when an overlay covers the target: T-144's shell hung 50 minutes that way, twice.
- Before load, seed localStorage so first-run overlays do not cover the page:
  `skip_auth='true'`, `onboarding_completed='true'`, `guidance_welcome_seen_v1='true'`,
  `guidance_hint_workout_v1='true'`, and `tracking_consent` =
  `{"necessary":true,"analytics":false,"marketing":false,"version":"2026-06-09","decidedAt":"2026-10-28T22:00:00.000Z"}`.
  To see onboarding, leave out `onboarding_completed`. A starting workout shows a warm-up screen first
  ("דלגו על חימום").
- A working example of a bounded script: `C:\Users\amit0\.kiro\crew\scratch\runtime-29c87fb4\b47-shots2.cjs`
  (read it, do not edit it). Require Playwright from `node_modules/@playwright/test`.
- Server: build-free dev server on YOUR port only, `npx vite --port <N> --strictPort --host 127.0.0.1`,
  started and stopped inside the SAME shell command (`try/finally`). Port 3150 is the lead's; never touch it.
  A process started in one shell call dies when that call ends.
- Shell output truncates at the first Hebrew character while still exiting 0. Write script output to a file
  and read it with the read tool.
- Screenshots go under `visual-qa/b48/<your-task-id>/` (gitignored), named `<screen>-<light|dark>.png`,
  viewport 390x844. Open them yourself with the image reader (ONE image per read call) before you claim
  anything about how a screen looks.

## Report (your final message AND `plans/briefs/batch-48/<TASK>-REPORT.md`)
1. What changed, before -> after, in plain words a non-developer understands.
2. Files touched (exact paths).
3. Commands run and their real results (test counts, tsc errors in your files: 0).
4. What you could NOT verify, and why.
5. Needs from others / follow-ups, ranked.
