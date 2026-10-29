# T-161 report — whole e2e suite, run from an isolated worktree, triaged

Status: DONE within the ~90 min budget, except settings-s20 (see "Not verified").

## Setup (done)
- Worktree: `C:\Users\amit0\.kiro\crew\scratch\runtime-29c87fb4\e2e-wt-t161` (detached at `127bbdb`).
  Named `e2e-wt-t161` instead of `e2e-wt` so it cannot collide with another worker's worktree.
  Note: `git worktree add` fired the repo's `post-checkout` hook, which launched a background graphify rebuild
  (log `/c/Users/amit0/.cache/graphify-rebuild.log`). Not mine to stop; mentioned so nobody is surprised.
- `node_modules` = junction to the repo's `node_modules`. Repo `node_modules` top-folder count BEFORE: **586**.
- `.env`, `.env.local` copied. `npx vite build` in the worktree: OK in 31 s.
- Runner: scratch config `playwright.t161.config.ts` in the worktree (imports the repo config, overrides
  baseURL -> `http://127.0.0.1:3161`, workers 1, retries 0, trace retain-on-failure, no webServer,
  ignores `coach-walk.spec.ts` + `visual-qa.spec.ts`). Preview `vite preview --port 3161 --strictPort` and the
  runner are started and tree-killed in one shell call (`t161-run.ps1`).
- `settings-s20.spec.ts:1711` and `switch-parity-s27.spec.ts:80` build their own browser context with a
  hardcoded `baseURL: 'http://localhost:4173'`, so they ignore any config baseURL. In the WORKTREE copy only, that
  literal was replaced with `http://127.0.0.1:3161` so they can run here.
