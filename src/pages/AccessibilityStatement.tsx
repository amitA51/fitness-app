// ============================================================================
// ACCESSIBILITY STATEMENT PAGE — הצהרת נגישות
//
// Mandatory Israeli accessibility statement (Hatzaharat Negishot) per IS 5568
// (anchored to WCAG 2.0 AA) and the Equal Rights for Persons with Disabilities
// (Service Accessibility Accommodations) Regulations, 2013.
//
// Design system: Fresh Steel / Obsidian (see DESIGN.md + src/styles/tokens.css)
// ============================================================================

import { Accessibility, ArrowRight } from 'lucide-react';
import { use, useCallback } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import DataContext from '../contexts/DataContext';
import { openA11yWidget } from '../services/a11yPrefs';
import './legal/legalPages.css';

function RouterBackButton() {
  const navigate = useNavigate();
  const handleBack = useCallback(() => {
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  }, [navigate]);

  return (
    <button
      type="button"
      onClick={handleBack}
      className="legal-back-btn focus-ring"
      aria-label="חזרה"
    >
      <ArrowRight size={18} aria-hidden="true" className="ltr:rotate-180" />
      חזרה
    </button>
  );
}

function StandaloneBackButton() {
  const handleBack = useCallback(() => {
    if (window.history.length > 1) window.history.back();
    else window.location.assign('/');
  }, []);

  return (
    <button
      type="button"
      onClick={handleBack}
      className="legal-back-btn focus-ring"
      aria-label="חזרה"
    >
      <ArrowRight size={18} aria-hidden="true" className="ltr:rotate-180" />
      חזרה
    </button>
  );
}

function StatementBackButton() {
  const inRouter = useInRouterContext();
  return inRouter ? <RouterBackButton /> : <StandaloneBackButton />;
}

// ============================================================================
// COMPONENT
// ============================================================================

