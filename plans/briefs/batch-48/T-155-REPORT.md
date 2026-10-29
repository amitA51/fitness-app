# T-155 report — welcome-first launch, non-blocking guest adoption, cookie banner

Status: DONE (started 2026-10-29 03:12, finished 03:53). Build list 1-4 done and verified.

## Decision recorded (the lead's; the owner may reverse it)
A first launch opens a short welcome. Its main button "בואו נתחיל" starts onboarding as a guest; the second
button "כבר יש לי חשבון" opens the sign-in choice. Sign-up is offered softly on the first-workout screen and
stays in Settings. An invite link (/join -> sign-up) and the coach request keep their existing account prompts.

## 1. What changed, before -> after
- **First screen.** Before: a new user landed on sign-in / sign-up cards, with "המשיכו כאורח" as a quiet
  button at the bottom. After: a welcome with one line ("כמה שאלות קצרות, ואימון ראשון מחכה לכם. אין צורך
  להירשם עכשיו.") and two buttons. "בואו נתחיל" does exactly what "המשיכו כאורח" did (same guest mode), so the
  age and consent gates behave as they do for any guest today. No gate moved.
- **Who sees the welcome.** Only a device that has never been past the login screen. Everyone coming back to
  sign in gets the sign-in choice directly: a user who signed out, a session that ended, a guest who tapped
  sign-in inside the app, an invite link. The device remembers this with `sparkos_welcome_seen_v1`, which a
  sign-out does not wipe. It is written when either welcome button is tapped and whenever an account is
  signed in, so users who already have accounts also return to the choice after they sign out.
- **"כבר יש לי חשבון"** opens the sign-in choice (the email card, Google and Apple), not the email form alone,
  because the email form has no Google button. So a returning user reaches every sign-in method in one tap.
  Android back on that screen returns to the welcome.
- **Soft sign-up offer.** The first-workout screen now shows guests one line, "האימונים נשמרים כרגע רק במכשיר
  הזה.", and one text button, "שמרו את ההתקדמות בחשבון". It is never a dialog and is hidden when accounts are
  unavailable on the build. Tapping it finishes onboarding the same way "אחר כך" does, so the answers are kept,
  then opens the sign-up form. What the guest saved moves into the new account through the existing adoption.
- **Sign-up no longer holds the screen.** Before: after a guest signed up, the login screen stayed up until
  every table was uploaded. After: the guest's queued changes are re-labelled to the new account (one quick
  local step), the app opens, and the upload runs in the background. If something else holds the sync lock,
  the upload waits and tries again (up to 10 times, 3 s apart) instead of being skipped. When the upload has
  run, one pull follows it.
- **Cookie banner.** Before: it covered the sign-in / sign-up submit button on a first visit. After: it reserves
  its own height. The login page leaves that room, a spacer gives the page the same room at the bottom, and the
  primary-action row of the welcome, sign-in, sign-up and forgot-password screens sticks just above the banner
  while the banner is up. Measured at 390x844: every primary button sits above the banner, and its centre
  receives the tap. The copy "רק לאחר הסכמתך" (singular) became "רק אם תסכימו". Its buttons are now at least
  44px tall.

## 2. Files touched
New:
- `src/pages/login/firstLaunch.ts`: decides first launch vs. returning visitor, the device flag, the sign-up intent
- `src/pages/login/steps/WelcomeStep.tsx`: the welcome screen
- `src/pages/login/components/PrimaryActionRow.tsx`: submit row that sticks above the banner
- Tests: `src/__tests__/firstLaunchGateOrder.test.tsx`, `src/pages/login/__tests__/firstLaunchGate.test.tsx`,
  `src/pages/onboarding/__tests__/firstWorkoutSoftOffer.test.tsx`, `src/services/__tests__/guestAdoption.test.ts`,
  `src/components/consent/__tests__/CookieConsentBanner.test.tsx`

Edited:
- `src/AppRouter.tsx` (gate chain only): marks the device when an account is signed in. When a guest who tapped
  the offer finishes onboarding, it calls `clearGuest()`.
- `src/pages/Login.tsx`: picks welcome or choice as the first step, opens the sign-up form for the offer, sets
  Android back, and sets the min-height minus the banner.
- `src/pages/login/types.ts` (`'welcome'` step), `src/pages/login/steps/SignInStep.tsx`, `SignUpStep.tsx`,
  `ForgotPasswordStep.tsx` (submit row -> `PrimaryActionRow`, nothing else)
- `src/pages/onboarding/steps/FirstWorkoutStep.tsx`: the soft offer
- `src/components/consent/CookieConsentBanner.tsx`: publishes its height (CSS var + `useConsentBannerHeight`),
  adds the spacer, the plural copy and the 44px buttons. Most of its diff is re-indentation from the new
  fragment; `git diff -w` shows the real change.
- `src/services/offlineQueue.ts`: `adoptGuestDataForUser` plus its private helper `pushAdoptedGuestData`, the
  new export `waitForGuestAdoptionPush`, and `SYNC_LOCK_BUSY_ERROR` added to the existing `./syncLock` import
