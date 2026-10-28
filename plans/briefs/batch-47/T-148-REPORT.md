# T-148 report — feels native on Android and iPhone

Status: DONE (all 6 Build items done or explicitly left with a reason; see "Could NOT verify").

## Findings before any change (read-only)
- Capacitor 8.5.0 ships a built-in `SystemBars` core plugin
  (`node_modules/@capacitor/android/.../plugin/SystemBars.java`). With `viewport-fit=cover` in
  `index.html` (present) and Android System WebView >= 140, it passes the system-bar insets through
  so `env(safe-area-inset-*)` is real inside the WebView, and it pads the WebView's parent by the
  keyboard (IME) height when the keyboard is open. On older WebViews on Android 15+ it pads the
  WebView by the bar insets instead, so content is never under the bars either way.
- `android/variables.gradle`: `targetSdkVersion = 36` (edge-to-edge is forced on Android 15+).
- No `windowSoftInputMode` on the activity; no Android back-button handling; no `appStateChange`.
- Sheets/dialogs: `Sheet` (30 call sites) and `ConfirmDialog` (20) sit on `ModalOverlay`; 13 more
  files use `ModalOverlay` directly (most workout overlays: numpad, exercise picker, exit confirm,
  summary...). `ModalOverlay` is NOT in my ownership list.


## Unit 1 — Android back button (DONE, unit-tested)
Before: the hardware back button did Capacitor's default — WebView history back, then close the app.
An open sheet stayed open while the page under it changed; on the login screen back walked
through old URLs that all showed the same login screen.
After (order of what one press does):
1. The top-most open sheet / dialog closes (only that one).
2. Otherwise the screen's own back runs (the same thing as the PageHeader back chevron).
3. In an active workout back goes through the workout's existing history guard, which opens its
   exit confirmation. On the live cardio screen the app goes to the background (the run keeps
   recording) instead of leaving the screen without its confirmation.
4. Home minimizes the app. A bottom-nav tab goes home.
5. Anything else goes back in history, or home when there is no history.
Before sign-in (login, onboarding — no app shell mounted) back minimizes, except on the public
pages the login screen links to (terms, privacy, accessibility, /join, reset password), which go
back to it. So the login screen can no longer loop.

