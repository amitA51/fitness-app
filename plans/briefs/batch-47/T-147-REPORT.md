# T-147 — Sign-in: report (written incrementally)

Status: DONE (started 2026-10-28 23:55, finished 2026-10-29 00:23)

## Unit 1 — State machine audit (code read, no browser yet)

Auth states live in `src/contexts/AuthContext.tsx` (`AuthStatus = loading | authenticated | guest |
unauthenticated`, :39) and are rendered by `src/AppRouter.tsx` (`loading` → `PageLoader` :285,
`/reset-password` short-circuit :298, `unauthenticated` → Login on every path :311-326, otherwise
onboarding or the app shell).

| State / transition | What happens today | Verdict |
|---|---|---|
| loading, slow network, signed in | Stored session is painted at once (`AuthContext.tsx:243-247`), no wait on the token refresh | OK — no login flash |
| loading, nothing stored, SDK hangs | 3 s fallback → Login (`:262-270`) | OK |
| offline launch, signed in | `getSession` unreachable → `keepStoredSession()` keeps the user in (`:257-261`, `:281-284`, `:297-300`) | OK — not kicked to login |
| refresh fails because server is down (5xx/429/timeout) | `lib/supabase.ts supabaseFetch` turns it into a retryable throw, session kept | OK |
| refresh token REJECTED (signed out on another device with "all devices", account deleted, token reuse) | auth-js removes the session and emits SIGNED_OUT → `applySession(null)` → Login (`:211-214`). **No explanation shown.** | **BUG** (see below) |
| `auth:session-expired` (401 on getSession/getUser) | handler sets unauthenticated and calls `showToast('החיבור פג. התחבר מחדש.')` (`:322-341`). The toast container lives inside `AppShell` (`AppRouter.tsx:951`), which unmounts the same moment → **the toast is never shown**; copy is also masculine singular. | **BUG** |
| guest | `skip_auth` flag (`:83-89`, `:344-352`) | OK |
| guest → Login → first account | `clearGuest()` marks a claim (`guestClaim.ts`), `applySession` passes `claimGuestData` (`:167-171`) → `authSessionTransition.ts:106-115` adopts (re-stamps queue, `syncAllData`). **Already automatic** — DEPLOY-TODO's "manual Settings button" is stale. **No confirmation is shown to the user.** | gap (fixed below) |
| guest adoption on a slow network | `adoptGuestDataForUser` (`offlineQueue.ts:1540-1569`) AWAITS a full `syncAllData()` inside the auth transition, so the Login screen stays up (button no longer spinning) until every table is pushed | **RISK, outside my files** (Needs) |
| email-unconfirmed (sign-up without session) | confirm screen with resend + 30 s cooldown + rate-limit messages (`SignUpStep.tsx:107-146, 148-308`) | OK, copy masculine ("בדוק את הדוא"ל שלך") |
| sign-in with unconfirmed email | Hebrew message only, **no way to resend** from the sign-in screen (`SignInStep.tsx:71-80`) | gap |
| password recovery link, same device web | `/reset-password` route before every gate (`AppRouter.tsx:298-309`), page handles verifying/ready/invalid/expired | OK |
| password recovery requested **inside the Android/iOS app** | `resetPassword()` sends `redirectTo: ${window.location.origin}/reset-password` (`supabaseAuth.ts:551`) = `https://localhost/...` / `capacitor://localhost/...` — a link no mail client can open; Supabase falls back to the Site URL root, i.e. the user is signed in on the web **without ever being asked for a new password** | **BUG** |
| double-tap on submit | `setLoading(true)` runs synchronously before the first `await` in every form, the submit button is `disabled={loading}`, and a disabled default button blocks Enter-key submission | OK (checked) |
| raw English / codes to users | all server errors go through `classifyAuthError` → Hebrew (`authErrors.ts`). Exceptions: `SignInStep.tsx:66` shows "Supabase" in user copy | minor BUG |
| sign-up password rule | sign-up checks only length ≥ 8 (`SignUpStep.tsx:63-67`); reset page and `updatePassword` require letter + digit (`supabaseAuth.ts passwordRuleError`) — two rules for one account | inconsistency |


## Unit 2 — Fixes made (all in my Ownership list) — DONE, tests green

| # | Before | After | File |
|---|---|---|---|
| F1 | "Forgot password" requested inside the Android/iOS app sent a link to `https://localhost/reset-password` / `capacitor://localhost/...` — unopenable; Supabase fell back to the site root and the link just signed the user in on the web, never asking for a new password | inside the apps the link goes to the public site (`PUBLIC_SITE_ORIGIN` = `https://fitness-app-amit.netlify.app`, override `VITE_PUBLIC_SITE_URL`) `/reset-password`, which has the reset page. Web unchanged | `src/services/supabaseAuth.ts` (`emailLinkOrigin`, `resetPassword`) |
| F2 | Server-ended session (signed out on all devices, account deleted, refresh token refused) dropped the user on Login with no word. The expiry handler's toast (`החיבור פג. התחבר מחדש.`, masculine) could never show: its container is in the signed-in shell, which unmounts at that moment | a one-line notice "החיבור לחשבון הסתיים. התחברו שוב כדי להמשיך." pinned to the top of Login, closable (44px), cleared on the next sign-in. A sign-out the user tapped on this device shows nothing (`noteSignOutRequested` / `wasSignOutRequested`) | `src/contexts/AuthContext.tsx`, `src/services/supabaseAuth.ts` |
| F3 | Guest → first account adoption already ran automatically (`claimGuestData`), but silently | one-line confirmation "הנתונים ששמרתם כאורח עברו לחשבון שלכם." for 6 s, shown only when the transition really adopted (owner changed, nothing wiped). Conflict rules in `authSessionTransition.ts` untouched | `src/contexts/AuthContext.tsx` |
| F4 | Sign-in with a never-confirmed email: Hebrew error and a dead end | the error card now has "שלחו לי קישור אימות חדש" (44px), with sent / rate-limit / failure lines (aria-live) | `src/pages/login/steps/SignInStep.tsx` |
| F5 | Google/Apple tapped while offline: web redirect replaced the app with the browser's offline page | answers `unreachable` → "השרת לא עונה כרגע. בדקו את החיבור לאינטרנט..." and stays on the screen | `src/services/supabaseAuth.ts` (`signInWithProvider`) |
| F6 | Sign-up accepted any 8 characters; the reset page demands a letter + a digit | sign-up uses the same `passwordRuleError`; placeholder says "לפחות 8 תווים, אות וספרה" | `SignUpStep.tsx` |
| F7 | Copy: "Supabase" in user text; masculine singular ("בדוק את הדוא"ל שלך", "צור חשבון", "צור את החשבון שלך", "הזן שוב", "שכחת סיסמה?", "שלח קישור איפוס", "נשלח קישור לאיפוס לדוא"ל שלך"); typo "אם החוזר נמשך" | plural neutral voice: "בדקו את המייל", "יצירת חשבון", "כמה פרטים ומתחילים", "הקלידו שוב את הסיסמה", "שכחתם את הסיסמה?", "שליחת קישור לאיפוס", "נשלח לכם קישור לאיפוס הסיסמה במייל"; spam-folder hint on both "check your email" screens; "הקישור תקף לשעה"; "אם זה נמשך" | `SignInStep.tsx`, `SignUpStep.tsx`, `ForgotPasswordStep.tsx` |

Checked and left alone (already correct): double-tap on submit (proved by a new test: 2 clicks + Enter = 1 request),
login flash on slow network, offline launch, refresh failure on server outage, reset link expired/reused.

Tests added: AuthContext +6 (server sign-out notice, own sign-out silent, expiry notice, cleared on sign-in + close
button, guest adoption confirmation + `claimGuestData` passed, no confirmation on ordinary sign-in);
supabaseAuth +3 (native reset link → public site, offline OAuth, sign-out marker); authSteps +4 (password rule,
resend offered + sent, resend rate-limited, double submit). Existing tests updated for the new button/heading text.

Commands (real results):
- `npx biome format --write <8 files>` → Fixed 2 files; `npx biome check <8 files>` → exit 0
- `npx tsc --noEmit` → 0 errors in my files (10 lines of errors, all in other workers' files: CoachRequestCard.test,
  useWorkoutEffects, CardioPage, CardioEntryForm)
- `npx vitest run src/contexts/__tests__/AuthContext.test.tsx src/services/__tests__/supabaseAuth.test.ts
  src/pages/login/steps/__tests__ src/services/__tests__/nativeOAuth.test.ts src/services/__tests__/guestClaim.test.ts`
  → **6 files, 96 tests passed**


Later addition: `ChoiceStep.tsx` OAuth error box moved from the mono font (Hebrew read letter-spaced and broken in
the screenshot) to the body font, and `textAlign: 'right'` → `'start'`. Re-ran: biome check exit 0 on all 9 files,
tsc 0 errors in my files, vitest on 8 files (adds authSessionTransition + SettingsSignOutGuard) → **120 passed**.

## Unit 3 — Google, per platform (code path + owner config)

| Platform | Path in code | Owner config it needs | Verdict |
|---|---|---|---|
| Web | `signInWithOAuth({ redirectTo: invite URL ?? window.location.origin })` (`supabaseAuth.ts` `signInWithProvider`). Returns to `/` (or `/join?code=` for an invite); `AuthContext` waits for the callback instead of painting a stored user (`hasPendingAuthCallback`) | Supabase → Auth → URL Configuration: Site URL = production origin, Redirect URLs include it (and `/join**`). Google Cloud OAuth client: authorised redirect URI `https://qxhgmqxiomidmimpnjvs.supabase.co/auth/v1/callback` | OK in code. Root `/` return is right: there is no deep route to restore for a signed-out user |
| Android | system browser (Custom Tab) + PKCE, callback `com.sparkos.fitness://auth/callback` (`nativeOAuth.ts`), listener installed at boot (`main.tsx:135`), intent-filter `AndroidManifest.xml:36`, `@capacitor/app` 8.1.2 + `@capacitor/browser` 8.0.5 in package.json | Redirect URLs must contain `com.sparkos.fitness://**` (DEPLOY-TODO.md:23 — still unchecked) | OK in code; **will fail until that redirect URL is added** (Supabase then sends the user to the Site URL in the browser, and the app never gets the code) |
| iOS | Google hidden unless `VITE_APPLE_SIGN_IN=true` (`ChoiceStep.tsx offersGoogle`, guideline 4.8); URL type in `ios/App/App/Info.plist:20-23` | same redirect URL + Apple setup (STORE-LAUNCH.md §3) | OK. Today an iPhone gets email + password only |

**Live proof that Google is enabled: NOT verified.** This worker's toolset has no Supabase MCP and no tool_search,
so the read-only `select provider, count(*), max(created_at) from auth.identities group by provider` could not be run.
The lead (or a worker with the MCP) should run exactly that query.

## Unit 4 — Guest → account

Finding: the adoption is **already automatic**. `clearGuest()` (`AuthContext.tsx`) marks `sparkos_guest_claim_pending`,
the next sign-in passes `claimGuestData`, and `authSessionTransition.ts:106-115` adopts (re-stamps the guest's queued
changes to the new account, then `syncAllData()` pushes everything) **only** when the device's owner marker is empty or
the guest marker — a device that belonged to another account still wipes. DEPLOY-TODO.md:153 ("manual button in
Settings") is stale and can be ticked by the lead.
What was missing was the confirmation: now F3 above. Conflict rules unchanged (I did not touch authSessionTransition).

## Unit 5 — More providers (report only, nothing enabled)

Recommended order:
1. **Magic link (email OTP)** — cheapest. Code: one `signInWithOtp({ email, options: { emailRedirectTo } })` call + a
   "send me a sign-in link" button; the callback path already exists (`hasPendingAuthCallback`). Owner: nothing new in
   Supabase (email provider is on), BUT the built-in Supabase mailer is limited to a few emails per hour — a **custom
   SMTP** (Resend/Postmark, free tier ~3,000/month) is required before marketing, and it also fixes the same limit on
   confirmation and reset emails. In the native apps the link opens the browser, not the app (same as reset): a 6-digit
   code typed into the app is the better UX there (`verifyOtp({ type: 'email' })`). ~0.5 day.
2. **Sign in with Apple** — already wired, hidden. Owner steps in `docs/STORE-LAUNCH.md` §3 (~30 min after the Apple
   Developer account, $99/year), `VITE_APPLE_SIGN_IN=true`, and `account-delete` must revoke the Apple token first.
   Mandatory before the iOS app can show Google.
3. **Phone OTP (Israel)** — useful for coaches' trainees who live on WhatsApp. Needs an SMS provider in Supabase
   (Twilio / MessageBird / Vonage). Cost ~US$0.05–0.10 per SMS to Israeli numbers plus Twilio Verify fees; needs a
   rate limit and CAPTCHA (Supabase supports hCaptcha/Turnstile) or SMS-pumping fraud gets expensive. Code: phone field
   with `+972` normalisation (`dir="ltr"`), `signInWithOtp({ phone })`, `verifyOtp({ type: 'sms' })`. ~1 day.
4. **Facebook** — lowest value. Meta app + business verification, privacy URL and data-deletion callback; Apple 4.8
   then also requires Apple on iOS. Same native PKCE path as Google (`NativeOAuthProvider` would add `'facebook'`).

## Unit 6 — Advisors

**NOT run** (no Supabase MCP in this worker). From the repo's own records the last known open security advisor is
**Leaked Password Protection disabled** (`REMAINING-WORK.md:24`, `docs/COACH-MANUAL-SETUP.md:60`) — an Auth dashboard
toggle, not SQL. Remediation: <https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection>.
No migration file was written: writing SQL for findings nobody has listed live would be guessing. The lead should run
`get_advisors` (security + performance) and hand any SQL findings to `fitness-data` or back to me.

## Browser verification (port 3147, session b47-auth, 390x844, light + dark)

Screenshots in `visual-qa/b47/T-147/` (18 files): `login-choice-first-visit`, `login-choice`, `signin-bad-email`,
`forgot-bad-email`, `signup-validation` (1-letter name, password without digit, mismatch), `signup-short-password`,
`choice-google-offline` (page stayed, Hebrew "server not answering"), `signin-offline`, `login-session-ended` (notice,
close button measured 44x44 and closes). All Hebrew messages showed; no horizontal overflow; the only console errors
were the 3 expected ones from the offline sign-in request. Dev server and browser session were stopped/closed.
The ChoiceStep font change was made after the screenshots and was not re-shot.

## What I could NOT verify
- Live identities count (Google in use) and live advisors — no Supabase MCP in this worker.
- Real Google / Apple round trips, a real confirmation email, a real reset email, the native apps on a device.
- The guest-adoption notice in a browser (needs a real sign-up on live, which is forbidden); covered by a unit test.

## Needs from others / follow-ups (ranked)
1. **Owner (Amit):** Supabase Redirect URLs add `com.sparkos.fitness://**` (Android Google is broken without it) and
   `https://fitness-app-amit.netlify.app/reset-password` (my F1 sends the app's reset link there). Turn on Leaked
   Password Protection. Set up custom SMTP before marketing (built-in mailer allows only a few emails per hour).
2. **offlineQueue owner:** `adoptGuestDataForUser` (`src/services/offlineQueue.ts:1540-1569`) awaits a full
   `syncAllData()` inside the auth transition, so after a guest signs up the Login screen stays up (button no longer
   spinning) until every table is pushed — on a gym's mobile data that can be many seconds and invites a second tap.
   Re-stamp synchronously, then gate only the first pull on the push, not the screen.
3. **CookieConsentBanner owner:** on a first visit the banner (`src/components/consent/CookieConsentBanner.tsx`,
   fixed bottom, z 60) covers the sign-in/sign-up submit button — my first scripted run could not click "התחברות"
   until "רק הכרחי" was tapped. Its copy also uses the singular "הסכמתך".
4. **authContinuation owner:** `getInviteConfirmationRedirectUrl()` builds on `window.location.origin`, so an invite
   sign-up confirmation inside the apps points at `https://localhost/join?...` (same defect as F1).
5. **accountService (T-142/settings):** `deleteAccount` calls `supabase.auth.signOut` directly; calling
   `noteSignOutRequested()` from `supabaseAuth` first would stop the "session ended" notice flashing before the reload.
6. **Lead:** tick DEPLOY-TODO.md:153 (guest → cloud is automatic now, with a confirmation).

Status: DONE (2026-10-29 00:23).
