# Research: closed-app notifications without Firebase, and Apple's sign-in rule (T-156, batch 48)

Researched 2026-10-29 by fitness-dev (T-156). Research only: no file under `src/`, `android/`, `ios/` or
`supabase/` was changed. Every external claim carries a link and the date it was read (all links read
2026-10-29 unless stated). Claims that could not be confirmed from a primary source are marked
**UNCONFIRMED**.

The owner's objection to Firebase is **privacy** (user data flowing to Google), not complexity. Every
option below is judged against that reason first.

### תקציר (לאמית)

- **אייפון: אפשר, בלי גוגל בכלל.** האפליקציה נרשמת ישירות לשירות ההתראות של אפל, והשרת שלנו שולח
  לאפל. נדרש: מפתח APNs מחשבון המפתחים של אפל, ושינוי קטן ב-Xcode. אפל רואה רק "יש הודעה חדשה"
  אם לא נשים את תוכן ההודעה בהתראה.
- **דפדפן: כבר בנוי.** ההתראה עוברת מוצפנת דרך שירות היצרן (גוגל בכרום, אפל בספארי), והוא לא יכול
  לקרוא אותה.
- **אנדרואיד: אין דרך מיידית בלי גוגל למשתמש רגיל.** צריך החלטה שלך: (א) בלי גוגל בכלל, וההודעות
  מגיעות באיחור של דקות עד שעות; או (ב) גוגל מעיר את האפליקציה ב"צלצול" ריק, בלי תוכן ובלי שמות,
  והאפליקציה מושכת את ההודעה מהשרת שלנו. גוגל רואה מכשיר ושעה, לא תוכן.
- **OneSignal / Pusher / Expo:** כולם עוברים דרך גוגל באנדרואיד, ולכן לא פותרים את בעיית הפרטיות.
- **כניסה עם אפל:** אין כלל של אפל שאוסר כניסה דרך דפדפן בתוך האפליקציה. מה שנדחה הוא יציאה
  לדפדפן חיצוני, ואנחנו לא יוצאים. כניסה נייטיב היא שיפור נוחות, לא חובה.

Section order in this file: 0 (repo today), 1 (iPhone), 2 (Android), 3 (Web), 5 (Apple sign-in rule),
4 (recommendation, last because it depends on all the others).

---

## 0. What exists in the repo today (read 2026-10-29, HEAD `b81e381`)

- **Web Push, VAPID, our own server.** `src/services/coach/pushService.ts` subscribes the browser with
  `pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: VITE_VAPID_PUBLIC_KEY })` and
  upserts `{ user_id, endpoint, keys }` into `public.push_subscriptions`
  (`supabase/migrations/20260529000000_coach_platform.sql:394`, RLS: own rows only).
- **Senders.** Two Edge Functions use `web-push@3.6.7` from esm.sh with `VAPID_PUBLIC_KEY` /
  `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` secrets:
  - `supabase/functions/coach-push-send/index.ts`: user-JWT call, authorises self or an ACTIVE coach link,
    rate-limited (60/h and 300/day per sender, 10/day per coach->trainee pair), internal-path URLs only,
    deletes subscriptions on 404/410.
  - `supabase/functions/reminders-dispatch/index.ts`: pg_cron + shared secret, dedup via
    `reminder_deliveries`.
- **Who triggers a push.** `messageService.ts:90` (1:1 coach message, title `הודעה חדשה`, body = first
  140 chars of the message), `groupMessageService.ts:112/117` (group chat), `assignmentService.ts:52/181`
  (program assigned). Settings -> Notifications toggle calls `subscribeToPush`
  (`useSettingsState.ts:167`).
- **Display.** `public/push-sw.js` is imported into the Workbox service worker; it shows
  `{ title, body, url, tag }` with `dir: 'rtl'`, `lang: 'he'`.
- **The gap.** `src/main.tsx:181-187` mounts the service worker only when `!isNativePlatform()`. So inside
  the Android and iOS apps there is no service worker, `isPushSupported()` is false, and **nothing reaches
  a closed native app today.** (Even with a service worker, Android System WebView and iOS WKWebView do not
  expose the Push API to an embedded app; see §3.) Native push needs a native channel: APNs on iOS and
  something on Android.
- **Privacy note on the current payload.** The message text itself (up to 140 chars) is placed in the push
  payload. Web Push encrypts it end to end (RFC 8291), so the browser's push service cannot read it; a
  native APNs/FCM payload is NOT end-to-end encrypted by default (see §1 and §2). This matters for the
  design.
- **Native plugins installed** (`package.json`): `@capacitor/*` 8.5.0 core/android/ios,
  `@capacitor/local-notifications` 8.3.1, `@capacitor/browser` 8.0.5, `@capacitor/app` 8.1.2,
  `@capacitor-community/background-geolocation` 1.2.26. **No** `@capacitor/push-notifications`, no Firebase.


---

## 1. iPhone: APNs directly, no Firebase, no Google account

**Verdict: yes.** On iOS, `@capacitor/push-notifications` talks to APNs directly and hands the app the raw
APNs device token. No Firebase SDK, no `GoogleService-Info.plist`, no Google account is involved. Our
Edge Function then POSTs to Apple itself.

