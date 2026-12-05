# SparkOS Fitness — Upgrade Roadmap & Next-Session Backlog

> עודכן: 2026-12-04.
> מסמך זה מרכז את השדרוגים שבוצעו אוטונומית ואת כל הסעיפים שנשמרו להמשך (כאלה שדורשים החלטה/גישה של עמית או סבב פיתוח נוסף).

---

## בוצע בסבב הנוכחי (2026-12-04)

- [x] **דחיפת כל 20 הקומיטים המקומיים** (`23c6189..e28be50`) ל-`origin/master`.
- [x] **הקשחת `record_consent` בצד השרת:**
  - מיגרציה חדשה `supabase/migrations/20261204000000_record_consent_server_minor.sql` — מתעלמת מ-`_is_minor` ו-`_guardian_ack` מהלקוח וגוזרת אותם אך ורק מ-`public.user_age_verification`, כולל תיקון קריאת כותרת `user-agent` עם מקף מ-PostgREST.
  - בדיקת pgTAP מלאה: `supabase/tests/20261204000000_record_consent_server_minor_test.sql`.
- [x] **שדרוג מסך התזונה (`Nutrition.tsx` + `AddMealModal.tsx`):**
  - פריסת Desktop דו-טורית (`page-shell--wide`, טור סטיקי לקלוריות/מאקרו/מים + CTA מובנה לדסקטופ במקום FAB צף של מובייל).
  - **תיעוד ארוחה חופשי בעברית עם AI (`AiMealParser.tsx` + `src/services/ai/mealParser.ts`):** פירוק טקסט חופשי ל-`FoodItem[]` מאומת וחסום-טווחים, עם אישור פרטיות חד-פעמי (Apple 5.1.2(i), מפתח `ai_share_consent_nutrition_v1` רשום גם ב-`userScopedLocalData.ts`) ו-`AiAnswerFooter` לדיווח (מדיניות Play).
- [x] **שדרוג Desktop + פירוק קבצי ענק:**
  - `MyCoach.tsx` פוצל (`src/pages/coach/CheckInForm.tsx`, ירידה מ-1,155 ל-~780 שורות) וקיבל פריסת Desktop דו-טורית.
  - `ProgramBuilder.tsx` פוצל (`src/pages/coach/programBuilderUtils.ts`) וקיבל גריד ימים דו-טורי בדסקטופ בתוך ה-Sheet הרחב.
  - `PaywallScreen.tsx` קיבל עטיפת `page-shell page-shell--reading` לדסקטופ.
- [x] **הסרה מלאה של GSAP + ניקיון תלויות ו-Git:**
  - כל 8 אתרי האנימציה (`gsapSparks`, `useNumberSnap`, `MacroStrip`, `WaterTracker`, `GradientSparkline`, `GlowAreaChart`, `SlideToComplete`, `WorkoutSummary`, `BottomNav`) הומרו ל-WAAPI / CSS / rAF ללא תלות ב-GSAP; צ׳אנק ה-72kB של GSAP נעלם מה-build.
  - `gsap` ו-`@gsap/react` הוסרו מ-`package.json` ו-`package-lock.json`; `@testing-library/dom` הועבר ל-`devDependencies`.
  - `graphify-out/graph.json` (24.66 MB) הוסר ממעקב Git והוכנס ל-`.gitignore` (נשאר מקומית לשימוש Graphify).
- [x] **בדיקות E2E, ייצוב טסטים והעלאת רצפת כיסוי (CI):**
  - תוקן `e2e/smoke.spec.ts` ל-Desktop Chrome (התאמה לכותרת `DesktopShowcase` החדשה) ו-`e2e/onboarding-qa.spec.ts` (`exact: true`).
  - תוקן `playwright.config.ts` להחריג ב-`CI=true` סקריפטי צילום ידניים ו-`*-walk.spec.ts` (שמצפים לשרתי dev נפרדים בפורטים 3153/3162).
  - הופעלו מסלולי ה-guest ב-`e2e/journeys/workout-start-save-summary.spec.ts` ו-`e2e/journeys/paywall-entitlement.spec.ts` — שער ה-CI המלא (`CI=true npm run test:e2e`) עבר **28/28** ב-Desktop + Mobile Chrome.
  - יציבות `onboardingFlow.completion.test.tsx` תחת מדידת v8 (הארכת timeout ל-15s לשלבי `userEvent` ארוכים) — כל **339 קבצי הבדיקה / 3,318 בדיקות** עברו.
  - רצפת הכיסוי ב-`vitest.config.ts` הוקפצה מ-`20/63/37/20` ל-`68/75/63/68` (מול מדידה בפועל של `70.7% / 77.21% / 64.95% / 70.7%`).

---

## ממתין לך (דורש גישה לחשבונות / סודות / החלטות עסקיות ומשפטיות)