- Suite size at HEAD (scratch config, coach-walk + visual-qa excluded): 108 tests in 15 files = 54 per project
  x 2 projects (Desktop Chrome, Mobile Chrome Pixel 5). 18 of them are `test.fixme` (journeys/*).

## Runs
(filled in below as each chunk finishes)

### First pass at HEAD 127bbdb (retries 0), 3 chunks, 108 tests
| Chunk | Specs | Time | Passed | Failed | Skipped |
|---|---|---|---|---|---|
| A | a11y, admin-qa, bigthree-qa, journeys/*, level-qa, onboarding-qa, picker-chrome-qa, picker-density-qa, restdays-qa, smoke | 193 s | 36 | 8 | 18 (all `test.fixme` in journeys/*) |
| B | switch-parity-s27, journey-t099 | 824 s | 8 | 4 | 0 |
| C | settings-s20 | 2252 s (hit the 37.5-min global cap) | 12 | 1 timed out | 21 never ran (cap) |

Slowest: `settings-s20.spec.ts:1082` "s23 scroll-stitch" sat 1500 s (its own 25-min test timeout) inside
`wipe()` -> `page.evaluate` (line 107), then the global cap stopped the rest. `journey-t099.spec.ts:240` ~212 s
per project, `:2031` ~101 s.

Failing tests (both projects unless noted):
- `bigthree-qa.spec.ts:30`, `level-qa.spec.ts:30`, `restdays-qa.spec.ts:31` — seed step throws
  `NotFoundError: ... object stores was not found` from `indexedDB.open('sparkos-fitness-db', 9)`.
- `picker-density-qa.spec.ts:162` — "picker reopened itself after dismiss".
- `switch-parity-s27.spec.ts:385` (x2 widths) — `ReferenceError: tag is not defined` at line 507.
- `settings-s20.spec.ts:1082` (Desktop) — timeout in `wipe()`; Mobile half of settings-s20 never ran.

### Triage and fixes (spec files in the MAIN tree `e2e/`, copied to the worktree and re-run)
| Spec | Before | Verdict | What I changed | After |
|---|---|---|---|---|
| `bigthree-qa.spec.ts:30` | FAIL x2 | STALE | Boot as a guest (`skip_auth`, `onboarding_completed`, reload) and wait until `sparkos-fitness-db` exists before seeding | PASS x2 |
| `level-qa.spec.ts:30` | FAIL x2 | STALE | same | PASS x2 |
| `restdays-qa.spec.ts:31` | FAIL x2 | STALE | same | PASS x2 |
| `picker-density-qa.spec.ts:162` | FAIL x2 | STALE (locator) | `getByRole('button', { name: 'סגור', exact: true })` | PASS x2 |
| `switch-parity-s27.spec.ts:388` (was :385, both widths) | FAIL x4 | SPEC BUG | Added the missing `tag()` helper next to `ratio()` | PASS x4 |

Why each is stale, not an app bug:
- bigthree / level / restdays: their own comment says "First load lets the app create the IndexedDB stores".
  Batch 48 commit `127bbdb`: "First launch (T-155): welcome with "בואו נתחיל" (guest onboarding) and "כבר יש לי
  חשבון"". `/` now shows that welcome screen (the failure snapshot shows it), which opens no database. The
  spec's `indexedDB.open('sparkos-fitness-db', 9)` then CREATED an empty v9 database with no stores, so the
  `transaction('workout_sessions')` threw. A real user never opens the DB by hand, so this is test-only.
- picker-density back test: the trace line `PICKER_BACK_TRACE closers=2`. A non-exact `name: 'סגור'` also matches
  the pre-workout screen's "סגור וחזור למסך הבית" (`PreWorkoutScreen.tsx:295`), which comes first in the DOM, so
  `.first()` + `force` clicked a point covered by the sheet and nothing closed. With the sheet's own button the
  sheet closes and stays closed, so the "picker reopens on back" bug that test guards is NOT back.
  (The label dates from `69d7d87`, 2026-08-28, not batch 47/48; why it only collides now is not proven.)
- switch-parity site2: line 507 calls `tag(flipped)`, which is defined nowhere in the file (added in `07106b7`).
  The branch only runs when the in-workout settings sheet has the `רטט` switch, so it never executed before.
  After the fix the BEFORE/AFTER knob assertions in that branch run and pass.

Biome on the 5 edited files: 2 format errors + 1 warning, all on lines I did not touch
(`restdays-qa.spec.ts` lines 116/168/184 and `switch-parity-s27.spec.ts` 147/210/351/363 in the new numbering).
Left alone per the brief (no whole-file reformatting).


### settings-s20 second try (without the hanging test)
`--grep-invert=scroll-stitch`, 14-min cap: 13 passed (Desktop), then the cap stopped it again. The 427 s of passed
tests leave ~410 s spent inside Desktop `settings-s20.spec.ts:2520` "T-092 g3 bottom sheet drag grabber", which
never finished (the JSON report lists it as skipped). Over both tries, settings-s20 Desktop: 14 tests passed,
`:1082` hung, `:2520` did not finish, `:2618` and `:2713` never started. Its Mobile half (17 tests) never ran.

## Final table
| Spec | Before | Verdict | Change | After |
|---|---|---|---|---|
| a11y | 12/12 | — | — | — |
| admin-qa | 2/2 | — | — | — |
| bigthree-qa | 0/2 | STALE (batch 48 welcome-first) | guest boot + wait for DB | 2/2 |
| journeys/* | 18 `fixme` | not run by design | — | — |
| journey-t099 | 4/4 | — | — | — |
| level-qa | 0/2 | STALE (batch 48 welcome-first) | guest boot + wait for DB | 2/2 |
| onboarding-qa | 12/12 | — | — | — |
| picker-chrome-qa | 2/2 | — | — | — |
| picker-density-qa | 2/4 | STALE locator | `exact: true` on `סגור` | 4/4 |
| restdays-qa | 0/2 | STALE (batch 48 welcome-first) | guest boot + wait for DB | 2/2 |
| smoke | 6/6 | — | — | — |
| switch-parity-s27 | 4/8 | SPEC BUG (`tag` undefined) | add `tag()` helper | 8/8 |
| settings-s20 | Desktop 14 pass, 1 hang, 1 unfinished, 2 not run; Mobile 0 of 17 run | UNRESOLVED | — | — |

Totals outside settings-s20: before 44 pass / 12 fail / 18 fixme; after fixes 56 pass / 0 fail / 18 fixme.

## REAL defects found
None proven. Nothing that failed turned out to be the app's fault. The two settings-s20 stalls are not
attributed to the app:
1. `settings-s20.spec.ts:1082` sat 24 min in the spec's own `wipe()` (`page.evaluate` at line 107: delete every
   IndexedDB database) on its 3rd theme combo, after 2 combos had worked (last file written 05:23:42). The app does
   close its connection on `versionchange` (`src/services/indexedDBCore.ts:70`), so an app-side block is not
   shown. Unknown whether the harness or the app is at fault.
2. `settings-s20.spec.ts:2520` T-092 g3 ran ~7 min without finishing. Not triaged (no time left).

## Not verified, and why
- settings-s20 Mobile half (17 tests) and Desktop `:2618`, `:2713`: the spec needs more than 50 min on this host
  and the budget ran out. Traces of the hang: `C:\Users\amit0\.kiro\crew\scratch\runtime-29c87fb4\t161-out\C\`
  (`test-results\settings-s20-s23-*\trace.zip`), HTML report `t161-out\C\html\`.
- `coach-walk.spec.ts` and `visual-qa.spec.ts`: skipped by the brief.
- `tsc`: `npx tsc --noEmit` was not run. The e2e files are checked by Playwright's transpile only, and every
  edited test then passed, so the new code runs. Biome: the 5 edited files carry only the pre-existing
  diagnostics listed above.

## Needs from others / follow-ups (ranked)
1. Lead: settings-s20 is too slow for a gate (>50 min with 2 projects). Run its Mobile half on its own, open the
   `:1082` trace, and give `wipe()` a time limit (or a fresh browser context per combo) so a stuck delete fails in
   seconds instead of 25 minutes.
2. `settings-s20.spec.ts:1711` and `switch-parity-s27.spec.ts:80` hardcode `baseURL: 'http://localhost:4173'` in
   their own `browser.newContext`, so they ignore the config and cannot run on any other port. Taking the
   project's baseURL instead is a 2-line change I did not make (outside the minimal fix).
3. 18 `test.fixme` journeys are dead weight; `workout-start-save-summary.spec.ts` says its guest path needs no
   Supabase, so T-162's trainee walk may make it redundant. Delete or revive it.
4. Pre-existing biome format errors in `restdays-qa.spec.ts`, `switch-parity-s27.spec.ts` (and `journey-t099`).

## Cleanup (done, in the brief's order)
`cmd /c rmdir <wt>\node_modules` (LinkType was Junction) -> `git worktree remove --force` -> `git worktree prune`.
`git worktree list` shows only the main tree, the folder is gone. Repo `node_modules` top folders: 586 before,
586 after rmdir, 586 at the end; `@playwright/test/cli.js` and `vite/bin/vite.js` still present.
Screenshots: `visual-qa/b49/T-161/bigthree-seed-fail-light.png` (failure on the welcome screen, checked),
`picker-close-fail-light.png`, `settings-s23-timeout-light.png`.

## Files touched
`e2e/bigthree-qa.spec.ts`, `e2e/level-qa.spec.ts`, `e2e/restdays-qa.spec.ts`, `e2e/picker-density-qa.spec.ts`,
`e2e/switch-parity-s27.spec.ts`, this report, `visual-qa/b49/T-161/*` (gitignored). No `src/` edits.
