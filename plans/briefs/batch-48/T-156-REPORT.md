# T-156 report: closed-app notifications without Firebase, and Apple's sign-in rule

Research only. Full findings with links: `plans/RESEARCH-PUSH-2026-10-29.md`.

## 1. What changed, in plain words
Nothing in the app changed. A research file now answers the five questions:
- iPhone can get notifications straight from Apple, with no Google piece at all.
- The web version already has encrypted notifications built.
- Android has no instant way without Google for ordinary users. The owner must choose between
  "no Google, delayed" and "Google wakes the app with an empty signal, instant".
- OneSignal, Pusher Beams, Expo push (and UnifiedPush's Google distributor) all send through Google on
  Android, so none of them answers the privacy objection.
- Apple has no written rule against signing in through an in-app browser sheet. The known rejections
  are about leaving the app for the default browser. Our flow stays inside the app
  (`SFSafariViewController`), so native sign-in is optional.

## 2. Files touched
- `plans/RESEARCH-PUSH-2026-10-29.md` (new)
- `plans/briefs/batch-48/T-156-REPORT.md` (this file, new)

No file under `src/`, `android/`, `ios/` or `supabase/` was edited.

## 3. Commands run
- `npm view @capacitor/push-notifications version peerDependencies` -> 8.1.3, peer `@capacitor/core >=8.0.0`.
- Downloaded the App Review Guidelines page (240,818 bytes, "Last Updated: October 16, 2026") to the
  session scratch dir and searched it for Safari / browser / web view / WebKit / sign in / login.
- No tests or tsc: no code changed.

## 4. Could not verify
- Whether a Supabase Edge Function can speak HTTP/2 to APNs (APNs refuses HTTP/1.1). Needs a 10-minute
  spike against `api.sandbox.push.apple.com`.
- Whether `firebase-messaging` sends delivery telemetry to Google by default (matters only for the
  Android FCM-tickle option). Firebase pages would not extract.
- The exact Android docs wording for the `remoteMessaging` foreground-service type (quoted via Stack
  Overflow), Airship's FCM dependency, and whether Firefox for Android / Samsung Internet bridge Web
  Push through FCM.
- Apple's reviewer wording for the "default web browser" rejection comes from third-party reports,
  not an Apple page.
- Production secrets (VAPID) were not checked: live project is off-limits.

## 5. Needs from others / follow-ups, ranked
1. **Owner:** choose Android 3a (no Google, delayed) or 3b (empty FCM tickle, instant). See §2.2 and §4.2.
2. **Owner:** create an APNs key (.p8 + Key ID), give the Team ID, enable Push Notifications on App ID
   `com.sparkos.fitness`.
3. **Lead / dev:** HTTP/2-to-APNs spike from an Edge Function before planning the iOS sender.
4. **fitness-data:** migration for a `native_push_tokens` table (user, platform, token, environment).
5. **Dev:** keep `@capacitor/push-notifications` out of the Android build via
   `android.includePlugins`, or it puts `firebase-messaging` into the APK.
6. **Lead:** confirm in-app account deletion exists (Apple 5.1.1(v)) before App Store submission.
