# T-154 report — Apple Health / Health Connect import

Status: DONE (03:10 → 03:47). Every item in the brief's Build list is in the tree and verified as far as possible without a phone.

## 1. What changed, before → after

- **Before:** the only way to get watch workouts into the app was Garmin → Strava → app, and it needed a signed-in account.
- **After:** in the Android and iPhone apps, Settings has a new card under Notifications/Strava: **Health Connect** (Android) or **Apple Health** (iPhone). It has one switch, a one-line summary of what is imported ("אירובי עם דופק, מרחק וקלוריות, וגם משקל"), the last import time and a "ייבוא עכשיו" button. Turning the switch on opens the phone's own permission sheet and then imports the last 30 days right away. On the web the card does not exist at all.
- What comes in: cardio workouts become ordinary cardio sessions (built by `buildCardioSession`), with duration, distance where the sport has one, average/max heart rate and the watch's calories. Strength workouts, the generic "other" workout, meditation/breathing/cooldown and sports with no match (golf, fishing, sailing…) are skipped, as with Strava. The newest body weight from a scale becomes a weigh-in through `saveBodyWeight`.
- No duplicates: a workout whose start is within 2 minutes and whose duration is within 10% of one already in the app counts as the same workout. The richer record wins: a Strava run with a route and splits stays as it is, and a gym session always wins. When the watch knows more (a run logged by hand with only a duration), the existing session keeps its id, notes, effort and activity and gets the watch's distance, heart rate and calories filled in. Two copies of one workout inside the store (Apple Watch plus the Strava app writing to Health) keep the richer copy.
- Re-importing changes nothing. Each workout gets a fixed session id derived from the store's own id, and every workout already looked at is remembered, so a run deleted in the app stays deleted. Each import reads from the last import minus 7 days, because watch apps sync into the stores late.
- Read only, no Firebase, no third party. Android declares exactly 5 Health Connect permissions. The plugin's manifest declared about 46 (READ and WRITE for about 23 types), and the rest are removed so Play's declaration has less to justify.
- Owner paperwork in Hebrew: `plans/briefs/batch-48/T-154-OWNER.md` covers the Play Health apps declaration (an answer and justification per data type, plus Data safety), the App Store HealthKit setup and privacy labels, a draft privacy-policy paragraph, and a phone test checklist.

**Found on the way (fixed in my files):** Health Connect's "Privacy policy" link opens the URL in a WebView with **JavaScript off** (`PermissionsRationaleActivity.kt`: `javaScriptEnabled = false`). Our `/legal/privacy` page is a React route, so a Google reviewer would have seen a blank page. The link now points at a static Hebrew page packaged in the APK (`android/app/src/main/assets/health-privacy.html`, outside `assets/public` because `cap sync` replaces that folder).

## 2. Files touched

New:
- `src/services/health/healthMapping.ts`: pure code. The type table (every plugin `WorkoutType`, compiler-checked), the session builder, the stable UUID, heart-rate summary, same-workout rule, richness and the import plan.
- `src/services/health/healthImport.ts`: plugin calls (connect / status / disconnect / import) and device-local state.
- `src/pages/settings/sections/HealthSection.tsx`: the Settings card.
- `src/services/health/__tests__/healthMapping.test.ts` (51 tests), `src/services/health/__tests__/healthImport.test.ts` (20), `src/pages/settings/sections/__tests__/HealthSection.test.tsx` (10).
- `android/app/src/main/assets/health-privacy.html`: the no-JS privacy page.
- `plans/briefs/batch-48/T-154-OWNER.md`.

Edited:
- `package.json` (+1: `"@capgo/capacitor-health": "8.11.13"`) and `package-lock.json` (+10, only this package).
- `src/pages/Settings.tsx` (+2: the import and the `<HealthSection />` line after Strava).
- `android/variables.gradle`: minSdk 24 → 26, required by Health Connect and the plugin.
- `android/app/src/main/AndroidManifest.xml`: comment plus `tools:node="remove"` for 41 unused health permissions.
- `android/app/src/main/res/values/strings.xml`: `health_connect_privacy_policy_url` = `file:///android_asset/health-privacy.html`.
- `ios/App/App/Info.plist`: `NSHealthShareUsageDescription` (Hebrew) and `NSHealthUpdateUsageDescription`.
- `ios/App/App/App.entitlements`: HealthKit keys in the existing, still unwired template.
- Written by `npx cap sync`: `android/app/capacitor.build.gradle`, `android/capacitor.settings.gradle`, `ios/App/CapApp-SPM/Package.swift`.

## 3. Commands run and real results

