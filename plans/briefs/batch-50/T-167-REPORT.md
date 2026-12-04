# T-167 report — push finishing work (iPhone) and the message thread header

Status: **DONE** (14:05, ~55 min). Nothing deployed, nothing written to the live project, no call to
Apple with a real key. Summary for Amit and the 5 report sections are at the end ("Final summary").

## Progress log
- 13:10 read COMMON.md, T-167.md, batch-49 T-160-REPORT.md, RESEARCH-PUSH-2026-10-29.md.
- 13:25 read the owned code: `reminders-dispatch/index.ts`, `coach-push-send/{index,apns,policy}.ts`,
  `src/services/push/nativePush.ts` + tests, `NotificationsSection.tsx` + test, `MessageThread.tsx`,
  `scripts/db-test.mjs`, the push_devices migration + its pgTAP test, `supabase/tests/fixtures/supabase_min_stub.sql`.

## Findings before coding (affect the brief)
- **db-test.mjs cannot run a pgTAP file as it stands.** It runs plain `postgres:16-alpine` (no pgTAP
  extension) on a minimal auth stub, and only accepts suites that print `ALL ASSERTIONS PASSED`. All 6
  pgTAP files in `supabase/tests/` (`plan()` / `finish()`) are absent from it, not only push_devices.
  The push_devices test also needs `auth.users(instance_id, aud, role)` and an `auth.uid()` that reads
  `request.jwt.claims` (the stub reads only `request.jwt.claim.sub`). Adding the file name to the list
  alone would make `npm run db:test` fail. Plan: a small pgTAP subset + Supabase-shaped auth shims,
  created by db-test.mjs itself (the stub fixture is not in my ownership).
- **Docker is down on this host** (`docker version` -> pipe not found), and there is no local psql, so
  `npm run db:test` cannot be run here.
- The thread header lives in `CoachPage` (`src/pages/coach/_shared.tsx`, not mine). The window scrolls
  the thread, so the header goes with it.


## Unit 1: reminders reach the iPhone + shared APNs module + biome fix (done, 13:22)
- NEW `supabase/functions/_shared/apns.ts`: the APNs transport moved here from
  `coach-push-send/apns.ts` (secrets, ES256 provider token + 45 min cache, POST to Apple, delete on
  410 / 400 BadDeviceToken, drop the cached JWT on other 403). Added `buildContentFreePayload(body,
  url, threadId)`, the one payload shape. Moved, not copied: the code exists once.
- `supabase/functions/coach-push-send/apns.ts`: now only the coach message words
  (`APNS_ALERT_TEXT`, `buildApnsPayload(direction, url)`), built on the shared payload. Same output.
- NEW `supabase/functions/reminders-dispatch/iphone.ts`: `sendReminderToIphones(targets, config, deps)`
  reads the targets' iOS `push_devices` rows and sends the fixed text **"תזכורת מהמאמן"**, url
  `/my-coach`, thread-id `coach-reminders`. It does not receive the reminder title/body at all.
- `supabase/functions/reminders-dispatch/index.ts`: Web Push unchanged but now inside `if (hasVapid)`;
  then APNs for the same targets when the four APNs secrets are set. 500 `no_vapid` only when NEITHER
  channel is configured (before: VAPID was mandatory). Response `{ok, due, dispatched, sent, ios}`.
  The dedup claim (`reminder_deliveries`) still runs once before any channel.
- `supabase/functions/coach-push-send/policy.ts`: NEW `isInternalPushPath(url)`; the old regex
  `[\u0000-\u001f\\]` that biome refused is now a char-code loop (code unit <= 0x1f or 0x5c).
  `coach-push-send/index.ts` calls it (same `invalid_url` 400 for both old branches).
- Tests: `coachPushSend.test.ts` imports the transport from `_shared/apns`; new block pins
  `isInternalPushPath` to the OLD regex decision for all 128 ASCII code units + 4 others at 4
  positions each (old regex rebuilt at runtime) + 17 named cases. NEW `remindersDispatchApns.test.ts`
  (7 tests): payload is the fixed text, the POSTed body contains neither the coach's title nor body,
  devices read for exactly the targets, 410/BadDeviceToken deleted and 503 kept, no targets / no
  iPhone / failed read -> no call to Apple.
- Results: `npx vitest run src/services/push` -> **4 files, 73 tests passed**.
  `npx biome check` on the 6 server files + 2 test files -> clean (after `--write` on those files only:
  it re-wrapped the rate-limit lines and the upsert call and sorted one import; no logic change).
  `deno check _shared/apns.ts coach-push-send/apns.ts coach-push-send/policy.ts reminders-dispatch/iphone.ts`
  -> exit 0.