How: `src/platform/dismissStack.ts` (pure stack, two layers: overlay / page),
`src/platform/useDismissible.ts` (hooks `useDismissible`, `useBackHandler`),
`src/platform/backButton.ts` (pure `decideBack` + DOM `findTopOverlay` + `installBackButton`),
`src/platform/navigate.ts` (navigate from outside React: pushState in react-router's shape + popstate).
`Sheet`, `ConfirmDialog` register while open (no prop changes; a `data-dismiss-key` marker on
their content div tells the handler which DOM dialog they own). `PageHeader` registers its
`onBack`. Overlays that use `ModalOverlay` directly are not on the stack: when one is on top,
back sends Escape, which every `ModalOverlay` / `useFocusTrap` already handles.
Tests: `src/platform/__tests__/backButton.test.ts` (stack, every routing rule, DOM ordering,
exit-animation skip), `backButton.overlays.test.tsx` (real Sheet/ConfirmDialog/PageHeader:
a confirm on top of a sheet closes alone; a pending confirm is not cancelled).


## Unit 2 — Keyboard (DONE; device behaviour not verifiable here)
Decision: `@capacitor/keyboard` pinned at `8.0.6` (latest stable 8.x; peer `@capacitor/core >=8.0.0`,
matches 8.5.0) with `resize: 'native'` + `autoBackdropColor: 'dom'` in `capacitor.config.ts`.
Why the plugin and not `visualViewport`: iOS WKWebView never resizes for the keyboard, and the
chat composers are `fixed bottom-0` (`MessageThread.tsx:338`, `GroupThread`, `CoachClients.tsx:350`).
'native' shrinks the WebView to the space above the keyboard, so every bottom-pinned field sits on
top of the keyboard with no page edits. A `visualViewport` approach would need a CSS offset in every
composer (page files I do not own) and fights iOS's own scroll-to-field.
Android: nothing extra needed. Capacitor 8 `SystemBars` pads the WebView by the keyboard height on
Android 15+, and the activity is now explicitly `android:windowSoftInputMode="adjustResize"` for
older Android. Web (Chrome on Android): `index.html` viewport now has
`interactive-widget=resizes-content` (Chrome 108+ defaults to not resizing, which hid fixed composers).
Set-logging numpad: custom keypad inside `NumpadOverlay` (a ModalOverlay), the system keyboard is
not involved, so it is unaffected.
`npx cap sync`: OK (7 plugins incl. keyboard, Android + iOS).
Debug build: `assembleDebug --no-daemon` -> `BUILD SUCCESSFUL`, `app-debug.apk` written
2026-10-29 00:30, `gradlew --stop` -> "No Gradle daemons are running", 0 java processes left.
(First build attempt failed on my own mistake: `--` inside an XML comment in colors.xml; fixed.)

## Unit 3 — iOS polish (DONE, partial by design)
- No zoom on input focus: `src/platform/iosViewport.ts` adds `maximum-scale=1` to the viewport on iOS
  only (app and Safari). Many fields are deliberately 14-15px; a global "16px" CSS rule would have
  to use `!important` and would also shrink the large numeric fields, so I did not do that. Safari
  keeps pinch zoom (it ignores the limit for pinching); Android keeps its viewport untouched.
- `src/styles/global.css`: `-webkit-tap-highlight-color: transparent` and `text-size-adjust: 100%`
  on `html`; buttons / `role=button|tab|switch` / `summary` get `user-select: none` and
  `-webkit-touch-callout: none` (text fields are untouched).
- Rubber-band: `html { overscroll-behavior-y: contain }` was already there and `body` already paints
  `var(--fs-bg)` (it propagates to the canvas, which is what WebKit shows when it bounces). I did not
  add a background on `html` on purpose: page themes override `--fs-bg` on `body`, and an `html`
  background would freeze the bounce colour to the root theme.
- `100dvh`: `body` and `.app-shell` already have `100vh` + `100dvh`. `Sheet` keeps `maxHeight: 85vh`:
  the iOS app supports iOS 15.0, and `dvh` needs 15.4; a `min(85vh, 85dvh)` would drop the cap
  entirely on 15.0-15.3. Inside the app there is no browser chrome, so `vh` is correct there.
- Status bar follows theme: verified in code, `src/services/nativeChrome.ts` (MutationObserver on
  `<html class="dark">` -> StatusBar.setStyle). Not changed.
- NOT changed, needs a decision on a real iPhone: `capacitor.config.ts` has `ios.contentInset:
  'always'`. With it iOS insets the whole scroll view by the safe area, so content scrolls under a
  transparent status bar and the strips outside the inset show the native view colour, which follows
  the iPhone's system appearance, not the in-app theme (a dark app on a light-mode phone shows white
  strips). The app's CSS is written for `'never'` (`viewport-fit=cover` + `env(safe-area-inset-*)` in
  PageHeader, BottomNav, sheets, toasts), which is also how Android already runs under Capacitor 8.
  But screens that have no top safe-area padding of their own would then sit under the clock. I
  could not check that without an iPhone, so I left it and list it as follow-up #2.

## Unit 4 — Android polish (DONE)
- Edge-to-edge: `targetSdkVersion = 36`. Capacitor 8 `SystemBars` (default `insetsHandling: css`)
  either passes the insets to `env()` (WebView >= 140 + `viewport-fit=cover`, both true) or pads
  the WebView itself. Content under the bars is therefore only possible on a screen that ignores
  `env(safe-area-inset-top)` (same list as the iOS item above).