### 1.1 What the plugin does on iOS (verified in source, 2026-10-29)

- Latest version: `@capacitor/push-notifications` **8.1.3**, peer `@capacitor/core >=8.0.0`
  (`npm view`, registry modified 2026-10-28).
- iOS `Package.swift` depends only on `capacitor-swift-pm` (Capacitor + Cordova). No Firebase package.
  ([Package.swift](https://raw.githubusercontent.com/ionic-team/capacitor-plugins/main/push-notifications/Package.swift))
- `PushNotificationsPlugin.swift` imports `Foundation`, `Capacitor`, `UserNotifications`; `register()`
  calls `UIApplication.shared.registerForRemoteNotifications()`; the token from the AppDelegate is
  hex-encoded and emitted as the `registration` event.
  ([source](https://raw.githubusercontent.com/ionic-team/capacitor-plugins/main/push-notifications/ios/Sources/PushNotificationsPlugin/PushNotificationsPlugin.swift))
- The docs say the same: `Token.value` "On iOS it contains the APNS token. On Android it contains the FCM
  token." ([Capacitor v8 docs](https://capacitorjs.com/docs/apis/push-notifications))
- Limitation: "This plugin does not support iOS Silent Push (Remote Notifications)." Visible alerts only.
  That is all we need. (same page)

### 1.2 Android side effect of installing this plugin (important for the privacy promise)

The plugin's Android module declares `implementation "com.google.firebase:firebase-messaging:25.0.1"`
unconditionally ([android/build.gradle](https://raw.githubusercontent.com/ionic-team/capacitor-plugins/main/push-notifications/android/build.gradle)).
Installing it puts the Firebase Messaging SDK into the Android APK even if we never call it on Android.

Fix that keeps Android Firebase-free: Capacitor's config has a per-platform plugin **allowlist**,
`android.includePlugins` ("Allowlist of plugins to include during `npx cap sync` for Android. Overrides
global `includePlugins` option", since 3.0.0; [Capacitor config docs](https://capacitorjs.com/docs/config)).
List every Android plugin we use there and leave `@capacitor/push-notifications` out. It is an allowlist,
so a plugin forgotten from the list silently disappears from Android: a test should pin the list against
`package.json`. After `npx cap sync android`, verify with
`android/capacitor.settings.gradle` (must not mention `capacitor-push-notifications`) and
`./gradlew :app:dependencies | findstr firebase` (must be empty).

### 1.3 iOS project changes

| Change | Where | Source |
|---|---|---|
| Enable **Push Notifications** on the App ID `com.sparkos.fitness` | developer.apple.com -> Identifiers | [Apple: Registering your app with APNs](https://developer.apple.com/documentation/usernotifications/registering-your-app-with-apns.md) ("enable the push notification service for the App ID") |
| Add capability Push Notifications in Xcode. This writes `aps-environment` into the entitlements file | `ios/App/App/App.entitlements`; the file is **not wired** today (`CODE_SIGN_ENTITLEMENTS` absent from `project.pbxproj`, see the comment at the top of the file). Wiring it also activates the Associated Domains entry, so the App ID needs both capabilities at once | same Apple page; [Capacitor: Setting Capabilities](https://capacitorjs.com/docs/ios/configuration#setting-capabilities) |
| Add the two AppDelegate methods that post `.capacitorDidRegisterForRemoteNotifications` / `.capacitorDidFailToRegisterForRemoteNotifications` | `ios/App/App/AppDelegate.swift` (has neither today) | [Capacitor v8 docs, iOS section](https://capacitorjs.com/docs/apis/push-notifications) |
| `UIBackgroundModes` -> `remote-notification` | **Not needed** for visible alerts. Only for silent/background pushes, which the plugin does not support anyway | Capacitor docs above; Apple "Pushing background updates" is the only page that asks for it |
| Info.plist usage string | **None**. Notification permission has no `NS...UsageDescription` key; the system prompt text is Apple's | **UNCONFIRMED** from an Apple page in this pass (known iOS behaviour) |
| Optional: Notification Service Extension | new Xcode target, only for the "content stays off Apple's servers" design in §1.5 | [Apple: Modifying content in newly delivered notifications](https://developer.apple.com/documentation/usernotifications/modifying-content-in-newly-delivered-notifications.md) |

### 1.4 What our server needs (Supabase Edge Function)

From Apple's provider docs ([Sending notification requests](https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns.md),
[Token-based connection](https://developer.apple.com/documentation/usernotifications/establishing-a-token-based-connection-to-apns.md), both read 2026-10-29):

- **Transport:** HTTP/2 + TLS 1.2+ to `api.push.apple.com:443` (production) or
  `api.sandbox.push.apple.com:443` (development builds). Port 2197 also works.
- **Request:** `POST /3/device/<hex device token>` with headers `authorization: bearer <JWT>`,
  `apns-topic: com.sparkos.fitness`, `apns-push-type: alert`, `apns-priority: 10` (immediate) or `5`,
  optional `apns-collapse-id` (<= 64 bytes) and `apns-expiration`. Body JSON <= 4096 bytes, e.g.
  `{"aps":{"alert":{"title":"...","body":"..."},"sound":"default","thread-id":"coach-chat"},"url":"/my-coach"}`.
- **Auth key:** a `.p8` signing key + its 10-char **Key ID** + the 10-char **Team ID**. JWT header
  `{alg: ES256, kid}`, claims `{iss: teamId, iat}`. Refresh no more than once per 20 minutes and no less
  than once per 60; a token older than an hour gets `403 ExpiredProviderToken`. Apple now offers
  environment-specific (Sandbox or Production) team-scoped keys and recommends them.
- **ES256 in Deno:** `crypto.subtle.importKey('pkcs8', ...)` + `sign({name:'ECDSA', hash:'SHA-256'})`
  produces the raw r||s signature JWT needs. Web Crypto standard; no library needed. (Standard Web Crypto
  behaviour; not re-read from a spec page in this pass.)
- **HTTP/2 from a Supabase Edge Function: UNCONFIRMED.** Deno's docs say `fetch()` "negotiates the
  protocol with the server over TLS (via ALPN) and uses HTTP/2 automatically when the server supports it"
  ([docs.deno.com, Fetch and stream data](https://docs.deno.com/runtime/tutorials/fetch_data), seen in the
  search index 2026-10-29). Supabase's Edge Runtime is built on Deno but is not the Deno CLI, and I found
  no primary source showing APNs called from it (Supabase's own push example goes through Expo, i.e.
  FCM; [Supabase docs](https://supabase.com/docs/guides/functions/examples/push-notifications)). APNs
  refuses HTTP/1.1, so a 10-line spike settles it: deploy a function that POSTs to
  `api.sandbox.push.apple.com` with a bad token and check for a JSON `{"reason":"BadDeviceToken"}` /
  `InvalidProviderToken` reply (= HTTP/2 worked) versus a protocol error. Fallback if it fails: a tiny
  Node relay (`node:http2`) on any host we control.
- **Responses to handle:** `410 Unregistered` / `400 BadDeviceToken` -> delete the token (mirror of the
  current 404/410 cleanup for Web Push).
- **Storage:** device tokens per user and platform. Today `push_subscriptions` has
  `endpoint TEXT NOT NULL UNIQUE` + `keys JSONB NOT NULL` (Web Push shape). Either a new table
  `native_push_tokens(user_id, platform, token, environment, updated_at)` or nullable columns; that is a
  migration for `fitness-data`. Apple: "Never cache device tokens in local storage", ask each launch and
  re-send ([Registering your app with APNs](https://developer.apple.com/documentation/usernotifications/registering-your-app-with-apns.md)).

### 1.5 What Apple sees, and how to keep message text away from Apple

- Apple necessarily sees: the device token, our bundle id, the time, and **the payload in clear text**
  (APNs payloads are not end-to-end encrypted; the only encryption is TLS to Apple). This is the same
  trust the user already extends to Apple by owning an iPhone, but it is a different promise from Web
  Push (§3), where the push service cannot read the payload.
- To keep the message text off Apple's servers, two options:
  1. **Generic text** (zero extra work): body = `"הודעה חדשה מהמאמן"`, no message content, no names.
  2. **Service extension** (more work): payload carries `mutable-content: 1`, a placeholder alert and a
     message id or ciphertext; a Notification Service Extension (~30 s budget) fetches or decrypts the real
     text on the device. Apple's own sample decrypts an `ENCRYPTED_DATA` field
     ([Apple](https://developer.apple.com/documentation/usernotifications/modifying-content-in-newly-delivered-notifications.md)).
     The extension is a native Swift target and cannot reuse the web code or the Supabase session
     without an App Group keychain share. Cost is real; recommend only if the generic text proves too
     vague.


---

## 2. Android: every way to wake a closed app on a Google Play phone

**Verdict:** on an ordinary Play phone there is no instant, battery-friendly channel that avoids Google.
FCM is the only system-level push channel. The choices are: FCM with nothing but an empty "tickle"
(Google sees metadata, never content), a permanent foreground service holding our own socket (no
Google, but a permanent notification, battery cost and a Play declaration), or giving up on instant and
checking every 15+ minutes. UnifiedPush is clean but needs a second app most users will not install.

ntfy's author states it plainly in the ntfy docs: "FCM is the *only* Google approved way to send push
messages to Android devices" ([docs.ntfy.sh, Subscribe from your phone](https://docs.ntfy.sh/subscribe/phone/),
read 2026-10-29; his statement, not Google's). Android's own messaging guide says FCM "leverages the
Android Transport Layer (ATL) for devices that have Google services, so that your app can be notified of
changes when it is no longer running" ([developer.android.com, Receive messages reliably](https://developer.android.com/social-and-messaging/guides/communication/receiving-messages),
search-index text, 2026-10-29).

### 2.1 Comparison table

| Option | What reaches Google | Latency when closed | Battery | Play policy risk | Effort in our stack |
|---|---|---|---|---|---|
| **A. FCM, normal notification payload** | Everything: sender id (= Firebase project number), FCM token / Firebase Installation ID, package name, time, **title and body text**. Server side needs a Google Cloud service account (OAuth2) for the HTTP v1 API | Seconds | Lowest (shared system socket) | None | Low: `@capacitor/push-notifications` + `google-services.json` |
| **B. FCM data-only "tickle", no content** | Sender id, FCM token / FID, package name, time of each tickle, payload size. **No message text, no names, no ids** if the payload is literally empty or a constant like `{"t":"1"}`. Google can link the token to the device, and that device to its signed-in Google account through Play services (**UNCONFIRMED** that Google does this; it has the means) | Seconds, but needs a native fetch after wake | Low + one HTTPS fetch per message | Low. FCM warns high-priority messages "should result in user interaction"; we always post a notification after fetching, so it fits | **High**: the Capacitor plugin "will NOT call `pushNotificationReceived` if the app has been killed"; we need our own Kotlin `FirebaseMessagingService` that reads a stored Supabase session, fetches unread messages, and posts the notification itself |
| **C. UnifiedPush (ntfy / Sunup distributor)** | Nothing, if the user's distributor is ntfy (F-Droid build or self-hosted server) or Sunup. ntfy's **Google Play** build uses Firebase for `ntfy.sh` unless instant delivery is on | Seconds | The distributor's socket (one per phone, shared by all UP apps) | None for us | Medium: no Capacitor plugin exists (searched npm/GitHub 2026-10-29), so a small native plugin around the UnifiedPush Android connector. **Server side is already done**: UnifiedPush endpoints speak Web Push (RFC 8030/8291/8292), so `coach-push-send` + `web-push` can send to them unchanged |
| **D. Our own foreground service holding a socket** (e.g. Supabase Realtime websocket) | Nothing | Seconds while the service lives | **Worst**: a socket per app, a wake lock, Doze still interferes; ntfy shows this cost as a permanent "instant delivery" notification | **High** (see 2.4) | High: native service, reconnect logic, auth refresh, boot receiver |
| **E. WorkManager periodic fetch** | Nothing | **>= 15 min**, often much longer in Doze / low standby buckets | Low | None | Medium: native worker or `@capacitor/background-runner` (which uses WorkManager on Android, **UNCONFIRMED** in this pass) |
| **F. Exact alarms polling** | Nothing | Whatever you set, but... | Bad if frequent | **High**: `SCHEDULE_EXACT_ALARM` is denied by default on Android 14+ for new installs; Play restricts `USE_EXACT_ALARM` to alarm/clock/calendar core use | Not viable. Our manifest already removes `SCHEDULE_EXACT_ALARM` on purpose (`android/app/src/main/AndroidManifest.xml`) |

Wrapper vendors, all of which fail the privacy objection exactly like option A (the vendor holds our FCM
credentials and sends through Google; on top of that, the vendor itself sees the payload):

| Vendor | Evidence (read 2026-10-29) |
|---|---|
| OneSignal | "To send push notifications to Android devices through the Google Play Store, OneSignal requires Firebase Cloud Messaging (FCM) credentials" ([OneSignal docs](https://documentation.onesignal.com/docs/android-firebase-credentials)) |
| Pusher Beams | "Pusher relies on Firebase Cloud Messaging (FCM) to deliver push notifications to Android application users on your behalf. When we deliver push notifications, we use your FCM credentials" ([Pusher docs](https://pusher.com/docs/beams/getting-started/android/configure-fcm/)) |
| Expo push | Android requires an FCM V1 service account key and `google-services.json` ([Expo docs](https://docs.expo.dev/push-notifications/fcm-credentials/)); Supabase's own push example goes through Expo ([Supabase](https://supabase.com/docs/guides/functions/examples/push-notifications)) |
| Airship | Uses an FCM module on Android: **UNCONFIRMED** in this pass (not re-read) |
| UnifiedPush "gCompat-UP" / embedded FCM distributor | Listed by UnifiedPush itself as the "(Google)" distributor ([unifiedpush.org distributors](https://unifiedpush.org/users/distributors/)); same as option A |

### 2.2 Option B in detail: exactly what Google sees with an empty tickle

- **Client side.** Receiving FCM at all requires the Firebase Messaging SDK in the APK (that is what
  `@capacitor/push-notifications` pulls in, §1.2) plus a Firebase project (`google-services.json`). FCM
  "uses Firebase installation IDs to target devices for message delivery"
  ([Firebase: Manage installations](https://firebase.google.com/docs/projects/manage-installations),
  2026-10-29) and is "transitioning from registration tokens to a registration system based on Firebase
  Installation IDs" ([Firebase: token best practices](https://firebase.google.com/docs/cloud-messaging/manage-tokens)).
  So the SDK contacts Google's Firebase Installations service on first run even before any message.
- **Sender id.** "The sender ID is the same as the project number ... used to identify each sender that
  can send messages to the client app" ([Firebase: Your server environment and FCM](https://firebase.google.com/docs/cloud-messaging/http-server-ref?hl=en)).
- **Server side.** HTTP v1 sends need a short-lived OAuth2 token from a Google service account
  ([Firebase: auth-server](https://firebase.google.com/docs/cloud-messaging/auth-server)). So the owner
  would also need a Google Cloud / Firebase project under his own Google account.
- **Per message Google learns:** this project sent something to this installation at time T, size N
  bytes, priority high. With a constant payload it learns nothing about who wrote what. It does learn
  *when* a given phone gets coach activity, which is metadata about the user.
- **Telemetry the SDK may add.** Whether `firebase-messaging` 25.x sends delivery metrics to Google by
  default, and how to switch it off: **UNCONFIRMED** (I could not extract the relevant Firebase pages in
  this pass). Must be checked before any privacy statement is written for this option.
- **Honest reading against the owner's reason:** option B keeps all message *content* away from Google,
  but user *metadata* (a device identifier and the timing of each message) still flows to Google. If his
  line is "no user data to Google", B fails it. If his line is "Google never sees what users write or who
  they are", B passes. He has to choose; this research cannot.

### 2.3 Option C in detail: UnifiedPush, realistic for ordinary users?

- How it works: a separate **distributor app** keeps one connection to its push server and forwards
  messages to apps on the phone ([UnifiedPush intro](https://unifiedpush.org/developers/intro/)). The app
  server talks Web Push to the push server, messages are encrypted per RFC 8291 (`aes128gcm`), VAPID is
  optional. That is exactly what `coach-push-send` already does.
- Distributors with a default server: Sunup, ntfy, gCompat-UP (Google)
  ([distributors](https://unifiedpush.org/users/distributors/)). Sunup "uses Mozilla's autopush-rs
  server" and is distributed via **F-Droid, IzzyOnDroid and Codeberg**, not Google Play
  ([Sunup page](https://unifiedpush.org/users/distributors/sunup/)). ntfy is on Google Play, but its Play
  build "uses Firebase only for the main host `ntfy.sh`" unless instant delivery (a foreground service
  with a permanent notification) is on ([ntfy docs](https://docs.ntfy.sh/subscribe/phone/)).
- UnifiedPush's own UX guide says to fall back to "another solution like the Play Services" when no
  distributor is chosen ([UnifiedPush UX](https://unifiedpush.org/developers/ux/)).
- **Realistic?** Not as the default for a fitness coach's trainees. Asking a trainee to sideload F-Droid,
  install Sunup and grant it a battery exemption is a funnel almost nobody completes. It is a good
  **opt-in for privacy-minded users** ("advanced: deliver through UnifiedPush"), and cheap on the server.

### 2.4 Option D in detail: a foreground service for a fitness app

- Android 14+ requires a declared type per foreground service plus its permission
  ([developer.android.com, Foreground service types are required](https://developer.android.com/about/versions/14/changes/fgs-types-required),
  2026-10-29). Types: camera, connectedDevice, dataSync, health, location, mediaPlayback,
  mediaProjection, microphone, phoneCall, remoteMessaging, shortService, specialUse, systemExempted.
- None fits "listen for coach messages all day":
  - `remoteMessaging` is described as "Transfer text messages from one device to another. Assists with
    continuity of a user's messaging tasks when they switch devices" (Android docs wording, quoted via
    [Stack Overflow 78916944](https://stackoverflow.com/questions/78916944/); the Android page itself would
    not extract, so treat the exact wording as **UNCONFIRMED**).
  - `dataSync` is capped at 6 hours per 24 h for apps targeting Android 15
    ([Android 15 behaviour changes](https://developer.android.com/about/versions/15/behavior-changes-15);
    [FGS timeouts](https://developer.android.com/develop/background-work/services/fgs/timeout)).
  - `health` fits a running workout (we already use a `location` FGS only while a run is live), not
    idle listening.
  - `specialUse` needs a free-text justification that Play reviews.
- Play Console then demands, per type, a description, the user impact if deferred/interrupted, and **a
  video** showing the user triggering the feature
  ([Play: foreground service requirements](https://support.google.com/googleplay/android-developer/answer/13392821?hl=en)).
  A service that starts by itself at boot to keep a socket open is the pattern this policy is written to
  stop. **Risk of rejection: high.** Users also see a permanent notification.
- **Verdict:** do not use for messages. It remains fine for what it is used for today (live run tracking).

### 2.5 Options E and F

- WorkManager: "Periodic work has a minimum interval of 15 minutes"
  ([PeriodicWorkRequest reference](https://developer.android.com/reference/androidx/work/PeriodicWorkRequest)).
  In the "rare" standby bucket an app "can run scheduled jobs for a total period of 10 minutes in a
  rolling 24 hour period" ([Power management limits](https://developer.android.com/topic/performance/power/power-details)).
  Good as a **safety net** (catch up on unread messages a few times an hour while the phone is awake),
  not as message delivery.
- Exact alarms: denied by default on Android 14 for most new installs
  ([Android 14 change](https://developer.android.com/about/versions/14/changes/schedule-exact-alarms)).
  Not viable for polling.


---

## 3. Web / PWA: Web Push with VAPID from our own server

**Verdict:** this is already built (§0) and is the strongest privacy story we have: the payload is
end-to-end encrypted (RFC 8291) so the browser vendor's push service carries a sealed envelope. It works
only in a browser / installed PWA, never inside our Capacitor apps.

### 3.1 Which push service each browser uses

The endpoint URL in each subscription belongs to the browser vendor; our server POSTs to it.

| Browser | Push service (who carries the envelope) | Source (read 2026-10-29) |
|---|---|---|
| Chrome / Edge-on-Android / Chrome for Android | **Google FCM** (`fcm.googleapis.com/...` endpoints). With VAPID, "You no longer need a Firebase project", but the message still travels through FCM | [Chrome blog, Web Push Interoperability Wins (2016)](https://developer.chrome.com/blog/web-push-interop-wins); endpoint host also confirmed by [SO 70321892](https://stackoverflow.com/questions/70321892/) |
| Safari macOS 16+ / iOS & iPadOS 16.4+ | **Apple APNs** (`*.push.apple.com`). On iOS only for "Home Screen web apps"; Safari "doesn't support invisible push notifications" and revokes permission if a push is not shown; "You don't need to join the Apple Developer Program" | [Apple: Sending web push notifications](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers.md) |
| Firefox desktop | **Mozilla autopush** (`updates.push.services.mozilla.com`) | [Mozilla Push Service docs](https://mozilla-push-service.readthedocs.org/); [hacks.mozilla.org](https://hacks.mozilla.org/2017/05/debugging-web-push-in-mozilla-firefox/) |
| Firefox for Android, Samsung Internet | Whether they bridge through FCM on Android: **UNCONFIRMED** | not checked in this pass |
| Android System WebView, iOS WKWebView (= our Capacitor shells) | **No Push API at all**: `webview_android: version_added false`, `webview_ios: false` | [MDN browser-compat-data, PushManager.json](https://raw.githubusercontent.com/mdn/browser-compat-data/main/api/PushManager.json) |

### 3.2 What each push service can see

- **Cannot see:** the title, body or URL. Web Push payloads are encrypted with the subscription's keys
  (`aes128gcm`, [RFC 8291](https://datatracker.ietf.org/doc/html/rfc8291)); the push service only relays
  ciphertext. UnifiedPush documents the same scheme ([UnifiedPush intro](https://unifiedpush.org/developers/intro/)).
- **Can see:** the subscription endpoint (a per-browser-install id), our VAPID public key (identifies
  our server), the time, the ciphertext size, `TTL` / `Urgency` / `Topic` headers, and the IP of the
  sending Edge Function.
- **Privacy meaning:** Google (for Chrome users) learns "this Chrome install got a sealed message from
  SparkOS's server at 18:02". It does not learn what the coach wrote. Same for Apple and Mozilla.

### 3.3 What the repo has, and two small gaps found while reading it

What exists is described in §0. Two notes for the lead (not fixed, research only):

1. `push_subscriptions.endpoint` is the only key; there is no `platform` column. Native tokens (§1, §2)
   will need either a new table or new columns. Owner of that: `fitness-data`.
2. The message text goes into the payload (`messageService.ts:90`, first 140 chars). That is fine for
   Web Push (encrypted), but if the **same** payload is reused for APNs or FCM it becomes readable by
   Apple / Google. Any native sender must build its own payload (§4).


---

## 5. Apple's sign-in rules: is the system-browser flow at risk?

**Verdict:** no written App Review Guideline forbids signing in through an in-app browser sheet. Our
flow opens Google and Apple sign-in in `SFSafariViewController` (it does not leave the app), which is the
very remedy Apple's reviewers name. Native sign-in (`@capgo/capacitor-social-login`) is **optional**: a
UX improvement, not a compliance requirement. The batch-47 claim ("Apple rejects apps that sign in
through a browser redirect") was too broad: the rejections it refers to are about **leaving the app for
the default browser**.

### 5.1 The current guideline text (App Review Guidelines, "Last Updated: October 16, 2026", downloaded 2026-10-29)

Source: [developer.apple.com/app-store/review/guidelines](https://developer.apple.com/app-store/review/guidelines/#login-services).

> **4.8 Login Services**
> Apps that use a third-party or social login service (such as Facebook Login, Google Sign-In, Log in
> with X, Sign In with LinkedIn, Login with Amazon, or WeChat Login) to set up or authenticate the user's
> primary account with the app must also offer as an equivalent option another login service with the
> following features:
> - the login service limits data collection to the user's name and email address;
> - the login service allows users to keep their email address private as part of setting up their
>   account; and
> - the login service does not collect interactions with your app for advertising purposes without
>   consent.
>
> A user's primary account is the account they establish with your app for the purposes of identifying
> themselves, signing in, and accessing your features and associated services.
>
> Another login service is not required if: [own account system only; alternative marketplace;
> education/enterprise account; government eID; client for a specific third-party service].

> **5.1.1 (v) Account Sign-In:** If your app doesn't include significant account-based features, let
> people use it without a login. If your app supports account creation, you must also offer account
> deletion within the app. [...]

> **5.1.1 (vii)** SafariViewController must be used to visibly present information to users; the
> controller may not be hidden or obscured by other views or layers. [...]

> **2.5.6** Apps that browse the web must use the appropriate WebKit framework and WebKit JavaScript.

I searched the whole downloaded page for "Safari", "browser", "web view", "WebKit", "sign in", "login".
Nothing else concerns how a sign-in page is presented.

### 5.2 Where the "browser redirect" rejections come from

They are reviewer messages citing **Guideline 4.0 Design**, not a numbered rule about OAuth. The
recurring wording: "We noticed that the user is taken to the default web browser to sign in or register
for an account, which provides a poor user experience", with the fix "revise your app to enable users to
sign in or register for an account in the app" and, in many reports, "You may also choose to implement
the Safari View Controller API". Evidence (all third-party reports of Apple's text, read 2026-10-29):
[flutter_appauth #435](https://github.com/MaikuB/flutter_appauth/issues/435),
[react-native-app-auth #1055](https://github.com/FormidableLabs/react-native-app-auth/issues/1055),
[amplify-js #5228](https://github.com/aws-amplify/amplify-js/issues/5228) ("your app exit to Safari"),
[Apple Developer Forums 801768](https://developer.apple.com/forums/thread/801768?answerId=859932022)
("forced to leave the app to log in via default browser; no in-app flow or 'Safari View Controller'
type embedded browsing"). The exact reviewer wording is not published by Apple, so treat it as
reported, not primary.

### 5.3 Our flow against those rules

- `src/services/nativeOAuth.ts:104` opens the provider with `@capacitor/browser`
  `open({ url, presentationStyle: 'popover' })`. On iOS that plugin "uses `SFSafariViewController`"
  ([Capacitor Browser docs](https://capacitorjs.com/docs/apis/browser)): an in-app sheet, the user does
  not leave the app, and `finishNativeSignIn` closes it after the callback. That matches the remedy in
  5.2 and satisfies 5.1.1(vii) (visible, not hidden).
- 4.8: the app offers Google sign-in **and** Sign in with Apple **and** email + password
  (`supabaseAuth.ts:368`, `:438`). Sign in with Apple meets all three 4.8 features (name/email only,
  Hide My Email, no ad tracking), so 4.8 is satisfied, provided the Apple button is shown on iOS
  wherever the Google button is.
- 5.1.1(v): account deletion inside the app is required. Not checked in this task; the lead should
  confirm a delete-account path exists in Settings before submission.

### 5.4 Remaining risks (judgement, not written rules)

- **Apple sign-in through a web page on an iPhone.** In `SFSafariViewController`, Sign in with Apple
  shows Apple's web login rather than the native Face ID sheet. No guideline forbids this, but a
  reviewer may call it a poor experience under 4.0, and it is visibly worse UX. **UNCONFIRMED**: I
  found no primary source of a rejection for this exact case.
- **Google on Android:** not an App Review question. Google itself blocks embedded WebViews
  (`disallowed_useragent`, noted in `nativeOAuth.ts` header); Custom Tabs are allowed.
- **Recommendation:** keep the current flow for the first submission. Move **Apple** sign-in on iOS to
  the native `ASAuthorizationController` sheet (via `@capgo/capacitor-social-login`, research §4 of
  2026-10-28) when there is time, for UX, not compliance. Google native sign-in is optional on both
  platforms. Note for the privacy story: native Google sign-in on Android goes through Google Play
  services' Credential Manager, which is Google either way, so it changes nothing about the Firebase
  objection.

---

## 4. Recommendation for SparkOS, ranked

The design rule behind all of it: **the push carries no content.** The notification says that something
arrived, and the app reads the real message from Supabase when opened. Then it barely matters which
company carries the envelope. Web Push is the exception, because there the envelope is sealed and can
safely carry the preview text it carries today.

### 4.1 Ranked plan

| Rank | Platform | What | Why first | Effort |
|---|---|---|---|---|
| 1 | **iPhone** | APNs direct: `@capacitor/push-notifications` on iOS only, a new `native-push-send` path in the Edge Function, generic Hebrew text ("הודעה חדשה מהמאמן", "תוכנית חדשה מחכה לכם") | Closes the gap for every iPhone user with **zero** Google involvement. Apple already carries every iPhone notification | Medium: 1 plugin, 2 AppDelegate methods, 1 capability, 1 JWT signer, 1 token table |
| 2 | **Web / PWA** | Keep Web Push as is; it is the best privacy case (payload sealed) | Already built and deployed code | Done; only needs the VAPID secrets set |
| 3 | **Android** | **Owner decision needed between 3a and 3b** | No option gives instant + no Google + ordinary users | see below |
| 3a | Android, if "no Google at all" is the line | In-app inbox + unread badge, checked on app open and resume; WorkManager catch-up every 15+ minutes as a best-effort "you have N unread" local notification (`@capacitor/local-notifications` is already installed). Offer UnifiedPush as an opt-in in Settings for users who have a distributor | Keeps the promise exactly. Coaches and trainees on Android learn of messages late (minutes to hours) | Medium (worker) + Medium (UnifiedPush plugin, optional) |
| 3b | Android, if "Google never sees content or identity" is the line | FCM data-only tickle with a constant payload; native `FirebaseMessagingService` fetches unread messages from Supabase and posts the notification itself. Must keep `@capacitor/push-notifications` OUT of Android (§1.2) and use a minimal Firebase Messaging dependency with analytics/auto-init off | Instant, reliable, standard. Google sees a device id and timing, never text | High: native Kotlin service, session sharing with the WebView, Firebase project |
| never | Android | Foreground service with a socket; exact-alarm polling; OneSignal / Pusher / Expo / Airship | Play policy risk, battery, or same Google flow plus a second vendor (§2) | - |

My recommendation: **do 1 and 2 now, and ask the owner 3a vs 3b with the two privacy sentences below in
front of him.** If he is unsure, 3a is reversible (nothing to remove later), 3b is not (a Firebase
project and SDK become part of the app).

### 4.2 Privacy-policy sentences we could honestly publish

Hebrew wording to be polished with the `hebrew-content-writer` skill before use; English meaning given
so the lead can check the claim.

| Option | Statement (meaning) | True only if |
|---|---|---|
| iPhone, APNs, generic text | "On iPhone, notifications are delivered through Apple's notification service. A notification only says that something new is waiting; the content of messages is not sent through Apple." | payload has no message text, names or ids |
| Web Push | "In the browser, notifications are delivered through your browser maker's push service (Google for Chrome, Apple for Safari, Mozilla for Firefox) in encrypted form; that service cannot read them." | VAPID + `aes128gcm` (current code) |
| Android 3a | "On Android we do not use any Google service to deliver notifications. The app checks for new messages itself, so they may appear with a delay." | no Firebase in the APK (verify with `gradlew :app:dependencies`) |
| Android 3b | "On Android, Google's notification service wakes the app with an empty signal. The app then fetches your messages directly from our servers. Google sees that a signal was sent to a device, and when, but not who sent it or what it says." | constant payload; SDK telemetry checked and disabled (§2.2 UNCONFIRMED item) |
| UnifiedPush opt-in | "If you choose UnifiedPush, notifications go through the push service you selected, encrypted." | RFC 8291 encryption (current `web-push` library) |

### 4.3 Exact steps and owner inputs

**iPhone (rank 1)**

Owner inputs: Apple Developer account access; Team ID (10 chars); create an **APNs key** in
Certificates, Identifiers & Profiles -> Keys (download the `.p8` once, note its Key ID); enable **Push
Notifications** (and Associated Domains, already pending from batch 47) on App ID `com.sparkos.fitness`;
regenerate the provisioning profile.

Dev steps:
1. `npm i @capacitor/push-notifications@8.1.3` (exact pin). Add `android.includePlugins` to
   `capacitor.config.ts` listing every current Android plugin **except** push (§1.2), plus a unit test
   that compares that list to `package.json` so a future plugin is not silently dropped.
2. `npx cap sync`; in Xcode add the Push Notifications capability, wire `App.entitlements`
   (`CODE_SIGN_ENTITLEMENTS`), add the two AppDelegate methods (§1.3).
3. Client: on sign-in (and every launch, per Apple) request permission from a user gesture, call
   `register()`, upsert `{user_id, platform:'ios', token, environment}`; delete on sign-out.
4. Migration (owner: `fitness-data`): `native_push_tokens` with RLS "own rows only", unique `(token)`.
5. Edge Function: a shared `_shared/apns.ts` that signs the ES256 JWT (cached 20-50 min), POSTs to
   `api.push.apple.com` (`api.sandbox.push.apple.com` for debug builds), `apns-push-type: alert`,
   `apns-topic: com.sparkos.fitness`, `apns-collapse-id` per conversation, deletes tokens on 410 /
   `BadDeviceToken`. Called from `coach-push-send` and `reminders-dispatch` after the same
   authorisation and rate limits they already apply. Secrets: `APNS_KEY_P8`, `APNS_KEY_ID`,
   `APNS_TEAM_ID`, `APNS_BUNDLE_ID`.
6. **First, the 10-minute spike** that settles the one UNCONFIRMED blocker: can a Supabase Edge
   Function speak HTTP/2 to APNs (§1.4)? If not, the sender runs on a small Node host instead.
7. Test on a physical iPhone (the simulator can receive pushes only through Xcode tooling; real APNs
   delivery needs a device: **UNCONFIRMED** for the current Xcode, not re-checked).

**Web (rank 2)**

Owner inputs: generate a VAPID key pair once (`npx web-push generate-vapid-keys`), set
`VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` as Supabase secrets and
`VITE_VAPID_PUBLIC_KEY` in the Netlify build env; deploy `coach-push-send` and `reminders-dispatch`.
(Whether these are already set in production was not checked: that is the live project, off-limits.)

**Android 3a**

Owner inputs: none. Dev: a WorkManager periodic worker (native) or `@capacitor/background-runner`
that calls a small `unread-count` endpoint with the stored session and posts one local notification;
an unread badge in the app. Optional UnifiedPush: a small native plugin around the UnifiedPush Android
connector; endpoints go into the existing `push_subscriptions` table and the existing sender works.

**Android 3b**

Owner inputs: a Firebase project under his Google account, `google-services.json`, a service account
JSON for FCM HTTP v1 (secret in Supabase). Dev: native Kotlin `FirebaseMessagingService`, session
handoff from the WebView to native secure storage, notification channel, Play Data Safety form update.

### 4.4 Open items before anyone codes

1. **Owner:** 3a or 3b for Android (the privacy line, §2.2).
2. **Spike:** HTTP/2 from Supabase Edge Runtime to APNs (§1.4).
3. **Check:** `firebase-messaging` default telemetry and how to turn it off (only if 3b).
4. **Check:** in-app account deletion exists (Apple 5.1.1(v), §5.3).

