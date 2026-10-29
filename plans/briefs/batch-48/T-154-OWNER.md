# T-154 — מה נשאר לך לעשות כדי שייבוא מהשעון יעבוד בחנויות

הקוד מוכן: באנדרואיד הוא קורא מ-Health Connect, באייפון מ-Apple Health. כדי שזה יעבור את החנויות צריך ארבעה דברים
שרק בעל החשבון יכול לעשות. בלי סעיף 1 גוגל לא תאשר אפילו בדיקה סגורה.

מה האפליקציה קוראת (ורק קוראת, אף פעם לא כותבת):

| נתון | Health Connect (הרשאה באנדרואיד) | Apple Health | למה |
|---|---|---|---|
| אימונים | `READ_EXERCISE` | Workouts | להכניס את האימון מהשעון ליומן |
| דופק | `READ_HEART_RATE` | Heart Rate | דופק ממוצע ומקסימלי של האימון |
| משקל | `READ_WEIGHT` | Body Mass | השקילה האחרונה נכנסת כשקילה |
| מרחק | `READ_DISTANCE` | (חלק מהאימון) | מרחק האימון. באנדרואיד הוא נשמר בנפרד מהאימון |
| קלוריות פעילות | `READ_ACTIVE_CALORIES_BURNED` | (חלק מהאימון) | הקלוריות של האימון. כנ"ל |

לא מבוקשות: היסטוריה מעבר ל-30 יום (`READ_HEALTH_DATA_HISTORY`), קריאה ברקע (`READ_HEALTH_DATA_IN_BACKGROUND`),
שינה, צעדים, וכל הרשאת כתיבה. הוצאתי מהאפליקציה גם את ההרשאות שהתוסף מצהיר עליהן מעצמו, כדי שלא תצטרך להצדיק אותן.

---

## 1. Google Play — הצהרת אפליקציות בריאות (Health apps declaration)

חובה לכל אפליקציה שמשתמשת ב-Health Connect, **כולל בדיקה סגורה**. בלי זה ההעלאה נחסמת.

איפה: Play Console ← האפליקציה ← **Policy and programs ← App content** ← **Health apps** (או Health Connect).
הניסוח המדויק בטופס משתנה מדי פעם; התשובות למטה הן מה שצריך להגיד, לא הטקסט המדויק של הכפתורים.

**תכונות הבריאות של האפליקציה:** כושר ופעילות גופנית — מעקב אימונים (Activity and fitness / workout tracking).
אם יש גם בחירה של "ניהול משקל" — לסמן, כי המשקל נקרא.

**לכל הרשאה, הצדקה (אפשר להעתיק, באנגלית כי הטופס באנגלית):**

- **Exercise (read):** "Imports the user's workouts from their watch (type, start time, duration) into the in-app
  training log, so the user and the coach they connected see every workout in one place."
- **Heart rate (read):** "Shows the average and maximum heart rate of each imported workout in the training log."
- **Weight (read):** "Adds the user's latest weigh-in from their smart scale to the in-app body-weight log, which
  the app uses for progress tracking and calorie estimates."
- **Distance (read):** "Health Connect stores a workout's distance as separate records; the app sums them over
  each imported workout to show its distance and pace."
- **Active calories burned (read):** "Same as distance: the calories of each imported workout, shown in the
  training log instead of the app's own estimate."

**שאלות נוספות שבדרך כלל מופיעות:**
- גישה ברקע: **לא**. הקריאה קורית רק כשהאפליקציה פתוחה.
- היסטוריה מעבר ל-30 יום: **לא**.
- האם הנתונים משמשים לפרסום / נמכרים / מועברים לצד שלישי: **לא**.
- מסך מדיניות הפרטיות בתוך האפליקציה: **יש**. Health Connect פותח אותו מהכפתור "מדיניות פרטיות" שבמסך ההרשאות
  (`android/app/src/main/assets/health-privacy.html`).
- קישור למדיניות פרטיות: https://fitness-app-amit.netlify.app/legal/privacy — **אחרי שתוסיף לה את הפסקה מסעיף 3.**

**טופס Data safety (באותו מקום, App content ← Data safety):** לעדכן, אם עוד לא מסומן:
- Health and fitness ← **Fitness info** (אימונים, מרחק, קלוריות) ו-**Health info** (דופק, משקל).
- Collected: כן. Shared: לא (מאמן שהמשתמש חיבר הוא חלק מהשירות שהמשתמש בחר, לא "צד שלישי").
- מטרה: App functionality. אופציונלי: כן (המשתמש מחליט אם לחבר). מוצפן בהעברה: כן. אפשר לבקש מחיקה: כן.

---

## 2. App Store — HealthKit ותוויות פרטיות

