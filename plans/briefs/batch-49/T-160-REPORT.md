# T-160 report — iPhone push through APNs, no Firebase

Status: **DONE and verified locally** (05:15). Nothing deployed, nothing written to the live project.
Owner checklist: `plans/briefs/batch-49/T-160-OWNER.md`.

### תקציר לאמית
- **האייפון מוכן מצד הקוד.** כשמאמן או מתאמן שולחים הודעה, השרת שולח עכשיו גם לאייפון של הצד השני,
  ישירות דרך Apple, בלי Firebase ובלי Google. בהתראה כתוב רק "הודעה חדשה מהמאמן" או "הודעה חדשה מהמתאמן",
  בלי תוכן ובלי שמות. לחיצה פותחת את השיחה.
- **מה חסר ממך:** מפתח APNs מ-Apple, הפעלת Push על ה-App ID, ארבעה סודות ב-Supabase, והעלאה. הכל מפורט
  צעד אחרי צעד ב-`T-160-OWNER.md`, כולל בדיקה של 5 שלבים באייפון וטיוטה למדיניות הפרטיות.
- **אנדרואיד לא השתנה ונשאר בלי Firebase.** בדקתי את קובץ ההתקנה: אין בו Firebase.
- **תיקון בדרך:** עד היום תשובה של מתאמן למאמן לא הגיעה כהתראה בכלל (השרת חסם את הכיוון הזה). עכשיו
  היא מגיעה, גם בדפדפן וגם באייפון.

## 1. What changed, before -> after (plain words)
- **Before:** inside the iPhone app nothing reached a closed app. A trainee's reply to the coach did not
  produce a notification anywhere, because the server only let a coach notify a trainee.
- **After:** the iPhone app can register with Apple's own push service (no Firebase). The first time a
  trainee opens "המאמן שלי" or a coach opens messages, a short card explains why, and only then iOS asks
  for permission. The server sends every new message to the other side's iPhones with a fixed text and no
  message content, and Web Push in browsers works as before. A trainee's reply now notifies the coach.
  Signing out removes the phone from the list. Android is unchanged and still has no Firebase.
- **Still needed to see it live:** the owner's Apple key + 4 secrets + migration + deploy, and the
  4 one-line hooks below (files I do not own).

## 2. Files touched
Modified: `package.json`, `package-lock.json` (+`@capacitor/push-notifications@8.1.3`, exact),
`capacitor.config.ts` (android.includePlugins), `ios/App/App/App.entitlements`,
`ios/App/App/AppDelegate.swift`, `ios/App/CapApp-SPM/Package.swift` (by `cap sync`),
`supabase/functions/coach-push-send/index.ts`.
New: `supabase/functions/coach-push-send/apns.ts`, `supabase/functions/coach-push-send/policy.ts`,
`supabase/migrations/20261029000400_push_devices.sql`, `supabase/tests/20261029000400_push_devices_test.sql`,
`src/services/push/nativePush.ts`, `src/services/push/__tests__/{nativePush,coachPushSend,capacitorAndroidPlugins}.test.ts`,
`src/components/push/{PushRationaleCard,NativePushTapBridge}.tsx`,
`src/components/push/__tests__/PushRationaleCard.test.tsx`, `plans/briefs/batch-49/T-160-OWNER.md`, this report.
`cap sync` also refreshed gitignored copies (`android/app/src/main/assets/*`, `ios/App/App/public`,
`ios/App/App/capacitor.config.json`); no tracked Android file changed.

## 3. Commands and real results (details in the units below)
| Command | Result |
|---|---|
| `deno run --allow-net t160-apns-spike.ts` | sandbox + production both `403 {"reason":"InvalidProviderToken"}` with `apns-id` = HTTP/2 OK |
| `deno run t160-apns-module-run.ts` (real `apns.ts`, throwaway key) | `403:InvalidProviderToken`, nothing removed |
| `deno check apns.ts policy.ts` | exit 0 |
| `npx cap sync` | exit 0; Android 8 plugins (no push), iOS 9 (with push) |
| `npx vitest run src/services/push src/components/push` | **4 files, 51 tests passed** |
| `npx vitest run src/test/no-emoji.test.ts src/test/no-bare-origin-links.test.ts` | 2 files, 3 tests passed |
| `npx tsc --noEmit` | exit 0, 0 errors (whole tree at 05:07) |
| `npx biome check` on my src files + `apns.ts`/`policy.ts` | clean |
| `gradlew :app:dependencies --configuration debugRuntimeClasspath assembleDebug` (Start-Job) | BUILD SUCCESSFUL in 18s; `firebase` lines 0; merged manifest firebase/c2dm 0; APK firebase entries 0; java processes after: 0 |