export default function AccessibilityStatement() {
  // AppShell already provides a top-level .skip-link and <main id="main-content">.
  // Standalone/unauthenticated visits render their own landmark & skip-link.
  const insideAppShell = use(DataContext) !== undefined;

  const content = (
    <article className="page-shell pt-6" aria-label="הצהרת נגישות">
      {/* ── Commitment ─────────────────────────────────────────────────── */}
      <section className="legal-card">
        <h2 className="legal-section-heading">מחויבות לנגישות</h2>
        <p className="legal-body-text">
          אנו ב-SparkOS Fitness מחויבים להנגשת האפליקציה לאנשים עם מוגבלויות, בהתאם לחוק שוויון
          זכויות לאנשים עם מוגבלות, התשנ״ח-1998, ולתקנות שוויון זכויות לאנשים עם מוגבלות (התאמות
          נגישות לשירות), התשע״ג-2013.
        </p>
        <p className="legal-body-text">
          אנו פועלים להתאמת האפליקציה לדרישות תקן ישראלי IS 5568, המעוגן ב-WCAG 2.0 ברמת AA. שיפור
          הנגישות הוא תהליך מתמשך, ואנו ממשיכים לפעול לשיפורו.
        </p>
      </section>

      {/* ── Scope & conformance level ─────────────────────────────────────── */}
      <section className="legal-card">
        <h2 className="legal-section-heading">תחולה ורמת התאמה</h2>
        <p className="legal-body-text">
          הצהרה זו חלה על אפליקציית SparkOS Fitness, לרבות גרסת ה-PWA והגרסאות לנייד.
        </p>
        <p className="legal-body-text">
          רמת ההתאמה היעד: תקן ישראלי IS 5568, המעוגן ב-WCAG 2.0 ברמה AA. נכון למועד עדכון זה בוצעו
          בדיקות אוטומטיות ובדיקות ניווט מקלדת במסכים המרכזיים; בדיקה ידנית מקיפה עם קוראי מסך בכלל
          המסכים עדיין בתהליך השלמה (ראו &quot;מגבלות נגישות ידועות&quot;).
        </p>
        <p className="legal-muted-text">
          אם רכיב כלשהו אינו נגיש עבורכם, נשמח לסייע ולספק את המידע בדרך חלופית. ראו פרטי פנייה
          בהמשך.
        </p>
      </section>

      {/* ── Implemented accommodations ──────────────────────────────────── */}
      <section className="legal-card">
        <h2 className="legal-section-heading">אמצעי נגישות מיושמים</h2>
        <ul className="legal-list">
          <li>ניווט באמצעות מקלדת בכל המסכים המרכזיים, כולל קישור דילוג לתוכן</li>
          <li>מבנה סמנטי ותוויות נגישות בעברית לכפתורים ולאלמנטים האינטראקטיביים</li>
          <li>
            יחס ניגודיות של 4.5:1 לפחות לטקסט הרגיל במסכים המרכזיים, בשתי ערכות הנושא. מרכיבים
            בודדים עדיין נבדקים ומטופלים, ראו &quot;מגבלות נגישות ידועות&quot;.
          </li>
          <li>
            תמיכה בהעדפת הפחתת תנועה (
            <span dir="ltr" lang="en">
              prefers-reduced-motion
            </span>
            ), וכן מתג &quot;הפחתת אנימציות&quot; בהגדרות האפליקציה
          </li>
          <li>
            תפריט העדפות נגישות (קיצור מקלדת <kbd dir="ltr">Alt+A</kbd>) להתאמת תצוגה אישית בלבד:
            ניגודיות (גבוהה, היפוך צבעים, מונוכרום), הגדלת טקסט עד{' '}
            <span dir="ltr" className="kinetic-number">
              150%
            </span>
            , מרווח שורות, גופן קריא, הדגשת קישורים וכותרות ועצירת אנימציות, ללא שינוי מבנה התוכן
          </li>
          <li>
            מבנה כותרות היררכי (
            <span dir="ltr" lang="en">
              h1 → h2 → h3
            </span>
            ) בדפי התוכן והמסכים המרכזיים
          </li>
          <li>
            תמיכה בכיוון טקסט מימין לשמאל (
            <span dir="ltr" lang="en">
              dir=&quot;rtl&quot;
            </span>
            ) בהתאם לתקן IS 5568
          </li>
        </ul>
      </section>

      {/* ── Known limitations ────────────────────────────────────────────── */}
      <section className="legal-card">
        <h2 className="legal-section-heading">מגבלות נגישות ידועות</h2>
        <p className="legal-muted-text">להלן מגבלות נגישות הידועות לנו ואנו עובדים לפתרונן:</p>
        <ul className="legal-list legal-list--muted">
          <li>
            תרשימים וגרפים מסוימים מציגים תיאור מקוצר בלבד; אנו משלימים חלופה טקסטואלית מלאה
            לנתונים.
          </li>
          <li>
            טרם הושלמה בדיקה ידנית מקיפה עם קוראי מסך (NVDA, JAWS, VoiceOver, TalkBack) בכל המסכים.
            תמיכה סמנטית קיימת, אך אנו לא מצהירים על התאמה מלאה עד להשלמת הבדיקה.
          </li>
          <li>
            חלק מהמסכים המשניים כוללים אזורי לחיצה קטנים מ־44×44 פיקסלים. המסכים המרכזיים תוקנו,
            והשאר בטיפול.
          </li>
          <li>
            בדיקת נגישות אוטומטית (axe) מורצת בתהליך הבנייה על הדפים הציבוריים בלבד; המסכים שמאחורי
            ההתחברות עדיין נבדקים ידנית.
          </li>
        </ul>
      </section>

      {/* ── Contact / Accessibility coordinator ─────────────────────────── */}
      <section className="legal-card" aria-labelledby="a11y-coordinator-heading">
        <h2 id="a11y-coordinator-heading" className="legal-section-heading">
          פנייה בנושא נגישות ורכז נגישות
        </h2>
        <p className="legal-body-text">נתקלתם בבעיית נגישות או שיש לכם הצעה לשיפור? נשמח לשמוע.</p>

        {/* OWNER ACTION BEFORE PUBLISHING: Israeli accessibility regulations expect a
            NAMED coordinator with a direct phone number when applicable (25+ employees
            or public body). Replace the contact details below if required before launch. */}
        <p className="legal-muted-text">
          <strong className="text-[var(--fs-ink)]">רכז נגישות:</strong> צוות הנגישות של SparkOS
          Fitness
        </p>
        <p className="legal-muted-text">
          <strong className="text-[var(--fs-ink)]">דוא״ל לפניות נגישות:</strong>{' '}
          <a
            href="mailto:support@sparkos.fitness"
            dir="ltr"
            className="legal-contact-link focus-ring"
          >
            support@sparkos.fitness
          </a>
        </p>
        <p className="legal-muted-text legal-muted-text--compact">
          בהתאם לתקנות, פניות יטופלו תוך זמן סביר ולא יאוחר מ-
          <span dir="ltr" className="kinetic-number">
            60
          </span>{' '}
          ימים ממועד קבלת הפנייה.
        </p>

        <div className="mt-3.5">
          <button
            type="button"
            onClick={openA11yWidget}
            aria-keyshortcuts="Alt+A"
            className="legal-cta-btn focus-ring"
          >
            <Accessibility size={16} aria-hidden="true" />
            פתיחת תפריט העדפות נגישות (<span dir="ltr">Alt+A</span>)
          </button>
        </div>
      </section>

      {/* ── Last updated ─────────────────────────────────────────────────── */}
      <p className="legal-footer-version">
        גרסה{' '}
        <span dir="ltr" className="kinetic-number">
          1.3
        </span>{' '}
        · תאריך עדכון אחרון: דצמבר 2026
      </p>
    </article>
  );

  return (
    // The wash stays FULL-BLEED: capping the element that paints the
    // background/ambient mesh would shrink it to a 480px strip down the middle
    // of a wide screen. The cap belongs on the content column below.
    <div
      className="legal-page-root min-h-screen min-h-[100dvh] ambient-mesh ambient-mesh-soft"
      dir="rtl"
      lang="he"
    >
      {!insideAppShell && (
        <a href="#main-content" className="skip-link">
          דילוג לתוכן הראשי
        </a>
      )}

      {/* ── Sticky header ────────────────────────────────────────────────── */}
      <header className="legal-page-header">
        <div className="legal-page-header-inner">
          <StatementBackButton />
          <p className="legal-page-subtitle">SparkOS Fitness</p>
          <h1 className="legal-page-title">הצהרת נגישות</h1>
        </div>
      </header>

      {/* ── Main content ─────────────────────────────────────────────────── */}
      {insideAppShell ? (
        <div>{content}</div>
      ) : (
        <main id="main-content" tabIndex={-1}>
          {content}
        </main>
      )}
    </div>
  );
}
