# Batch 47 — rules every worker follows (read this first)

Repo `C:\Users\amit0\Desktop\fitness-app` — Sparkos Fitness, a Hebrew RTL fitness PWA (React 19 + Vite 5 +
TS + Tailwind, IndexedDB offline-first + Supabase sync, Capacitor 8 shells in `android/` and `ios/`).
Branch `overhaul/2026-10-28` (cut from `23c6189`). Baseline measured by the lead 2026-10-28 23:40:
`npm run verify` clean (895 files), `vitest run` = 261 files / 2521 tests all green.

## The owner's goal (Amit, 2026-10-28)
He wants to start marketing this app to fitness coaches so they can follow their trainees. It must work
end to end on Android and iPhone, be comfortable, cover every sport mode, exercise and combination, hide
what should be hidden (less visual load, focus on what matters), be reliable, with sign-in (Google and
more) that works, a Settings screen with no dead buttons, and a first-run flow that asks the right
questions and genuinely helps a new user start. Improvements are welcome — this branch is revertible.

## Hard rules
- Touch ONLY the files in your brief's Ownership list. Other workers edit other files at the same time.
  If you need a change outside your list, write it under "Needs from others" in your report instead.
- No git write commands (no add/commit/stash/checkout/reset). The lead commits.
- Never write to the live Supabase project (`qxhgmqxiomidmimpnjvs`): no migrations applied, no inserts,
  no auth users created, no secrets changed. Read-only SQL `select` via the Supabase MCP is fine.
  New migrations go in `supabase/migrations/` as FILES only, named `20261028xxxxxx_<name>.sql`.
- Never run `npm run format`, `biome check --apply ./src` or anything repo-wide that rewrites files.
  Format only your own files: `npx biome format --write <file> <file>`.
- Do not run the full test suite (other workers are mid-edit, counts would be polluted). Run only the
  test files for code you touched: `npx vitest run <path> <path>`. The lead runs the full gate.
- Typecheck with `npx tsc --noEmit`; report ONLY errors in your own files (others may be mid-edit).
- User-visible Hebrew copy: read the skill `hebrew-content-writer` first (skill_search). RTL layout: skill
  `hebrew-rtl-best-practices`. Gender-neutral plural imperative ("בחרו", "התחילו") is the app's voice.
- Existing design tokens only (`src/styles/`, `--fs-*`). Mint `--fs-accent` = action, lime `--fs-signal`
  = celebration only. Both light and dark must read. Touch targets >= 44px. Numbers `dir="ltr"`, tabular.
- No emoji under `src/` (a test enforces it). No `console.log`. No new npm dependency unless your brief
  says so; if added, pin the exact version.
- Write your report file INCREMENTALLY (after each finished unit), so a cut-off loses one unit, not all.

## Environment (Windows, PowerShell)
- Shell output truncates at the first Hebrew character while still exiting 0. Use the read/grep tools for
  Hebrew, or set `[Console]::OutputEncoding=[Text.Encoding]::UTF8` and `Get-Content -Encoding UTF8`.
- A background process started in one shell call dies when that call ends. To check the app in a
  browser: start the dev server AND drive the browser AND stop the server inside ONE shell command, or
  start the server with `Start-Process -PassThru` and keep all browser steps in the same command with a
  `try/finally` that stops it. Use YOUR port (in your brief) with `npx vite --port <N> --strictPort`.
- Browser: `playwright-cli -s=<your-session-name> open http://localhost:<N>/` (headless), `snapshot`,
  `click <ref>`, `fill <ref> <text>`, `resize 390 844`, `screenshot`. Use ONE fixed `-s=` name (in your
  brief) on every command; take a fresh snapshot after every navigation (refs die with the page).
  Close your own session at the end (`playwright-cli -s=<name> close`). Never touch other sessions.
- Guest entry without a server: before load, set localStorage `skip_auth='true'` and
  `onboarding_completed='true'` (see `e2e/visual-qa.spec.ts:41-46, 110-114`). To see onboarding, set
  `skip_auth='true'` only. Seeded data examples live in `e2e/visual-qa.spec.ts` and `e2e/journey-t099.spec.ts`.
- Screenshots go under `visual-qa/b47/<your-task-id>/` (create it). Name them `<screen>-<light|dark>-390.png`.
- Python with openpyxl, if ever needed: `C:\Users\amit0\AppData\Local\Programs\Python\Python313\python.exe`.

## Report (your final message AND `plans/briefs/batch-47/<TASK>-REPORT.md`)
1. What changed, before -> after, in plain words a non-developer understands.
2. Files touched (exact paths).
3. Commands run and their real results (test counts, tsc errors in your files: 0).
4. What you could NOT verify, and why.
5. Needs from others / follow-ups, ranked.
