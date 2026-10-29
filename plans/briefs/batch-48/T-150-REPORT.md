# T-150 REPORT: one body weight, one name

Status: **done**, Build items 1-4 implemented and verified. Started 03:07, finished 03:27.

## 1. What changed (before -> after)

**Weight.**
- Before: the app kept two weights. Settings saved one (`user_profile.weight`). Progress saved weigh-ins. Nothing
  connected them, so the calorie target, workout calories and the AI coach kept using the weight from onboarding
  or Settings, no matter how many weigh-ins the user logged.
- After: **the latest weigh-in is the body weight.** The profile weight is used only when the user has never
  weighed in.
  - Editing the weight in Settings records a weigh-in for today. If today already has one, it is updated, so
    Progress always has one entry per day.
  - Logging, editing or deleting a weigh-in writes the latest weigh-in back into the profile weight. That keeps
    the readers that read the profile directly correct.
  - Opening Settings shows the latest weigh-in in the weight row.
  - When two weigh-ins share a date, "latest" now means the one written last. Before, the order was random.

**Name.**
- Before: the greeting name (Settings › פרטים אישיים) and the name a coach sees (`profiles.display_name`) were
  separate.
- After, for a signed-in user:
  - When Settings loads, an empty public name is filled once from the local name. So is the email-prefix default
    the server writes at sign-up.
  - A name the user chose in the public editor is never overwritten.
  - Editing the name in Settings updates both names.
  - An open public editor shows the new name right away, so its "שמירת פרופיל" button cannot write the old name
    back.
- A guest keeps only the local name. No server call is made.