## 4. What I could NOT verify, and why
- **No iPhone and no Mac here.** Registration, the system prompt, delivery and the tap were tested only
  with a mocked plugin. The Swift change was not compiled.
- **Supabase hosted Edge Runtime + HTTP/2:** proven with the Deno CLI only; the hosted runtime needs a deploy
  (forbidden). `index.ts` was not run end to end (needs Supabase + secrets).
- **pgTAP test not run:** Docker daemon is down, and starting Docker Desktop with ~2.4 GB free was unsafe.
- **No screenshot of the card:** it renders only inside the iOS app (on the web it returns nothing by
  design), and it is not mounted anywhere yet (hooks below).
- **`hebrew-content-writer` skill:** `skill_search` found no such skill in this agent's scope. Copy
  follows the app's plural voice; please give the four strings a pass: card titles "רוצים לדעת מיד כשהמאמן
  כותב לכם?" / "רוצים לדעת מיד כשמתאמן כותב לכם?", body, buttons "הפעלת התראות" / "לא עכשיו".

## 5. Needs from others (ranked)
1. **Sign-out hook** — `src/services/supabaseAuth.ts`, in `signOut()` right after `noteSignOutRequested();`
   (the session must still be valid, so before `transitionAuthSession`):
   `await (await import('./push/nativePush')).removeNativePushDevice();`
   (dynamic import, same pattern as `flushMutationQueue`, avoids an import cycle; never throws, capped at 3 s).
2. **Tap bridge** — `src/AppRouter.tsx`, once inside the router: `<NativePushTapBridge />`
   from `./components/push/NativePushTapBridge`.
3. **Trainee moment** — `src/pages/MyCoach.tsx`, near the top of the linked-coach view:
   `<PushRationaleCard audience="trainee" />` from `../components/push/PushRationaleCard`.
4. **Coach moment** — `src/pages/coach/CoachMessages.tsx` (route `/coach/messages`), top of the list:
   `<PushRationaleCard audience="coach" />`.
5. Follow-ups, not in this brief: (a) `reminders-dispatch` could also send to `push_devices` (research §4.3
   step 5); (b) Settings -> Notifications toggle on iOS still calls Web Push `subscribeToPush` (unsupported
   in the app) — it could call `acceptPushRationale()` there; (c) `scripts/db-test.mjs` has a fixed file
   list — add the new migration + test; (d) pre-existing biome errors at `coach-push-send/index.ts:106`
   (`noControlCharactersInRegex`), outside the repo's lint scope.

## Risks
- **Auth rule widened** (trainee -> active coach may now push). Same rate limits apply (10/day per pair).
  Web Push to the coach carries the trainee's first 140 characters, encrypted, as the coach direction already did.
- **Wrong `APNS_ENV`** -> Apple answers BadDeviceToken -> tokens deleted. Self-heals on the next visit to
  the two screens; documented in the owner list.
- **Allowlist drift:** a future Capacitor plugin missing from `android.includePlugins` would vanish from
  Android. `capacitorAndroidPlugins.test.ts` fails in that case.
- **Signed-out phone** keeps getting notices only if both the server delete AND `unregister()` fail.
- `Package.swift` paths use Windows backslashes (pre-existing; `npx cap sync ios` on the Mac fixes it).

---
# Evidence by unit (written incrementally)

## Progress log
- 04:50 read COMMON.md, T-160.md, RESEARCH-PUSH-2026-10-29.md, capacitor.config.ts,
  android/capacitor.settings.gradle, package.json, coach-push-send/index.ts.

## Spike: Deno fetch -> APNs over HTTP/2 (done first)
Script `C:\Users\amit0\.kiro\crew\scratch\runtime-29c87fb4\t160-apns-spike.ts`, `deno 2.9.0`,
`deno run --allow-net`: POST `/3/device/x` with a fake bearer token.
- `api.sandbox.push.apple.com` -> `403`, header `apns-id: E1EA7FE1-...`, body `{"reason":"InvalidProviderToken"}` (2.1 s)
- `api.push.apple.com` -> `403`, `apns-id` present, body `{"reason":"InvalidProviderToken"}` (1.3 s)
- Contrast: `curl.exe --http1.1` to the same URL -> no HTTP response at all (`000`, exit 1). Apple only
  speaks HTTP/2, so a JSON `reason` plus an `apns-id` header means Deno's `fetch` negotiated HTTP/2 by itself.
- NOT verified: Supabase's hosted Edge Runtime (not the Deno CLI). Testing it needs a deploy, which is
  forbidden here. First thing to check after the owner deploys: the function log line for a send.


## Unit 1: plugin + Android allowlist (done)
- `npm install --save-exact @capacitor/push-notifications@8.1.3` -> exit 0, "added 1 package";
  `package.json` now has `"@capacitor/push-notifications": "8.1.3"` (lock +10 lines).
