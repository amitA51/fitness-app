# Third-party notices

Sparkos Fitness includes work derived from the following projects.

## IronM — Apache License 2.0

- Project: <https://github.com/thetahealth/ironm> (© the IronM authors, thetahealth)
- License: Apache License 2.0 — <https://www.apache.org/licenses/LICENSE-2.0>

Ported and modified (translated from JavaScript/Python to TypeScript, copy
rewritten in Hebrew, adapted to the Sparkos exercise catalog):

| Sparkos file | Derived from (IronM) | What changed |
|---|---|---|
| `src/services/formCheck/geometry.ts`, `kinds.ts`, `analyser.ts`, `rules.ts`, `voice.ts`, `session.ts`, `report.ts` | `ironm_agent/web/formcheck.js` | TypeScript port; Hebrew cues and summaries; mapping to our exercises (`moves.ts`); per-rep timing; a count-only squat mode when the legs are out of frame; rear-camera option |
| `src/services/formCheck/tracking.ts` | `ironm_agent/web/formcheck.js` (update of 14 Dec 2026: `trimEdges`, curl from any view, swing against the set's first reps) | Same edge-trim rule; side lock, view vote and missing-joint hints are ours |
| `src/services/formCheck/history.ts` | `ironm_agent/form_checks.py` (idea) | Device-local history, last 3 checks in 30 days in the AI coach context |
| `src/services/startWeight.ts` | `ironm_agent/start_weight.py`, `start_weight.yaml` | Same strength-standards table and formula; mapped to our catalog names |
| `src/utils/tdee.ts` (`safeCalorieFloor`) | `ironm_agent/metrics.py` (`safe_floor`) | Floor applied to the auto-calculated cut; warning in the goals editor |
| `src/components/workout/hooks/useWeightTypoGuard.ts` | `ironm_agent/web/app.js` (live weight guard) | Non-blocking toast with a one-tap revert |

Most thresholds in the form-check rules are IronM's; IronM marks most of them
as empirical (tuned on video, not taken from a study). Sparkos re-tuned the
ones that misfired on public test clips (squat depth, knee valgus — now relative
to the standing stance, shrug, lunge depth, RDL bar path) and dropped the heel
check; each change is commented in `rules.ts`.

## Google MediaPipe — Apache License 2.0

- `@mediapipe/tasks-vision` (npm) — pose detection engine, bundled.
- `public/pose/pose_landmarker_lite_f16_v1.task` — Pose Landmarker "lite" model,
  float16 v1 (sha256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`),
  from <https://storage.googleapis.com/mediapipe-models/>. Model card:
  <https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker>.

## KineticAI — ideas only

<https://github.com/omkute101/KineticAI> inspired the per-rep timeline (tap a
rep to replay it, see how long each rep took) and counting squats by shoulder
travel. That repository has no license, so **no code from it is included**;
the Sparkos implementation was written independently.
