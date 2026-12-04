# T-169 report — a browser test gate that runs in minutes, Desktop + Mobile

Status: IN PROGRESS (written incrementally). Started 2026-10-29 13:11.

## Setup
- Main repo at start: branch `overhaul/2026-10-28`, HEAD `5c53eb7`, `git worktree list` = main tree only,
  `git status -- e2e playwright.config.ts` clean. Repo `node_modules` top-folder count BEFORE: **586**.
- Playwright 1.60.0, Node v24.15.0.
- Worktree: `C:\Users\amit0\.kiro\crew\scratch\runtime-c648b3f7\e2e-wt-t169`, detached at `5c53eb7`, made with
  `git -c core.hooksPath=<empty scratch dir> worktree add --detach ...` so the repo's `post-checkout` hook did NOT
  launch a background graphify rebuild (T-161's did). `node_modules` = junction to the repo's (LinkType Junction),
  `.env` + `.env.local` copied, `npx vite build` OK in 27 s.
- Runner: `t169-run.ps1` in the scratch dir. It copies MY files from the main tree into the worktree
  (`playwright.config.ts`, `e2e/*.spec.ts`, `e2e/journeys/*`; never `fixtures/**`, `trainee-walk`, `coach-walk`,
  which stay at HEAD), starts `vite preview --port 3169 --strictPort --host 127.0.0.1`, runs Playwright with
  `PW_BASE_URL=http://127.0.0.1:3169 PW_SKIP_WEBSERVER=1` (walks: `COACH_WALK_BASE_URL` / `TRAINEE_WALK_BASE_URL`
  on the same port), `--retries=0 --trace=retain-on-failure --global-timeout=...`, JSON to the scratch dir, and
  tree-kills the preview in `finally`. Output: `...\scratch\runtime-c648b3f7\t169-out\<tag>\`.

## Unit 1 — `playwright.config.ts`: `PW_BASE_URL` (done)
`baseURL: process.env.PW_BASE_URL || 'http://localhost:4173'`. Default unchanged; `PW_SKIP_WEBSERVER` untouched.

## Unit 2 — BEFORE, every spec except settings-s20 + visual-qa, both projects (done)
Tag `before-all`, 4 workers, retries 0: **wall 291 s**, 92 passed, 8 failed, 18 skipped (all `test.fixme`).
Only failures: `switch-parity-s27.spec.ts:255` and `:388`, both widths, both projects (8) —
`net::ERR_CONNECTION_REFUSED at http://localhost:4173` — its own `browser.newContext` hard-codes 4173 (T-161
follow-up 2). Every other spec passes on **Mobile Chrome (Pixel 5)** too, including both walks (15 + 7 per project).
Long pole: `journey-t099.spec.ts` (sum 313 s Desktop / 266 s Mobile for its 2 tests).


## Unit 3 — why settings-s20's `wipe()` hung (done, proven)
Probe (`zz-t169-diag.spec.ts`, worktree only): 4 wipes in a row in one page, `serviceWorkers` allow vs block,
both projects. Raw output `...\scratch\runtime-c648b3f7\t169-wipe-probe-*.json`.
- SW **allowed** (the config default): the PWA service worker owns a third database, `workbox-expiration`, and never
  closes it. Wipe #1: `SparkOS_Queue` + `sparkos-fitness-db` delete in ~15 ms, `workbox-expiration` fires `blocked`
  and then stays pending. The old `wipe()` counted `blocked` as done, so #1 returned. Wipe #2..#4: the new delete of
  `workbox-expiration` queues behind the pending one and fires NOTHING (no success, no blocked) -> the old `wipe()`
  `page.evaluate` never returns, which is T-161's 24-minute hang (`:1082`) and the unfinished `:2520`. Same on Mobile.
- SW **blocked**: only the app's 2 databases exist; every wipe finishes in 69-144 ms, 4 of 4, both projects.
- Verdict: STALE harness, not an app defect. The app's own databases close and delete at once; a real user never
  deletes databases by hand.

Before-timing of the 4 behaviour tests as they were (A collapsed, B expanded, C round trip x2; with screenshots),
both projects, 4 workers: 8/8 pass, wall ~100 s (sum 115 s Desktop / 153 s Mobile). The slow part of the file is
the 13 capture-only tests (s23, s26, T-092), not the behaviour.


## Unit 4 — settings-s20 split (done) and run
What changed in `e2e/settings-s20.spec.ts`:
- `test.use({ serviceWorkers: 'block' })` for the file, and `wipe()` rewritten: `blocked` no longer counts as done,
  each delete has a 5 s deadline, and a database still not deleted fails with its name
  (`every IndexedDB database must delete within 5 s`) instead of hanging.