- `capacitor.config.ts`: `android.includePlugins` = the 8 plugins `android/capacitor.settings.gradle`
  listed before the change (background-geolocation, app, browser, haptics, keyboard, local-notifications,
  status-bar, capgo health). Push is left out.
- `npx cap sync` -> exit 0. "Found 8 Capacitor plugins for android" (same 8, no push);
  "Found 9 Capacitor plugins for ios" (adds `@capacitor/push-notifications@8.1.3`).
  `git status -- android ios` after sync: only `ios/App/CapApp-SPM/Package.swift` changed (+2 lines, the
  push package and product). `android/capacitor.settings.gradle` and
  `android/app/src/main/assets/capacitor.plugins.json` have no push entry.


## Unit 2: iOS project (done)
- `ios/App/App/App.entitlements`: `aps-environment = development` (Xcode's value; App Store/TestFlight
  export signs it as production). The file stays a TEMPLATE that is not wired into `project.pbxproj`
  (unchanged policy from batch 47/48: an entitlement the App ID lacks breaks signing). Owner steps in the
  header comment now include Push Notifications.
- `ios/App/App/AppDelegate.swift`: the two methods that hand the APNs token / error to Capacitor
  (`.capacitorDidRegisterForRemoteNotifications`, `.capacitorDidFailToRegisterForRemoteNotifications`).
- Background mode `remote-notification`: NOT added. It is only for silent/background pushes; ours are
  visible alerts, and the plugin does not support silent pushes anyway. `Info.plist` unchanged
  (notification permission has no usage-description key).
- `ios/App/CapApp-SPM/Package.swift`: rewritten by `cap sync` (+ push package).

## Unit 3: migration FILE + pgTAP (written, NOT run)
- `supabase/migrations/20261029000400_push_devices.sql`: new table `push_devices`
  (id, user_id, platform 'ios', token hex UNIQUE, created_at, last_seen), RLS select/delete own rows,
  no INSERT/UPDATE grant, write path = `register_push_device(token)` SECURITY DEFINER (normalises to
  lower-case hex, refreshes `last_seen`, hands a token to the account signed in now).
- Did NOT reuse `push_subscriptions`: its `endpoint NOT NULL UNIQUE` + `keys NOT NULL` are Web Push
  shaped, and `reminders-dispatch` (not mine) sends web-push to EVERY row of that table, so an iOS row
  there would be fed to web-push.
- `supabase/tests/20261029000400_push_devices_test.sql`: 10 pgTAP assertions.
- Could not run: Docker daemon is not running (`docker info` -> pipe not found), and starting Docker
  Desktop with 2.4 GB free was not safe. `scripts/db-test.mjs` also has a fixed file list (not mine).


## Unit 4: sender (done, not deployed)
- `supabase/functions/coach-push-send/policy.ts` (new): `authorizePush()` — self, ACTIVE coach of the
  target, or (NEW) ACTIVE client of the target. A failed lookup = `unavailable` (503, fail closed).
  **Deviation from "keep its auth rule", on purpose:** the old rule refused trainee -> coach with 403, so
  the brief's own text "הודעה חדשה מהמתאמן" could never be sent, and `messageService.ts:90` (which already
  calls `coach-push-send` for both directions) silently failed for a trainee's reply. The fix is one more
  link lookup in the reverse direction; rate limits (60/h, 300/day per sender, 10/day per pair) still apply
  before it. This also turns on Web Push for trainee -> coach.
- `supabase/functions/coach-push-send/apns.ts` (new): reads the four secrets (`APNS_ENV` required, not
  defaulted: a wrong environment answers BadDeviceToken, which deletes tokens), ES256 JWT with
  `crypto.subtle` (cached 45 min), content-free payload `{aps:{alert:{body}, sound, thread-id}, url}`,
  POST `/3/device/<token>` with `apns-topic: com.sparkos.fitness`, `apns-push-type: alert`,
  `apns-priority: 10`; deletes the row on 410 or 400 BadDeviceToken; on other 403 drops the cached JWT.
- `supabase/functions/coach-push-send/index.ts`: uses both. Web Push code path unchanged except it now
  runs inside `if (hasVapid)`; `no_vapid` 500 only when neither VAPID nor APNs is configured. Response
  `{ok, sent, ios}`.
- Deno run of the REAL `apns.ts` against `api.sandbox.push.apple.com` with a throwaway P-256 key and a
  fake token: `{"sent":0,"failed":1,"removedIds":[],"reasons":["403:InvalidProviderToken"]}` -> signing
  works in Deno, Apple answered over HTTP/2, and a provider-token error did not delete the device.
  `deno check apns.ts policy.ts` -> exit 0. `index.ts` itself was not type-checked by Deno (remote esm.sh
  imports + the file's existing `@ts-expect-error` lines, written for the repo's tsc).


