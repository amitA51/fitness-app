# T-160 — מה אמית צריך לעשות כדי שהתראות יגיעו לאייפון (בלי Firebase)

הקוד מוכן. חסרים רק דברים שאפשר לעשות מחשבון המפתחים של Apple, מה-Mac ומ-Supabase.
שום דבר מזה לא נעשה עדיין: לא הועלה קוד לשרת, לא הוגדרו סודות, והטבלה החדשה עוד לא קיימת ב-Supabase.

סדר העבודה: 1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7. אם מדלגים על שלב, ההתראה פשוט לא תגיע (שום דבר לא יישבר).

## 1. ליצור מפתח APNs (פעם אחת, כ-5 דקות)
1. נכנסים ל-[Apple Developer -> Keys](https://developer.apple.com/account/resources/authkeys/list) ולוחצים `+`.
2. נותנים שם (למשל `SparkOS Push`) ומסמנים **Apple Push Notifications service (APNs)**.
   אם Apple שואלת על סביבה, בוחרים **Sandbox & Production**.
3. Continue -> Register -> **Download**. מקבלים קובץ `AuthKey_XXXXXXXXXX.p8`.
   **אפשר להוריד אותו פעם אחת בלבד.** שומרים אותו במקום בטוח, לא בתיקיית הפרויקט ולא ב-git.
4. רושמים את ה-**Key ID** (10 תווים, מופיע ליד המפתח).
5. רושמים את ה-**Team ID** (10 תווים): [Membership details](https://developer.apple.com/account#MembershipDetailsCard).

## 2. להפעיל Push על ה-App ID
1. [Identifiers](https://developer.apple.com/account/resources/identifiers/list) -> `com.sparkos.fitness`.
2. מסמנים **Push Notifications** (ואם עוד לא סומנו מהשלבים הקודמים: גם **Associated Domains** ו-**HealthKit**).
3. Save, ואז מייצרים מחדש את ה-Provisioning Profile (או נותנים ל-Xcode לנהל את החתימה אוטומטית).

## 3. ב-Mac, ב-Xcode
1. בתיקיית הפרויקט: `npm install` ואז `npx cap sync ios`.
   (זה גם מתקן את `ios/App/CapApp-SPM/Package.swift`, שנוצר ב-Windows עם נתיבים בלוכסן הפוך.)
2. פותחים את `ios/App/App.xcodeproj` -> App target -> **Signing & Capabilities**.
3. `+ Capability` -> **Push Notifications** (ואם חסרים: Associated Domains, HealthKit).
   הקובץ `ios/App/App/App.entitlements` כבר מכיל את `aps-environment`.
4. **לא** מוסיפים Background Modes. התראות רגילות לא צריכות את זה.

## 4. להחיל את הטבלה החדשה ב-Supabase
הקובץ: `supabase/migrations/20261029000400_push_devices.sql` (טבלה `push_devices` + פונקציה
`register_push_device`). מחילים אותו כמו את שאר המיגרציות של ה-batch, **לפני** שלב 6.

## 5. ארבעת הסודות
ב-Supabase Dashboard -> Edge Functions -> **Secrets** (הכי פשוט, כי המפתח הוא כמה שורות), או בטרמינל:

```bash
supabase secrets set --project-ref qxhgmqxiomidmimpnjvs \
  APNS_KEY_P8="$(cat AuthKey_XXXXXXXXXX.p8)" \
  APNS_KEY_ID=XXXXXXXXXX \
  APNS_TEAM_ID=YYYYYYYYYY \
  APNS_ENV=sandbox
```

| סוד | מה שמים |
|---|---|
| `APNS_KEY_P8` | כל התוכן של קובץ ה-`.p8`, כולל שורת הפתיחה (BEGIN PRIVATE KEY) ושורת הסגירה (END PRIVATE KEY) |
| `APNS_KEY_ID` | ה-Key ID משלב 1.4 |
| `APNS_TEAM_ID` | ה-Team ID משלב 1.5 |
| `APNS_ENV` | `sandbox` כשהאפליקציה הותקנה מ-Xcode. `production` ל-TestFlight ול-App Store |

**חשוב על `APNS_ENV`:** אם הוא לא מתאים לגרסה שמותקנת, Apple עונה שהמכשיר לא מוכר, והשרת מוחק את
המכשיר מהרשימה. זה מתקן את עצמו: אחרי שמתקנים את הערך, המכשיר נרשם שוב בפעם הבאה שפותחים את
"המאמן שלי" או את ההודעות. כל עוד אחד הסודות חסר, השרת פשוט מדלג על אייפונים, והתראות הדפדפן ממשיכות כרגיל.

## 6. להעלות את הפונקציה
```bash
supabase functions deploy coach-push-send --project-ref qxhgmqxiomidmimpnjvs
```
(הקבצים החדשים `apns.ts` ו-`policy.ts` עולים איתה אוטומטית, הם באותה תיקייה.)

## 7. בדיקה באייפון אמיתי (5 שלבים)
סימולטור לא מקבל התראות אמיתיות מ-Apple, צריך מכשיר. לפני הבדיקה, ארבע שורות החיבור שבדוח
(`T-160-REPORT.md`, "Needs from others") צריכות להיות בקוד.

1. מתקינים מ-Xcode על אייפון (`APNS_ENV=sandbox`) ונכנסים כמתאמן שמחובר למאמן.
2. פותחים "המאמן שלי". מופיע הכרטיס "רוצים לדעת מיד כשהמאמן כותב לכם?" -> "הפעלת התראות" ->
   האייפון שואל -> Allow. ב-Supabase -> Table Editor -> `push_devices` מופיעה שורה אחת עם `ios`.
3. סוגרים את האפליקציה לגמרי (החלקה למעלה). ממכשיר אחר נכנסים כמאמן ושולחים למתאמן הודעה.
4. תוך כמה שניות מופיעה באייפון ההתראה "הודעה חדשה מהמאמן", **בלי** טקסט ההודעה.
   לחיצה עליה פותחת את השיחה עם המאמן.
5. באפליקציה: הגדרות -> התנתקות. השורה ב-`push_devices` נמחקת, והודעה נוספת מהמאמן כבר לא מגיעה.

אם משהו לא עובד: Supabase -> Edge Functions -> `coach-push-send` -> **Logs**, ושם שורה שמתחילה ב-`APNs:`.
- `403:InvalidProviderToken` = ה-Key ID, ה-Team ID או תוכן המפתח לא נכונים.
- `400:BadDeviceToken` = `APNS_ENV` לא מתאים לגרסה המותקנת.
- `400:DeviceTokenNotForTopic` = ה-App ID במפתח לא `com.sparkos.fitness`.
- אין שורת `APNs:` בכלל וגם אין שורה ב-`push_devices` = האייפון לא נרשם: לבדוק את שלבים 2 ו-3.

## טיוטה לסעיף במדיניות הפרטיות
> **התראות באייפון.** כדי להודיע לכם על הודעה חדשה גם כשהאפליקציה סגורה, אנחנו משתמשים בשירות
> ההתראות של Apple. Apple מקבלת מזהה מכשיר שהאייפון יוצר לצורך התראות, והודעה קצרה וקבועה, למשל
> "הודעה חדשה מהמאמן". תוכן ההודעות, השמות שלכם ושל המאמן ופרטי האימונים לא נשלחים ל-Apple. כדי
> שלחיצה על ההתראה תפתח את השיחה הנכונה, ההתראה כוללת גם מזהה פנימי של השיחה: רצף אקראי של אותיות
> ומספרים, לא שם. כשאתם מתנתקים מהחשבון, אנחנו מוחקים את מזהה המכשיר מהשרתים שלנו. אפשר לכבות
> התראות בכל רגע בהגדרות האייפון. אנחנו לא משתמשים ב-Firebase או בשירות ההתראות של Google.

המשפט האחרון נכון היום גם לאנדרואיד (בדקנו: אין Firebase בקובץ ההתקנה). לא כדאי לכתוב "לא משתמשים
בשום שירות של Google": אפליקציית האנדרואיד משתמשת בשירות המיקום של Google בזמן ריצה עם GPS.