- Splash -> first paint: the launch theme drew `drawable/splash.png`, which is the stock Capacitor
  placeholder (a blue X on white), so a dark-mode launch was white and off-brand. Now
  `styles.xml` uses the SplashScreen attributes: app mark (`@mipmap/ic_launcher_foreground` on its
  `#0D1516` tile) on `@color/app_background` (`values/colors.xml` `#EEF3F1`,
  `values-night/colors.xml` `#000000`); the main theme's window background is the same colour, and
  `MainActivity.java` makes the WebView transparent so that colour shows until the first frame
  (a WebView paints white before it). The old `splash.png` files are left in place, unused.
- Resume on the same screen: `src/platform/nativeLifecycle.ts`. On `appStateChange` to background
  the route is saved; returning normally clears it; a cold start within 30 minutes on `/` puts it
  back before the router reads the URL (`restoreLastRoute()` in `main.tsx`). Never restores
  `/join`, `/reset-password`, `/strava/callback`. A launch that already points somewhere wins.
- Back on the login screen does not loop: see Unit 1.

## Unit 5 — Deep links (DONE in code; owner steps listed)
- Android: new `intent-filter android:autoVerify="true"` for `https://fitness-app-amit.netlify.app/join`
  (the host is `PUBLIC_SITE_ORIGIN` from `src/utils/publicSite.ts`, the address the app already uses
  for Strava and password reset). The `com.sparkos.fitness://auth` filter is untouched.
- `public/.well-known/assetlinks.json`: template, fingerprint `REPLACE_WITH_PLAY_APP_SIGNING_KEY_SHA256`.
- iOS: `ios/App/App/App.entitlements` (`applinks:fitness-app-amit.netlify.app`) as a TEMPLATE, not
  wired into the Xcode project: an Associated Domains entitlement the App ID does not have breaks the
  signed Codemagic build. `public/.well-known/apple-app-site-association` with `REPLACE_WITH_TEAM_ID`.
- In the app: `appUrlOpen` + `getLaunchUrl()` -> `openDeepLink()` routes `https://<site>/join?...` to
  `/join?...`. During an active workout / live cardio the invite is parked with the existing
  `rememberInviteContinuation()` instead of leaving the workout; the existing `PostAuthInviteRedirect`
  opens it on the next navigation.

## Files touched
- New: `src/platform/dismissStack.ts`, `src/platform/useDismissible.ts`, `src/platform/backButton.ts`,
  `src/platform/navigate.ts`, `src/platform/nativeLifecycle.ts`, `src/platform/iosViewport.ts`,
  `src/platform/__tests__/backButton.test.ts`, `src/platform/__tests__/backButton.overlays.test.tsx`,
  `src/platform/__tests__/nativeLifecycle.test.ts`, `src/platform/__tests__/iosViewport.test.ts`,
  `android/app/src/main/res/values/colors.xml`, `android/app/src/main/res/values-night/colors.xml`,
  `ios/App/App/App.entitlements` (template), `public/.well-known/assetlinks.json` (template),
  `public/.well-known/apple-app-site-association` (template).
- Edited: `src/main.tsx`, `src/components/ui/Sheet.tsx`, `src/components/ui/ConfirmDialog.tsx`,
  `src/components/ui/PageHeader.tsx`, `src/styles/global.css`, `index.html`, `capacitor.config.ts`,
  `package.json` + `package-lock.json` (only `@capacitor/keyboard` 8.0.6),
  `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/values/styles.xml`,
  `android/app/src/main/java/com/sparkos/fitness/MainActivity.java`.
- Written by `npx cap sync` (keyboard plugin registration): `android/capacitor.settings.gradle`,
  `android/app/capacitor.build.gradle`, `ios/App/CapApp-SPM/Package.swift`.

## Commands and real results
- `npx vitest run src/platform src/components/ui` -> 10 files, 112 tests, all passed.
- `npx vitest run src/test/no-emoji.test.ts src/services/__tests__/nativeOAuth.test.ts
  src/utils/__tests__/platformLoadPlugin.test.ts` (+2 workout UI tests) -> 5 files, 34 tests passed.