**הפעלת HealthKit (לפני build חתום):**
1. developer.apple.com ← Identifiers ← `com.sparkos.fitness` ← לסמן **HealthKit** (בלי Clinical Health Records,
   בלי Background Delivery). לשמור וליצור מחדש את ה-provisioning profile.
2. Xcode ← App target ← Signing & Capabilities ← **+ HealthKit**. או לחבר את
   `ios/App/App/App.entitlements` (כבר כולל HealthKit ו-Associated Domains) דרך
   `CODE_SIGN_ENTITLEMENTS = App/App.entitlements` בשתי התצורות. בלי ה-App ID מסעיף 1 החתימה תיכשל.
3. הטקסטים שאפל מציגה בבקשת ההרשאה כבר ב-`Info.plist` בעברית.

**App Store Connect ← App Privacy — להוסיף:**
- **Health & Fitness ← Health** (דופק, משקל) ו-**Health & Fitness ← Fitness** (אימונים).
- לכל אחד: Linked to the user = כן. Used for tracking = **לא**. Purpose = **App Functionality**.

**כללי App Review לנתוני HealthKit (סעיף 5.1.3), שכדאי לדעת:**
- אסור להשתמש בהם לפרסום או לשיווק, ואסור למכור אותם. אנחנו לא עושים את זה.
- אסור לשמור אותם ב-iCloud. אנחנו שומרים במכשיר וב-Supabase, לא ב-iCloud.
- צריך לציין במדיניות הפרטיות איך משתמשים בהם (סעיף 3).
- **נקודה לשים לב:** מאמן שהמשתמש חיבר רואה את האימונים, כולל אלה שיובאו מ-Apple Health. זה שיתוף שהמשתמש
  בחר בו במפורש, ולכן לדעתי מותר, אבל אם הסוקר שואל, זו התשובה: "the user explicitly connects a coach, and the
  coach sees that user's training log; nothing is shared with anyone the user did not choose."

---

## 3. פסקה למדיניות הפרטיות (טיוטה, לבדוק לפני פרסום)

להוסיף לעמוד https://fitness-app-amit.netlify.app/legal/privacy (קובץ `src/pages/legal/PrivacyPage.tsx`),
כסעיף נפרד:

> **נתוני בריאות מ-Apple Health ו-Health Connect**
>
> אם תבחרו לחבר את Apple Health (באייפון) או את Health Connect (באנדרואיד), האפליקציה תקרא משם רק את הנתונים
> האלה: אימונים (סוג, שעת התחלה, משך, מרחק וקלוריות), הדופק בזמן האימונים (ממוצע ומקסימום) ומשקל הגוף האחרון.
> האפליקציה לא כותבת שום נתון ל-Apple Health או ל-Health Connect.
>
> הנתונים משמשים רק כדי להציג לכם את האימונים והשקילות ביומן האימונים, ולחשב מהם סיכומים והתקדמות. הם נשמרים
> במכשיר שלכם, ואם התחברתם לחשבון, גם בחשבון שלכם בשרתי האפליקציה. מאמן שבחרתם לחבר לחשבון רואה אותם כמו כל אימון
> אחר שלכם.
>
> איננו מוכרים את הנתונים האלה, איננו משתמשים בהם לפרסום או לשיווק, ואיננו מעבירים אותם לצד שלישי. הם לא נשמרים
> ב-iCloud.
>
> אפשר להפסיק את הייבוא בכל רגע בהגדרות האפליקציה. את ההרשאה עצמה מבטלים בהגדרות של Apple Health או של
> Health Connect בטלפון. "מחיקת נתוני האימון" בהגדרות מוחקת מהמכשיר ומהענן גם את מה שיובא.

אותו תוכן, בקיצור, כבר נמצא במסך ש-Health Connect פותח (`android/app/src/main/assets/health-privacy.html`).
אם משנים כאן, לשנות גם שם.

---

## 4. בדיקה בטלפון אמיתי (לא נעשתה — אין לי טלפון)

1. אנדרואיד 14 ומעלה (Health Connect מובנה), או 8–13 עם האפליקציה Health Connect מ-Google Play.
2. להתקין APK, להיכנס להגדרות ← "Health Connect" ← להדליק את המתג. צריך להופיע מסך ההרשאות של Health Connect עם
   חמש ההרשאות בלבד. ללחוץ שם על "מדיניות פרטיות" ולוודא שהעמוד בעברית נפתח.
3. לאשר. אמורה להופיע הודעה "נכנסו N אימונים" ואימוני האירובי מ-30 הימים האחרונים ביומן. אימוני כוח לא נכנסים.
4. ללחוץ "ייבוא עכשיו" שוב: "אין אימונים חדשים". אימון שנכנס גם מ-Strava לא אמור להופיע פעמיים.
5. באייפון: אותו דבר עם Apple Health (אחרי סעיף 2).