- `src/services/authSessionTransition.ts`: comment only (the push is no longer awaited there)
- e2e specs my gate change breaks, kept to minimal diffs: `e2e/smoke.spec.ts` (asserts "בואו נתחיל"),
  `e2e/journey-t099.spec.ts` (2 taps "המשיכו כאורח" -> "בואו נתחיל"), `e2e/journeys/auth-cloud-sync.spec.ts`
  (fixme spec: taps "כבר יש לי חשבון" first). Note: my first `biome check --write` reformatted ~400 lines of
  journey-t099. I restored the three e2e files to their HEAD bytes with `git cat-file --filters` (read-only)
  and re-applied only my lines. `npm run verify` checks `./src` only, and the HEAD version of journey-t099
  already fails biome on its own.

## 3. Commands and real results
- `npx biome check <my 18 src files>` -> exit 0, "No fixes applied"
- `npx tsc --noEmit` -> exit 0 (0 errors anywhere at 03:50)
- `npx vitest run src/pages/login src/pages/onboarding src/__tests__/firstLaunchGateOrder.test.tsx src/components/consent
  src/services/__tests__/guestAdoption.test.ts src/services/__tests__/authSessionTransition.test.ts
  src/contexts/__tests__/AuthContext.test.tsx src/services/__tests__/offlineQueueFeed.test.ts
  src/services/__tests__/offlineQueueOwnerAndDelete.test.ts src/services/__tests__/offlineQueueTransient.test.ts
  src/services/__tests__/guestClaim.test.ts src/test/no-bare-origin-links.test.ts src/test/no-emoji.test.ts`
  -> **21 files, 217 tests passed**. 27 tests are new: gate order 7, login entry 8, soft offer 4, adoption 4,
  banner 4.
- Browser walk (`$KIROCREW_SCRATCH/t155-walk.cjs`, 4 s per action, 180 s cap, vite on 3155 started and stopped in
  one command): exit 0, no page errors, no console errors. Log: `visual-qa/b48/T-155/log.txt`.
  - Clean first launch -> welcome -> בואו נתחיל -> 6 onboarding screens -> first workout: the soft offer is
    visible. Tapping it opened the sign-up form, with `onboarding_completed=true`, `skip_auth` gone and the
    guest claim pending.
  - Welcome buttons above the banner: at 390x844 (banner top 687, buttons end at 527 and 593) and at 375x667
    (banner top 510, buttons end at 393 and 458).
  - Sign-up submit 602-654 and sign-in submit 602-654: both above the banner (top 687), and the tap point is the
    button itself. A Playwright trial click on "התחברות" was actionable. In the first run, before the sticky
    row, the same check failed with the submit at 710-762, under the banner.
  - Reload after the welcome had been seen -> the choice, not the welcome. "רק הכרחי" -> the reserved room
    (`--fs-consent-banner-h`) was cleared.
  - I looked at the screenshots myself: `01-welcome` light and dark, `03-first-workout-offer` light and dark,
    `04-signup-from-offer` light, `05-signin-choice` light, `06-signin-form-banner` light and dark. Both themes
    read and the RTL layout is correct. The welcome line was reworded after the shots, and only its text changed.

## 4. What I could NOT verify
- A real sign-up: creating auth users on live is forbidden. So the background upload and the pull after it
  were never timed on real gym data. They are covered by unit tests.
- Native Android and iOS: the hardware back button (welcome <-> choice) is unit-tested through a mocked
  `useBackHandler`. The on-screen keyboard together with the banner on a real phone is untested.
- The full suite and `npm run verify` were not run, per COMMON. They are left to the lead.

## 5. Needs from others / follow-ups (ranked)
1. **Sync owner (`src/services/supabaseSyncPull.ts` `runPull`, or `AuthContext.tsx` `pullIfDue`): one line,
   `await (await import('./offlineQueue')).waitForGuestAdoptionPush()` before taking the sync lock.** Today the
   push-then-pull order is guaranteed only for the pull the adoption runs itself. The routine sign-in pull fires
   at the same moment. Usually it finds the lock taken and is deferred, but if it wins the race it runs before
   the push. Per the "PULL POLICY" in `supabaseSyncPull.ts`, merges are per row and never delete, so no row is
   lost or duplicated. Still, the one-line gate makes the order certain for every pull trigger.
2. **Copy, Masthead (`src/pages/login/components/Masthead.tsx`):** the tagline "כתוב סטים. תראה התקדמות." is
   masculine singular, and it is now the first thing a new user reads. Plural: "כתבו סטים. ראו התקדמות.".
   I left it because it is outside the brief, and `e2e/smoke.spec.ts` asserts it.
3. **Banner inside the app (`App.tsx` / `src/constants/zIndex.ts` owner):** the banner is z 60 and the bottom
   nav is z 200. A user who ignores the banner on the welcome meets it in the app with its buttons partly under
   the nav. This existed before my change.
4. **Styles owner (`src/styles/components.css`):** while the banner is up, the sticky submit row partly hides
   the field above it (at rest, half the password field on 390x844; the field scrolls into view).
   `#root { scroll-padding-bottom: var(--fs-consent-banner-h, 0px) }` would scroll a focused field clear of it.
5. **Lead:** the welcome-first decision above is the owner's to confirm or reverse. Reversing it is one line in
   `Login.tsx` (start on `'choice'`).