- `npm install --save-exact @capgo/capacitor-health@8.11.13`: exit 0. The lockfile diff contains only this package.
- `npx cap sync`: exit 0. "Found 8 Capacitor plugins for android: … @capgo/capacitor-health@8.11.13", the same for iOS, "Writing Package.swift", "Sync finished in 0.791s".
- `npx vitest run src/services/health src/pages/settings/sections/__tests__/HealthSection.test.tsx src/pages/__tests__/Settings.layout.test.tsx src/test/no-bare-origin-links.test.ts src/test/no-emoji.test.ts`: **Test Files 6 passed (6), Tests 96 passed (96)**.
- `npx tsc --noEmit`: **0 errors in my files**. The repo had errors only in other workers' files at the time: `src/contexts/CoachContext.tsx` (2 unused names) on the first run, then `src/pages/login/steps/{ForgotPassword,SignIn,SignUp}Step.tsx` (`PrimaryActionRow` not found) on the later `npm run verify`.
- `npm run verify`: exit 2, stopped at typecheck on those login-step errors (not mine). I then ran `npm run lint:check` (exit 0, "Checked 984 files … No fixes applied") and `npm run format:check` (exit 0, 984 files).
- `npx biome check --write` on my 7 TS/TSX files only: clean.
- Android debug build, Start-Job pattern from the brief, run twice (the second after the privacy-page change): **BUILD SUCCESSFUL in 1m 10s**, then **BUILD SUCCESSFUL in 19s**. **JAVA_LEFT=0** after each. The first attempt was deferred at 03:27 while host memory was at 1.7 GB.
- Merged manifest (`android/app/build/intermediates/merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml`): `minSdkVersion="26"`. The only health permissions are READ_DISTANCE, READ_ACTIVE_CALORIES_BURNED, READ_HEART_RATE, READ_WEIGHT and READ_EXERCISE. It contains `app.capgo.plugin.health.PermissionsRationaleActivity` for `ACTION_SHOW_PERMISSIONS_RATIONALE` and the `ViewPermissionUsageActivity` alias (VIEW_PERMISSION_USAGE / HEALTH_PERMISSIONS). The APK contains `assets/health-privacy.html` (3130 bytes).
- Screenshots in `visual-qa/b48/T-154/`, 390x844, opened one by one. The Settings shots used a fake native shell and a fake Health plugin, injected before load. `settings-health-on-light/dark` shows the switch on, the summary line, "ייבוא אחרון: 29.10, 03:39", the button and "נכנסו 2 אימונים." `settings-health-missing-light` shows the install button and no switch. `health-privacy-light/dark` was rendered with JavaScript off. The switch is 52x44 px and the "ייבוא עכשיו" button is 316x48 px.

## 4. What I could NOT verify, and why

- **No real phone.** The actual Health Connect permission sheet, the HealthKit sheet and real plugin answers (workout shapes, heart-rate buckets, Android's empty page token) were never seen. Tests mock the plugin to the shapes in its own `definitions.d.ts` and native source, which I read.
- **iOS build:** no Mac. The HealthKit entitlement sits in the template, which is not wired into Xcode (same as T-148's Associated Domains). Until the owner enables HealthKit on the App ID and wires it, connecting on an iPhone fails with "החיבור נכשל. נסו שוב."
- **The new card is not in this APK's web bundle.** `cap sync` copied the existing `dist`, built before my change. The lead's `npm run build:release` + `npx cap sync` brings the card in.
- **Play / App Store forms:** the exact button wording was not re-checked live (the developer.android.com fetch returned only navigation). OWNER.md gives what to answer and says the wording may differ.

## 5. Needs from others / follow-ups, ranked

1. **Automatic import on app open** (outside my ownership). Today the import runs when the switch is turned on and on "ייבוא עכשיו". For coaches it should run by itself. Add `src/hooks/useHealthAutoImport.ts` (on start and on resume: if `isHealthConnectedHere()`, call `importHealth()`, throttled to about once per 30 minutes) and one line next to `useStravaAutoSync()` in `src/AppRouter.tsx:855`.
2. **Privacy policy page:** add the health paragraph (draft in OWNER.md §3) to `src/pages/legal/PrivacyPage.tsx`. Play and Apple both expect it in the public policy.
3. **Owner (Amit):** Play Health apps declaration and Data safety (required even for closed testing), HealthKit on the App ID plus wiring `App.entitlements`, App Privacy labels. All are in OWNER.md.
4. **Source marker:** `ExternalActivityRef.provider` in `src/types/index.ts` is `'strava'` only, so imported sessions carry no "from Apple Health / Health Connect" mark. Nothing in the UI can label them, and Strava's own de-dup treats them as recorded in the app (the result is still one copy). Adding a `'health'` provider would let `healthSessionFrom` stamp it.
5. **minSdk 26** removes Android 7.x (API 24–25) phones from Play. The plugin requires it, so this cannot be avoided if Health Connect stays. Amit should know.

## Risks tests do not cover

- On Android the plugin sums distance and calories over the workout window from every app. If the phone and the watch both write distance for the same run, the distance can come in doubled. That is plugin behavior, and only a real phone will show it.
- Android reports wall-clock duration and iOS reports moving time. A workout paused for a long time can fall outside the 10% rule and arrive twice, once from Strava and once from the watch.
- A weigh-in typed by hand on the same day as a scale weigh-in gives two entries that day. I only call `saveBodyWeight`, and T-150 owns the readers.
- `NSHealthUpdateUsageDescription` goes beyond the brief. I added it because App Store processing rejects a binary that references HealthKit's save API without a purpose string (ITMS-90683). The text says the app does not write.
- The privacy page and the OWNER.md paragraph are my drafts. Amit should approve them before the closed-testing upload.