- Deno smoke (real `iphone.ts` + `_shared/apns.ts`, throwaway P-256 key made at runtime, fake token,
  `api.sandbox.push.apple.com`): `status 403`, `apns-id` header present (HTTP/2 OK),
  `{"sent":0,"failed":1,"removedIds":[],"reasons":["403:InvalidProviderToken"],"readError":null}`,
  nothing removed, body `{"aps":{"alert":{"body":"תזכורת מהמאמן"},"sound":"default","thread-id":"coach-reminders"},"url":"/my-coach"}`.
- NOT run: either `index.ts` end to end (needs Supabase + secrets + deploy, forbidden).


## Unit 2: Settings -> התראות has an iPhone switch (done, 13:28)
- `src/services/push/nativePush.ts`:
  - NEW `getNativePushStatus()` -> `unsupported` (not the iOS app / signed out / no plugin: row hidden),
    `blocked` (iOS Settings says no; iOS will not prompt again), `on` (accepted + iOS granted + this
    device's token saved), `off`.
  - NEW `disableNativePush()`: waits for a registration in flight, records a new decision `disabled`,
    deletes this device's `push_devices` row (own RLS, 3 s cap) and forgets the token; if the delete
    fails it calls APNs `unregister()` on the phone (same fallback as sign-out). The account stays
    signed in.
  - Decision `disabled`: the in-app card never asks again (not even after 14 days) and the silent
    refresh does not re-register. Only the switch turns it back on.
  - The row delete + unregister fallback is now one helper shared with `removeNativePushDevice()`
    (sign-out behaviour unchanged; its 3 tests still pass).
- `src/pages/settings/sections/NotificationsSection.tsx`: NEW `IphonePushRow`, shown only when signed
  in, in the iOS app, and the browser row is not shown. Same label as the browser row ("התראות בזמן
  אמת"), hint "נעדכן אתכם כשמגיעה הודעה או תזכורת, גם כשהאפליקציה סגורה. ההתראה לא מציגה את
  התוכן." On = `acceptPushRationale()` (the card's own path: iOS prompt the first time, then register).
  Off = `disableNativePush()`. iOS refusal / blocked in iOS Settings -> the switch stays off and an
  alert says "ההתראות חסומות באייפון. אפשר לאשר אותן בהגדרות המכשיר, במסך ההתראות של האפליקציה."
  (same wording pattern as the reminders' refusal above it). Save failure -> "ההפעלה לא הצליחה.
  בדקו את החיבור ונסו שוב." The switch is not a dead button in the blocked state: tapping it asks
  iOS again, which works once the user allows notifications in iOS Settings.
  The browser row's markup moved into a local `RealtimePushRow` so both rows share it (same DOM).
- Tests: `nativePush.test.ts` +7 (status states; off deletes exactly this token, card never re-offered,
  refresh does not re-register; delete failure -> unregister; on again after off; off waits for an
  in-flight registration; nothing outside iOS). `NotificationsSection.test.tsx` +9 (absent off iOS /
  for a guest / without plugin / beside the browser row; off -> accept path -> on; on -> disable ->
  off; blocked explanation; iOS refusal; save failure).
- `npx vitest run src/services/push src/pages/settings/sections/__tests__/NotificationsSection.test.tsx src/components/push`
  -> **6 files, 106 tests passed**.
- NOT verified: the row inside the real iOS app (no iPhone / Mac here). On the web it renders nothing
  by design, so there is no screenshot of it.
- Copy: the `hebrew-content-writer` skill is not in this agent's scope (`skill_search` -> no match),
  same as T-160. The 3 new strings follow the app's plural voice; please give them a pass.


## Unit 3: message thread header stays visible (done, 13:50)
- `src/pages/coach/MessageThread.tsx`: the thread renders one CSS rule,
  `header:has(+ div [data-message-thread]) { position: sticky; top: 0; z-index: 100 (Z_INDEX.sticky);
  background: var(--fs-bg) }`, and marks its list `data-message-thread`. Only the CoachPage header whose
  page holds a thread matches; `_shared.tsx` (not mine) is untouched. Opaque so bubbles pass under it.
- Why it scrolled away: the app scrolls inside `<main>` (AppRouter), and the thread jumps to the newest
  message, so `main.scrollTop` > 0 even with 4 messages (fixture: 80 px).
- NEW `src/pages/coach/__tests__/MessageThread.header.test.tsx` (4 tests, coach + trainee): the header
  (name + back button) computes to sticky / top 0 / z-index 100 / `var(--fs-bg)` with 12 messages;
  a header elsewhere is not affected. `npx vitest run` on it -> **1 file, 4 tests passed**.
- Browser (fake backend, dev server on 3167, Desktop Chrome 390x844, script
  `visual-qa/b50/T-167/t167-thread.spec.ts` + `t167.config.ts`, per-action 4 s, run cap 180 s):
  **2 passed**. `visual-qa/b50/T-167/results.json`, both viewers, light and dark: 12 bubbles,
  header `sticky`, `headerTop 0`, `headerBottom 77`, back button inside the viewport, at
  `scrollTop 498 = maxScroll 498` (the bottom of the thread, right after load and after an explicit
  scroll). At 390x500 (what `resize:'native'` leaves above an open keyboard), textarea focused,
  `scrollTop 842 = max`: header still at 0. Screenshots opened: `thread-coach-light.png`,
  `thread-trainee-dark.png`, `thread-coach-keyboard-light.png` (the rest written next to them).
  A first run was disturbed by two hot reloads from other workers' edits (vite log 13:32:36 / 13:32:39);
  the script now waits for 12 bubbles before each measurement, and the second run was clean.

### Found while verifying, NOT fixed (pre-existing, outside the header fix)
**The composer scrolls with the thread.** `src/AppRouter.tsx:1054` gives `<main>` `contain: 'layout
style'` (also `.app-shell` in `src/styles/global.css:64`; both at HEAD). `contain: layout` makes main
the containing block of every `position: fixed` descendant, so the thread's `fixed bottom-0` composer
is placed at main's bottom at scroll 0 and then moves up with the content. Measured A/B
(`t167-diag.spec.ts`, `diag.json`): composer 641-764 px at `scrollTop 80` with AND without my sticky
rule (identical, so not caused by it). With 12 messages, at the bottom of the thread, the composer
floats mid-screen over the bubbles (`thread-coach-light.png`, `thread-trainee-dark.png`), and at the
keyboard height it is not on screen at all (`thread-coach-keyboard-light.png`). The same pattern
(`fixed bottom-0` composer) is in GroupThread and the coach broadcast, so a fix at the shell level
(or a portal) is probably better than one per page. Ranked #1 under "Needs from others".


## Unit 4: push_devices pgTAP test in `scripts/db-test.mjs` (done, 14:00)
- The brief assumed adding a file name was enough. It was not (see "Findings before coding"): the
  script's Postgres has no pgTAP, and the file needs Supabase-shaped `auth.users` / `auth.uid()`.
- `scripts/db-test.mjs`:
  - `SETUP` + `20261029000400_push_devices.sql` (so the migration is applied and re-applied in the
    idempotency pass like the others).
  - NEW `PGTAP_SUITES = ['supabase/tests/20261029000400_push_devices_test.sql']`.
  - NEW `PGTAP_SHIM_SQL`, applied once before them from a temp file: adds `auth.users(instance_id,
    aud, role)`, an `auth.uid()` that reads `request.jwt.claims ->> 'sub'` after the stub's
    `request.jwt.claim.sub`, and the pgTAP subset the file calls (`plan`, `ok`, `is`, `lives_ok`,
    `throws_ok`, `finish`) with pgTAP's output. Security invoker, state in session settings, so the
    42501 assertions really run as `authenticated` / `anon`. The stub fixture is untouched (not mine).
  - NEW `readTap(output)`: pass only if the `1..N` plan line is there, exactly N `ok` lines, no
    `not ok`, and `finish()` printed no complaint.
  - `biome check --write` on the file also re-wrapped the existing `docker run` array onto one line.
- `npm run db:test` -> exit 1, `[db:test] Docker is not available or the daemon is not running.`
  (Docker Desktop is not running on this host; I did not start it.)
- Substitute run, PGlite 0.2.17 (real Postgres compiled to WASM, fetched by Deno into its cache, no
  repo dependency; script `C:\Users\amit0\.kiro\crew\scratch\runtime-ddb65d4b\t167-pglite.ts`): stub ->
  push_devices migration twice -> `PGTAP_SHIM_SQL` and `readTap` **extracted from db-test.mjs's own
  text** -> the pgTAP file: `{"planned":10,"passed":10,"failed":0,"ok":true}`, all 10 lines `ok`
  (`visual-qa/b50/T-167/pglite-tap.txt`). With one expectation flipped (1 -> 2):
  `{"planned":10,"passed":9,"failed":1,"ok":false}`, so the checker fails a broken suite.
  The RLS and 42501 assertions passing under `SET LOCAL ROLE` shows PGlite enforced roles. It is not
  the `postgres:16-alpine` container the script uses; the lead should run `npm run db:test` once Docker
  is up.

---

# Final summary (14:05)

### תקציר לאמית
- **תזכורות של מאמן מגיעות עכשיו גם לאייפון**, דרך Apple ישירות, בלי Firebase. בהתראה כתוב רק
  "תזכורת מהמאמן", בלי הטקסט של התזכורת. לחיצה פותחת את מסך המאמן. בדפדפן זה עובד כמו קודם.
- **בהגדרות > התראות יש מתג לאייפון.** מי שלחץ "לא עכשיו" בכרטיס יכול להפעיל מכאן. כיבוי מוחק את
  הטלפון מרשימת השליחה בשרת. אם ההתראות חסומות בהגדרות האייפון, כתוב איפה לאשר אותן.
- **הכותרת של שיחה (שם + חזרה) נשארת למעלה** גם בסוף שיחה ארוכה, אצל מאמן ואצל מתאמן, גם בגובה של
  מקלדת פתוחה. בדקתי בדפדפן עם 12 הודעות.
- **מצאתי תקלה אחרת באותו מסך ולא תיקנתי אותה:** שדה הכתיבה זז יחד עם ההודעות, ובסוף שיחה ארוכה הוא
  מופיע באמצע המסך מעל ההודעות. הסיבה בקובץ שאינו שלי (`AppRouter.tsx`). פירוט בסעיף 5.
- **בדיקת מסד הנתונים של `push_devices`** נוספה לסקריפט. לא הצלחתי להריץ אותה כאן כי Docker כבוי;
  הרצתי אותה במנוע Postgres חלופי ו-10 מתוך 10 עברו.

## 1. What changed, before -> after
- **Coach reminders on iPhone.** Before: `reminders-dispatch` sent only Web Push, so a reminder never
  reached the iPhone app. After: it also sends to the trainee's iPhones through APNs, with the fixed
  text "תזכורת מהמאמן" and no reminder text. Dead tokens (410 / BadDeviceToken) are deleted. The APNs
  code now lives once in `supabase/functions/_shared/apns.ts`, used by both functions.
- **Settings switch.** Before: in the iPhone app, Settings had no push switch, so "לא עכשיו" on the
  card had no way back. After: "התראות בזמן אמת" appears in the iPhone app for a signed-in user. On
  runs the card's accept path. Off removes this phone from the server and the card stops asking.
- **db-test.** Before: the push_devices pgTAP file was not run by `npm run db:test`, and could not be.
  After: it is listed, with a small pgTAP subset and Supabase auth shims the script creates itself.
- **biome error in coach-push-send.** Before: `index.ts:106` used a regex with control characters
  (`noControlCharactersInRegex`). After: the same check is `isInternalPushPath()` in `policy.ts` with a
  char-code loop, unit-tested to give the old regex's exact answer.
- **Thread header.** Before: it scrolled out of view as the thread jumped to the newest message.
  After: it stays at the top (sticky), coach and trainee, light and dark.

## 2. Files touched
Modified: `supabase/functions/coach-push-send/apns.ts`, `supabase/functions/coach-push-send/index.ts`,
`supabase/functions/coach-push-send/policy.ts`, `supabase/functions/reminders-dispatch/index.ts`,
`scripts/db-test.mjs`, `src/services/push/nativePush.ts`,
`src/services/push/__tests__/coachPushSend.test.ts`, `src/services/push/__tests__/nativePush.test.ts`,
`src/pages/settings/sections/NotificationsSection.tsx`,
`src/pages/settings/sections/__tests__/NotificationsSection.test.tsx`,
`src/pages/coach/MessageThread.tsx`.
New: `supabase/functions/_shared/apns.ts`, `supabase/functions/reminders-dispatch/iphone.ts`,
`src/services/push/__tests__/remindersDispatchApns.test.ts`,
`src/pages/coach/__tests__/MessageThread.header.test.tsx`, this report.
Gitignored check files: `visual-qa/b50/T-167/{t167-thread.spec.ts,t167-diag.spec.ts,t167.config.ts}`
and their outputs (PNGs, `results.json`, `diag.json`, `pglite-tap.txt`).

## 3. Commands and real results
| Command | Result |
|---|---|
| `npx vitest run src/services/push src/components/push src/pages/settings/sections/__tests__/NotificationsSection.test.tsx src/pages/coach/__tests__/MessageThread.header.test.tsx src/test/no-emoji.test.ts src/test/no-bare-origin-links.test.ts` | **9 files, 113 tests passed** |
| `npx tsc --noEmit` | exit 0, **0 errors** (whole tree, 14:03) |
| `npx biome check` on all 15 owned files | clean ("Checked 15 files ... No fixes applied") |
| `deno check` `_shared/apns.ts`, `coach-push-send/apns.ts`, `coach-push-send/policy.ts`, `reminders-dispatch/iphone.ts` | exit 0 |
| Deno smoke, real `iphone.ts`, throwaway key, Apple sandbox | `403 InvalidProviderToken`, `apns-id` present, nothing removed, body = fixed text only |
| `node --check scripts/db-test.mjs` | exit 0 |
| `npm run db:test` | exit 1: Docker daemon not running |
| PGlite run of the db-test pgTAP path | 10/10 ok; flipped expectation -> 9 ok / 1 not ok, `ok:false` |
| Playwright `t167-thread.spec.ts` (port 3167, fake backend) | **2 passed**; header top 0 at the bottom of 12 messages, both viewers, light/dark, 390x500 |
| Pre-commit secret patterns over the changed files | 0 hits |
`npm run verify` was not run as a whole: other workers are editing `src/` now; tsc (whole tree) and
biome on my files are the parts that cover my changes.

## 4. What I could NOT verify, and why
- **No iPhone and no Mac:** the Settings switch, the iOS prompt and a real APNs delivery were tested
  with mocks only. On the web the iPhone row renders nothing by design (no screenshot).
- **`reminders-dispatch/index.ts` end to end** (and `coach-push-send/index.ts`): Deno-only remote
  imports, needs Supabase + secrets + a deploy, which is forbidden here. The pure parts are tested.
- **`npm run db:test` itself:** Docker is down. Verified in PGlite instead (not the same container).
- **Hebrew copy:** the `hebrew-content-writer` skill is not in this agent's scope. New strings:
  "נעדכן אתכם כשמגיעה הודעה או תזכורת, גם כשהאפליקציה סגורה. ההתראה לא מציגה את התוכן.",
  "ההתראות חסומות באייפון. אפשר לאשר אותן בהגדרות המכשיר, במסך ההתראות של האפליקציה.",
  "ההפעלה לא הצליחה. בדקו את החיבור ונסו שוב.", and the APNs alert "תזכורת מהמאמן".
- **Header on a real device with the keyboard:** emulated as a 390x500 viewport (what `resize:'native'`
  leaves), not a real keyboard.

## 5. Needs from others / follow-ups (ranked)
1. **Composer scrolls with the thread (pre-existing, high).** `src/AppRouter.tsx:1054` sets
   `contain: 'layout style'` on `<main>`, which makes main the containing block of `position: fixed`
   children. The `fixed bottom-0` composers in `src/pages/coach/MessageThread.tsx:379`,
   `src/pages/coach/GroupThread.tsx:446` and the bulk-message bar in `src/pages/coach/CoachClients.tsx:485`
   therefore move with the content. Measured: same position with and without my change; with 12
   messages the composer sits mid-screen over the bubbles, and at keyboard height it is off screen.
   Fix options for the AppRouter owner: drop `layout` from main's `contain` (then each composer also
   needs `bottom` = nav height + safe area, since the bottom nav is shown on these routes), or render
   the composers through a portal. Needs a device check with the keyboard either way.
2. **Other pgTAP files are still not in db-test** (`coach_rls_test.sql`, `admin_*`, `role_split_*`,
   `20261028000100/200_*`): they need tables this chain does not create. The shim is reusable; each
   needs its migrations added to `SETUP` (fitness-data).
3. **Deploy note for the owner:** `reminders-dispatch` reads the same four `APNS_*` secrets as
   `coach-push-send`; both must be redeployed. With APNs secrets set and no VAPID, the function now
   runs instead of returning 500.
4. **Possible double notice:** if `PushNotifications.presentationOptions` is ever set (it is not today
   in `capacitor.config.ts`), an open iPhone app would show both the in-app local reminder and the APNs
   one. Today iOS shows remote notices only when the app is in the background, where the local
   materializer does not run.