### Body-weight readers: before -> after (brief item 1)
| # | File:line | Used for | Before | After |
|---|-----------|----------|--------|-------|
| 1 | `src/pages/nutrition/components/GoalsEditor.tsx:151-158` | calorie target (auto-calc) | `user_profile.weight`, stale after weigh-ins | same code, unchanged file. `user_profile.weight` now follows the latest weigh-in |
| 2 | `src/components/workout/hooks/useWorkoutSave.ts:143` | strength-session calories | `readAthleteProfile().weightKg` (profile ?? onboarding) | same code, unchanged file. Now gets the latest weigh-in |
| 3 | `src/pages/cardio/CardioDetail.tsx:91` | cardio detail calories | as #2 | as #2 |
| 4 | `src/services/ai/contextBuilder.ts:295` | AI coach context | as #2 | as #2 |
| 5 | `src/pages/cardio/useBodyWeightKg.ts` (CardioLogPage, CardioLivePage) | cardio log/live calories | its own copy of "latest weigh-in, else profile" | reads through `getBodyWeightKg()` |
| 6 | `src/services/strava/stravaSync.ts:104-111` | imported-run calories | its own copy of the same rule | unchanged (already the rule; see Needs #5) |
| 7 | `src/pages/Progress.tsx:147` | BMI | latest weigh-in only | unchanged. A Settings edit now creates a weigh-in, so BMI appears |

Readers #1-#4 read the profile synchronously, inside files outside my Ownership. Switching them to the async
reader needs call-site changes, not just a new import line. So the fix for them is the write-through (latest
weigh-in -> `user_profile.weight`). Making those files call the reader directly is listed under Needs #2. I changed
no import line outside my list.

### What the coach roster shows for a trainee with no display name (brief item 2)
- With a NULL name, the roster shows the generic **"מתאמן"** (`src/pages/coach/rosterPrimitives.tsx:326,585`,
  `CoachClients.tsx:325,358`, `ClientDetail.tsx:52`, `messageService.ts:227`).
- In practice the name is rarely NULL. The sign-up trigger `handle_new_user()`
  (`supabase/migrations/20260529000000_coach_platform.sql:91-109`) fills it with metadata `display_name`, then
  `name`, then the **email prefix**. So:
  - an email sign-up appears to the coach as e.g. `dana.cohen92`;
  - a Google sign-up appears with the Google name;
  - Apple "hide my email" appears as a random relay prefix.
- That is why the fill also treats "equals the email prefix" as unset. It is one line in `isUnsetDisplayName`;
  delete it to go back to the brief's literal "empty only".

### Should the public name field be folded away? (brief item 3, lead's decision)
After this change, the public name equals the local name for most users. The public editor's "שם תצוגה" field is
now a second way to edit the same thing, and it works in one direction only (editing it there does not change the
greeting). Avatar, bio and the visibility switch are genuinely different and should stay.
My recommendation: **delete the "שם תצוגה" field from the public editor** and keep the name in פרטים אישיים
only. I did not remove anything.

## 2. Files touched
- `src/services/bodyWeightReader.ts`: NEW. `resolveBodyWeightKg` (pure precedence), `getBodyWeightKg()`,
  `isRecordableProfileWeight` (30-300, Settings' own band), `recordWeighInFromProfile(kg, date=today)`.
- `src/services/bodyStatsService.ts`:
  - `compareWeighInsNewestFirst`: same-day tie broken by last write; used by `getLatestWeight`.
  - `syncProfileWeightToLatest()`: writes into an EXISTING `user_profile` only, then mirrors it. It is called after
    `addBodyWeight`, `updateBodyWeight` and `deleteBodyWeight`.
- `src/pages/cardio/useBodyWeightKg.ts`: reads through `getBodyWeightKg()`.
- `src/services/profile/displayNameSync.ts`: NEW. `isUnsetDisplayName`, `fillDisplayNameOnce` (a per-account
  localStorage flag `display_name_filled_v1:<uid>`), `pushDisplayNameFromSettings`, `onDisplayNameUpdated`.
- `src/pages/settings/hooks/useSettingsState.ts`:
  - a weight edit becomes a weigh-in;
  - a signed-in name edit updates the display name;
  - on load, the weight row shows the latest weigh-in and the one-time fill runs.
- `src/pages/settings/sections/ProfileEditSection.tsx`: listens for a pushed name (6 lines).
- Tests:
  - new: `src/services/__tests__/bodyWeightReader.test.ts`, `src/services/profile/__tests__/displayNameSync.test.ts`,
    `src/pages/settings/sections/__tests__/ProfileEditSection.nameSync.test.tsx`;
  - extended: `src/pages/settings/hooks/__tests__/useSettingsState.test.ts`.
- Not touched (owned, no change needed): `src/utils/tdee.ts`, `src/services/bodyWeightDb.ts`,
  `src/services/profile/profileService.ts`, `src/pages/settings/sections/ProfileSection.tsx`.
- Outside the repo: the browser script `C:\Users\amit0\.kiro\crew\scratch\runtime-29c87fb4\t150-check.cjs`. Screenshots
  are in `visual-qa/b48/T-150/`.

## 3. Commands and real results
- `npx tsc --noEmit`: exit 0, **0 errors** (whole project).
- `npx biome check <my 10 files>`: "Checked 10 files. No fixes applied." (`--write` was run on my files only.)
- `npx vitest run` on my files plus `tdee`, `bodyStatsService`, `ProfileEditSection`, `no-emoji` and
  `no-bare-origin-links`: **9 files, 66 tests passed**.
- `npx vitest run` on the 20 neighbouring files that import the changed modules (Settings page shells,
  sync/ledger, `localStateMirror`, strava, AI context, intelligence, progress, onboarding, `settingsService`):
  **20 files, 232 tests passed**. Their stderr auth-lock lines are existing log output, not failures.
- Browser check as a guest: vite on 3157, a bounded script (4 s per action, 180 s cap,
  `WaitForExit(200000)`), and vite stopped in `finally`. Port 3157 had 0 listeners afterwards. From `log.txt`:
  - before: profile weight 68, no weigh-ins;
  - after typing 74 in Settings: profile weight 74, weigh-in `2026-10-29=74`;
  - Progress › גוף: "משקל נוכחי 74 KG", BMI 25.6 (74 / 1.70² = 25.6), and 68 is no longer shown;
  - back in Settings, the weight row is still 74.
  - I opened `progress-body-light.png`, `progress-body-dark.png` and `settings-weight-light.png`. They show the
    same values, and both themes read.

## 4. Not verified, and why
- Signed-in flows in a browser (the fill, the push, what the coach sees). They need a real account and server
  writes, and COMMON forbids writing to the live project. They are covered by unit tests with a mocked profile
  service only.
- Whether the live database really has the `handle_new_user()` trigger. I read the migration file, not the live
  database.
- Two weight paths, by unit tests only: weigh-ins pulled from the cloud, and a weigh-in logged in Progress showing
  up in the calorie target.

## 5. Needs from others / follow-ups (ranked)
1. **Coach files owner, or T-155:** call `fillDisplayNameOnce({ userId, email, localName })` from
   `src/contexts/CoachContext.tsx` `refresh()`. It already loads the profile on every signed-in launch. Today the fill
   runs only when Settings opens, so a trainee who never opens Settings still shows the coach the email prefix.
   About 3 lines plus 1 import.
2. **Nutrition / workout / cardio / AI owners (optional hardening):** read the weight through the one function at
   `GoalsEditor.tsx:151` (`await getBodyWeightKg()` in `handleAutoCalc`), `useWorkoutSave.ts:143`,
   `CardioDetail.tsx:91` (`useBodyWeightKg()`) and `contextBuilder.ts:295`. They are correct today through the
   write-through, with two gaps:
   - a user who has no `user_profile` key yet;
   - an existing user whose old weigh-ins predate this change, until they open Settings or log a weigh-in.
3. **Progress owner:** BMI at `Progress.tsx:147` could use `getBodyWeightKg()` so a profile-only weight also gets a
   BMI. Low priority.
4. **Onboarding owner (decision):** record the onboarding weight as the first weigh-in, so Progress has a starting
   point.
5. **Strava owner:** `stravaSync.ts:104-111` duplicates the rule; it could call `getBodyWeightKg()`. Same behaviour.

### Risks the tests do not cover
- Every weigh-in now also queues one `setting:update` cloud mirror of `user_profile`, when the profile exists.
- A weigh-in dated in the future would win over today's Settings edit.
- The Settings name push is not queued offline. If it fails, the next name edit retries.
- A user who deliberately set the public name to exactly their email prefix gets it replaced once by the local
  name.