- `npx tsc --noEmit` -> 0 errors in my files (0 in total at the time of the last run).
- `npx biome check` on all my src files + `src/styles/global.css` -> clean (formatted with
  `npx biome format --write <my files>` only).
- `npx cap sync` -> OK. `gradlew assembleDebug --no-daemon` -> BUILD SUCCESSFUL; `gradlew --stop`;
  0 java processes left.
- Browser (vite on 3148, session b47-native, 390x844, guest): viewport meta now carries
  `interactive-widget=resizes-content` and is unchanged on a non-iOS browser (no `maximum-scale`);
  computed `-webkit-tap-highlight-color: rgba(0,0,0,0)`, `text-size-adjust: 100%`,
  `overscroll-behavior-y: contain`, `button { user-select: none }`; body background
  `rgb(238,243,241)` light / `rgb(0,0,0)` dark. Screenshots:
  `visual-qa/b47/T-148/home-light-390.png`, `home-dark-390.png` (home with the welcome sheet open).
  Session closed, server stopped.

## Could NOT verify (needs a real phone)
- Anything the hardware back button does on a device (logic is unit-tested end to end against the
  real Sheet / ConfirmDialog / PageHeader, but `App.backButton` / `minimizeApp` only exist in the APK).
- Keyboard: composers above the keyboard on iPhone (`resize: 'native'`) and Android; no zoom on focus
  on iPhone (`maximum-scale=1` only applies on iOS, unit-tested string logic).
- Splash colours and no white flash on a dark-mode Android launch; Android 15 edge-to-edge insets.
- Resume on the same screen after Android kills the process (use "Don't keep activities" in
  developer options to test).
- App Links / Universal Links (need the fingerprint, the Team ID and the deployed `.well-known` files).
- Playwright cannot emulate safe-area insets, so screens without their own top inset were not found.

## Needs from others / follow-ups, ranked
1. `src/components/ui/ModalOverlay.tsx` (not mine): add `useDismissible(isOpen && closeOnEscape, onClose)`
   (from `src/platform/useDismissible`) and render `data-dismiss-key` on the content `m.div`. Then the
   13 overlays that use it directly (numpad, exercise picker, workout exit confirm, summary, reorder,
   superset picker...) join the stack. Today they are closed by an Escape event, which is right when
   one is open but closes ALL open `useFocusTrap` overlays at once when two are stacked.
2. iPhone decision: `ios.contentInset` `'always'` -> `'never'` (see Unit 3). Test on a device; if
   `'never'`, any screen that does not pad `env(safe-area-inset-top)` must get it (same fix also helps
   Android 15).
3. `src/pages/cardio/CardioLivePage.tsx`: `useBackHandler(onClose)` so back opens its own exit
   confirmation instead of minimizing. `src/pages/Login.tsx`: `useBackHandler(handleBack, step !== 'choice')`
   so back on the sign-in / sign-up / forgot-password step returns to the choice step instead of
   minimizing. Same for the onboarding wizard's previous-step action.
4. Owner (Amit), for invite links to open the app: put the Play App Signing SHA-256 (Play Console ->
   App integrity) into `public/.well-known/assetlinks.json`; Apple: enable Associated Domains on the App
   ID, add `ios/App/App/App.entitlements` to the target, put the Team ID into
   `apple-app-site-association`.
5. `netlify.toml` (not mine): serve `/.well-known/apple-app-site-association` with
   `Content-Type: application/json`.
6. `src/services/coach/inviteService.ts:137` (T-146 found it): `inviteLink()` uses
   `window.location.origin`, which is `https://localhost` inside the app. It must use
   `PUBLIC_SITE_ORIGIN`, or links shared from the app never reach anyone, App Links or not.
7. Optional: delete the unused `android/app/src/main/res/drawable*/splash.png` placeholders.