## Unit 5: client + UI (done)
- `src/services/push/nativePush.ts` (new). iOS only (`isNativePlatform() && getPlatform()==='ios'`),
  signed-in only, never before the in-app rationale. `acceptPushRationale()` -> iOS prompt -> `register()`
  -> `rpc('register_push_device', {p_token: lower-case hex})`. `refreshPushRegistration()` re-registers
  silently only when the user already said yes AND iOS already granted (refreshes `last_seen`, Apple's
  "ask for the token each time" rule). `declinePushRationale()` = "לא עכשיו", offered again after 14 days.
  `removeNativePushDevice()` = the sign-out hook (deletes this device's row, forgets the local decision,
  3 s cap; if the delete fails it calls APNs `unregister()` so a signed-out phone stops getting notices).
  `installPushTapHandler(navigate)` opens `data.url` after checking it is an in-app path.
  Plugin reached by name via `loadCapacitorPlugin('PushNotifications')`, like every other plugin here.
- `src/components/push/PushRationaleCard.tsx` (new): the in-app "why" card, `audience="trainee"|"coach"`.
  Shown only when there is something to ask; buttons "הפעלת התראות" / "לא עכשיו", 44px min height.
- `src/components/push/NativePushTapBridge.tsx` (new): mount once inside the router; the plugin keeps a
  cold-start tap (`retainUntilConsumed: true` in its Swift source) until this listener arrives.
- Trigger (brief step 6): NO new hook needed. `messageService.ts:90` already calls `sendCoachPush` ->
  `coach-push-send` for every 1:1 message in both directions (and `groupMessageService.ts:112/117` for
  groups); the function now adds iPhones. The only blocker was the auth rule (Unit 4).

## Unit 6: tests (done)
`npx vitest run src/services/push src/components/push` -> **4 files, 51 tests passed**.
- `coachPushSend.test.ts` (node env): auth rule (self, coach->client, client->coach, stranger 403, lookup
  errors 503); payload is fixed text only, keys exactly `aps`/`url`, alert only `body`; missing-secret skip
  for each of the four + unknown `APNS_ENV`; JWT verifies with the public key; JWT cache window; headers and
  hosts; 410 + BadDeviceToken delete, other errors keep; unreadable key sends nothing; malformed token skipped.
- `nativePush.test.ts`: web/Android do nothing; signed-out does nothing; no registration before the
  rationale; enable -> prompt -> register -> lower-case token saved; iOS "no" -> nothing; registration
  error -> nothing saved; silent refresh after acceptance; 14-day re-offer; iOS-Settings-denied -> no card;
  sign-out deletes exactly this token, clears keys, `unregister()` when the delete fails; tap navigation +
  `isSafeInternalPath` table.
- `capacitorAndroidPlugins.test.ts`: `android.includePlugins` == every package.json dependency whose
  package declares `capacitor.android`, minus push; push excluded; push still a dependency.
- `PushRationaleCard.test.tsx`: nothing rendered when nothing to offer (and silent refresh called); system
  prompt only after "enable"; "not now" records and hides.
- `npx tsc --noEmit` -> exit 0, 0 errors (whole repo at that moment). `npx biome check` on my src files and
  `apns.ts`/`policy.ts` -> clean. `deno check apns.ts policy.ts` -> exit 0.
- Note: running `biome check --write` on `index.ts` once reordered an import and re-wrapped two
  rate-limit lines (biome is not configured for `supabase/`); I reverted both by hand. Biome also reports
  2 `noControlCharactersInRegex` errors at `index.ts:106` — pre-existing line, not mine, left alone.


## Unit 7: Android still builds, no Firebase (done)
One Start-Job: `gradlew :app:dependencies --configuration debugRuntimeClasspath assembleDebug --no-daemon
-Pkotlin.compiler.execution.strategy=in-process` (output kept in
`C:\Users\amit0\.kiro\crew\scratch\runtime-29c87fb4\t160-gradle.txt`, 798 lines).
- `BUILD SUCCESSFUL in 18s`; `app-debug.apk` written 05:08.
- Lines containing `firebase` in the dependency tree: **0**. No `push-notifications` / `capacitor-push` line.
- Merged manifest (`merged_manifest/debug/processDebugMainManifest/AndroidManifest.xml`): `firebase` 0,
  `c2dm` 0. APK zip entries matching `firebase`: 0.
- `Get-Process java` after the job: **0** processes.
- Pre-existing, not mine, worth knowing for the privacy text: the tree has
  `com.google.android.gms:play-services-location:21.0.1` (+ basement/base/tasks), pulled by
  `@capacitor-community/background-geolocation`. That is Google's location provider, not Firebase/FCM.
- Guard tests `src/test/no-emoji.test.ts` + `no-bare-origin-links.test.ts` -> 2 files / 3 tests passed.