- `CAPTURE = process.env.S20_CAPTURE === '1'`. Off (default): A, B, C (`s20 — settings screen ... collapsed`,
  `... expanders open`, `high-contrast round trip @ 390 / @ 1280`) run every assertion they had, but write no PNG
  and no JSON (`shootEl`, `flush`, a new `snap()`, the two `-hc-row` shots and the round-trip JSON are gated).
  The 13 capture-only tests (`s23 capture` x2, `s26 g1/g2/g3` x2 each, `T-092 capture` g1-g5) are skipped with
  the reason `screenshot capture: opt-in with S20_CAPTURE=1, Desktop Chrome only`. The capture sets its own
  390/1280 viewports and writes fixed file names, so on the Mobile project it always skips (a Mobile run would
  overwrite the Desktop files). The file-level `afterAll(flushS26)` is gated too: without it every default run
  overwrote `visual-qa/s26-measure.json` with an empty record list.
- `s26Open` (`:1711` before) takes `test.info().project.use.baseURL` instead of a hard-coded `localhost:4173`.
- No assertion deleted. Where each one now runs by default:
  | Assertion (old place) | Runs by default in |
  |---|---|
  | A: `<html>` classes per combo, on `/settings`, heading visible, every expander collapsed (4 combos x 2 widths) | A, unchanged |
  | B: exactly 2 disclosure triggers for a guest, all read expanded after a tap | B, unchanged |
  | C: HC round trip (workout reachable, menu opens, HC OFF -> ON in the overlay, Settings reads ON, dark toggle keeps HC, survives reload) @ 390 + 1280 | C, unchanged |
  | s23 #1 soft: both `מתקדם` read expanded | covered by B; still in the capture |
  | s23 #1 soft: stitched PNG has content below 1500 px | capture-only (it checks the stitch, not the app) |
  | s23 #2 soft: the same round trip @ 1280x800 | covered by C @ 1280; still in the capture |
  | s26 / T-092 | assert nothing (capture-only by their own headers) |

Runs (4 workers, retries 0, before the lead's memory note):
- Default, both projects: settings-s20 **4 passed + 13 skipped per project**, sum 102 s Desktop / 104 s Mobile.
- `S20_CAPTURE=1`, Desktop: **17/17 passed, wall 194 s** (was > 50 min and never finished in T-161). 279 PNGs +
  the JSONs written in the worktree's `visual-qa/` (deleted with it). `T-092 g3` (the old `:2520` hang) finished.
- Capture holes recorded INSIDE the JSONs (the capture swallows them by design, so no test fails): T-092 g4/g5
  `weight tap target not visible` (light + dark), s26 g2 analytics switch `not in DOM` (8 combos), s26 g3 numpad
  `trigger not visible` (light + dark). Triage in Unit 5.


## Unit 5 — capture holes triaged and fixed (done)
| Hole (recorded in the capture JSON) | Verdict | Evidence | Fix in `settings-s20.spec.ts` |
|---|---|---|---|
| s26 g2: analytics switch `not in DOM`, 8 combos | STALE | `src/pages/Settings.tsx:447` puts `LegalLinksSection` (the `מעקב אנליטיקה ויציבות` switch, `LegalLinksSection.tsx:69`) inside the disclosure "גיבוי, פרטיות ומחיקה"; `s26ExpandAdvanced` only clicked buttons named `/מתקדם/`, so that one stayed shut | `s26ExpandAdvanced` opens every `#main-content button[aria-expanded="false"]` (B already did this) |
| s26 g3: numpad `trigger not visible`, light + dark | STALE | `s26-workout-live-light-390.png` (checked): the first two catalog rows are now `אופני כושר | Stationary Bike` and `Other Cardio` (batch 47 cardio activities) — time/distance fields, no weight numpad | `s26EnterWorkout` types `לחיצת` into the picker search (`input[aria-label="חיפוש לפי שם, שריר או ציוד"]`, the same search journey-t099 uses) before picking |
| T-092 g4/g5: `weight tap target not visible`, light + dark | STALE | same cardio-first catalog; also no warm-up skip | `t092StartWorkout` searches `לחיצת` first and taps `דלגו על חימום` when the warm-up screen shows |

Re-run `S20_CAPTURE=1`, Desktop, **2 workers**: 17/17 passed, wall **384 s**. `t092-capture.json`: 46 records, 0 errors
(g4 numpad + g5 set editor frames now exist); 16 analytics-switch PNGs (8 combos x on/off); 4 numpad-sheet PNGs.
Checked by eye: `t092-g4-numpad-light-full.png` shows the `משקל · WEIGHT` number pad.
Known capture limit (pre-existing, not changed): each worker keeps its own `S26` array and the last one to flush
writes `s26-measure.json`, so a capture with more than 1 worker keeps only part of the s26 records. README says
`--workers=1` for the capture.