### 1. Supabase פרודקשן (דחוף — 5 דקות)
- [ ] להריץ ב-SQL Editor של Supabase (`qxhgmqxiomidmimpnjvs`) את `supabase/migrations/20261022000000_prune_cron_and_net_logs.sql` כדי למנוע ניפוח חוזר של יומני `cron`/`net`.
- [ ] להחיל בפרודקשן את המיגרציה החדשה `supabase/migrations/20261204000000_record_consent_server_minor.sql`.
- [ ] ב-Supabase → Authentication → URL Configuration → Redirect URLs: להוסיף `com.sparkos.fitness://**`.
- [ ] ב-Supabase → Edge Functions → Secrets → `ALLOWED_ORIGIN`: להוסיף `,capacitor://localhost,https://localhost`.
- [ ] בדיקת Strava מקצה לקצה מול שעון אמיתי (הגדרות → Strava → חיבור → אימות הופעה ב-`/cardio`).

### 2. חנויות (Google Play + App Store) ונגישות חוקית (IS 5568)
- [ ] ב-[AccessibilityStatement.tsx](../src/pages/AccessibilityStatement.tsx): להחליף את `"צוות SparkOS Fitness"` בשם מלא + תפקיד של אחראי/ת נגישות, ולעדכן כתובת דוא״ל רשמית.
- [ ] לעדכן מדיניות פרטיות (מיקום מדויק לריצות + ספק AI + כתובת מייל), להפוך `isDraft: false` לאחר אישור עו״ד, ולפרסם URL נגיש למחיקת חשבון ולמדיניות.
- [ ] חשבון Google Play ($25) + יצירת Release Keystore + גיוס 12 בודקים ל-14 ימים (`docs/STORE-LAUNCH.md`).
- [ ] חשבון Apple Developer ($99/שנה) + Codemagic + Sign in with Apple (`.p8` + הרחבת `account-delete` לביטול טוקן Apple לפני הדלקת `VITE_APPLE_SIGN_IN=true`).

### 3. ניטור, תשלומים ו-i18n
- [ ] הגדרת `VITE_SENTRY_DSN` + חיבור העלאת source maps (`sourcemaps/`) אוטומטית ב-CI/Netlify.
- [ ] החלטה עסקית/משפטית על ספק תשלומים (למשל Paddle כ-Merchant of Record), תמחור, והדלקת `VITE_BILLING_LIVE=true` רק אחרי בדיקת sandbox מלאה (`DEPLOY-TODO.md` שלב 4).
- [ ] החלטה אם משקיעים ב-i18n מלא לאנגלית (`docs/i18n-adoption.md` — כיום 298 קבצים עם עברית קשיחה).

---

## סבב פיתוח הבא (משימות קוד שאפשר להמשיך עליהן אוטונומית בפעם הבאה)

- [ ] **סריקת ברקוד ב-iOS Safari:** הוספת fallback מבוסס מצלמה (`@zxing/browser` או WASM) בתוך `BarcodeScanner.tsx` כך שמשתמשי iPhone לא ייפלו להקלדת ברקוד ידנית.
- [ ] **פירוק קבצי הענק הנותרים (>1,000 שורות) + צמצום inline `style={{}}`:**
  - `src/components/workout/components/ExerciseDisplay.tsx` (1,472 שורות)
  - `src/components/workout/ExerciseTutorial.tsx` (1,107 שורות)
  - `src/components/workout/history/WorkoutHistory.tsx` (1,104 שורות)
  - `src/components/workout/WorkoutSummary.tsx` (1,066 שורות)
  - `src/components/workout/states/PreWorkoutScreen.tsx` (1,027 שורות)
  - `src/components/workout/ActiveWorkoutNew.tsx` (987 שורות)
  - `src/components/workout/overlays/NumpadOverlay.tsx` (937 שורות)
- [ ] **שדרוג `ProgramBuilder` למאמנים בדסקטופ:** הוספת פאנל חיפוש ספריית תרגילים בלחיצה אחת + Drag & Drop בין תרגילים/ימים.
- [ ] **שיפור ייצוא נתונים (DSAR מלא):** הרחבת `exportService.ts` לכלול נתוני ענן (פרופיל, צ׳ק-אינים, הודעות, קהילה) ולא רק IndexedDB/localStorage.
- [ ] **מדיניות Retention ל-Tombstones** + בדיקת E2E דו-מכשירית מול סביבת Supabase ייעודית (ושחרור `e2e/journeys/auth-cloud-sync.spec.ts` מ-`test.fixme`).
- [ ] **אמינות ספק AI (`supabase/functions/ai-chat`):** הוספת fallback אוטומטי לספק משני או streaming כדי להקטין תלות בשער בודד (`poloai.top`) ולשפר זמן תגובה מורגש.
