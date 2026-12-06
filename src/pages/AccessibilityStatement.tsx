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
import { useCallback, useContext } from 'react';
import { useInRouterContext, useNavigate } from 'react-router-dom';
import DataContext from '../contexts/DataContext';
import { openA11yWidget } from '../services/a11yPrefs';

// ============================================================================
// SECTION HEADING STYLES (local — no external dependency needed)
// ============================================================================

const PAGE_SUBTITLE_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 500,
  color: 'var(--fs-muted)',
  margin: 0,
  lineHeight: 1.4,
};

const PAGE_TITLE_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontWeight: 600,
  fontSize: 26,
  lineHeight: 1.15,
  letterSpacing: '-0.01em',
  color: 'var(--fs-ink)',
  margin: '4px 0 0',
};

const SECTION_HEADING_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-display)',
  fontWeight: 700,
  fontSize: 16,
  letterSpacing: '-0.01em',
  color: 'var(--fs-ink)',
  margin: '0 0 10px' as const,
};

const BODY_TEXT_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 15,
  lineHeight: 1.7,
  color: 'var(--fs-ink)',
  margin: '0 0 8px',
};

const MUTED_TEXT_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 14,
  lineHeight: 1.6,
  color: 'var(--fs-muted)',
  margin: '0 0 6px',
};

const BACK_BUTTON_STYLE: React.CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  minHeight: 44,
  minWidth: 44,
  background: 'transparent',
  border: 'none',
  padding: '6px 0',
  marginBottom: 4,
  color: 'var(--fs-accent-text)',
  fontFamily: 'var(--font-body)',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
};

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
      className="focus-ring active:scale-[0.98]"
      style={BACK_BUTTON_STYLE}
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
      className="focus-ring active:scale-[0.98]"
      style={BACK_BUTTON_STYLE}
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
  const insideAppShell = useContext(DataContext) !== undefined;

  const content = (
    <article className="page-shell pt-6" aria-label="הצהרת נגישות">
      {/* ── Commitment ─────────────────────────────────────────────────── */}
      <section
        className="mb-6"
        style={{
          background: 'var(--fs-surface)',
          borderRadius: 'var(--radius-asymmetric)',
          padding: '20px',
        }}
      >
        <h2 style={SECTION_HEADING_STYLE}>מחויבות לנגישות</h2>
        <p style={BODY_TEXT_STYLE}>
          אנו ב-SparkOS Fitness מחויבים להנגשת האפליקציה לאנשים עם מוגבלויות, בהתאם לחוק שוויון
          זכויות לאנשים עם מוגבלות, התשנ״ח-1998, ולתקנות שוויון זכויות לאנשים עם מוגבלות (התאמות
          נגישות לשירות), התשע״ג-2013.
        </p>
        <p style={BODY_TEXT_STYLE}>
          אנו פועלים להתאמת האפליקציה לדרישות תקן ישראלי IS 5568, המעוגן ב-WCAG 2.0 ברמת AA. שיפור
          הנגישות הוא תהליך מתמשך, ואנו ממשיכים לפעול לשיפורו.
        </p>
      </section>

      {/* ── Scope & conformance level ─────────────────────────────────────── */}
      <section
        className="mb-6"
        style={{
          background: 'var(--fs-surface)',
          borderRadius: 'var(--radius-asymmetric)',
          padding: '20px',
        }}
      >
        <h2 style={SECTION_HEADING_STYLE}>תחולה ורמת התאמה</h2>
        <p style={BODY_TEXT_STYLE}>
          הצהרה זו חלה על אפליקציית SparkOS Fitness, לרבות גרסת ה-PWA והגרסאות לנייד.
        </p>
        <p style={BODY_TEXT_STYLE}>
          רמת ההתאמה היעד: תקן ישראלי IS 5568, המעוגן ב-WCAG 2.0 ברמה AA. נכון למועד עדכון זה בוצעו
          בדיקות אוטומטיות ובדיקות ניווט מקלדת במסכים המרכזיים; בדיקה ידנית מקיפה עם קוראי מסך בכלל
          המסכים עדיין בתהליך השלמה (ראו "מגבלות נגישות ידועות").
        </p>
        <p style={MUTED_TEXT_STYLE}>
          אם רכיב כלשהו אינו נגיש עבורכם, נשמח לסייע ולספק את המידע בדרך חלופית — ראו פרטי פנייה
          בהמשך.
        </p>
      </section>

      {/* ── Implemented accommodations ──────────────────────────────────── */}
      <section
        className="mb-6"
        style={{
          background: 'var(--fs-surface)',
          borderRadius: 'var(--radius-asymmetric)',
          padding: '20px',
        }}
      >
        <h2 style={SECTION_HEADING_STYLE}>אמצעי נגישות מיושמים</h2>
        <ul
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            lineHeight: 1.8,
            color: 'var(--fs-ink)',
            paddingInlineStart: '1.4em',
            margin: 0,
          }}
        >
          <li>ניווט באמצעות מקלדת בכל המסכים המרכזיים, כולל קישור דילוג לתוכן</li>
          <li>מבנה סמנטי ותוויות נגישות בעברית לכפתורים ולאלמנטים האינטראקטיביים</li>
          <li>
            יחס ניגודיות של 4.5:1 לפחות לטקסט הרגיל במסכים המרכזיים, בשתי ערכות הנושא. מרכיבים
            בודדים עדיין נבדקים ומטופלים — ראו "מגבלות נגישות ידועות".
          </li>
          <li>
            תמיכה בהעדפת הפחתת תנועה (
            <span dir="ltr" lang="en">
              prefers-reduced-motion
            </span>
            ), וכן מתג "הפחתת אנימציות" בהגדרות האפליקציה
          </li>
          <li>
            תפריט העדפות נגישות (קיצור מקלדת <kbd dir="ltr">Alt+A</kbd>) להתאמת תצוגה אישית בלבד:
            ניגודיות (גבוהה, היפוך צבעים, מונוכרום), הגדלת טקסט עד{' '}
            <span dir="ltr" className="kinetic-number">
              150%
            </span>
            , מרווח שורות, גופן קריא, הדגשת קישורים וכותרות ועצירת אנימציות — ללא שינוי מבנה התוכן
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
              dir="rtl"
            </span>
            ) בהתאם לתקן IS 5568
          </li>
        </ul>
      </section>

      {/* ── Known limitations ────────────────────────────────────────────── */}
      <section
        className="mb-6"
        style={{
          background: 'var(--fs-surface)',
          borderRadius: 'var(--radius-asymmetric)',
          padding: '20px',
        }}
      >
        <h2 style={SECTION_HEADING_STYLE}>מגבלות נגישות ידועות</h2>
        <p style={MUTED_TEXT_STYLE}>להלן מגבלות נגישות הידועות לנו ואנו עובדים לפתרונן:</p>
        <ul
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            lineHeight: 1.8,
            color: 'var(--fs-muted)',
            paddingInlineStart: '1.4em',
            margin: 0,
          }}
        >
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
      <section
        className="mb-6"
        aria-labelledby="a11y-coordinator-heading"
        style={{
          background: 'var(--fs-surface)',
          borderRadius: 'var(--radius-asymmetric)',
          padding: '20px',
        }}
      >
        <h2 id="a11y-coordinator-heading" style={SECTION_HEADING_STYLE}>
          פנייה בנושא נגישות ורכז נגישות
        </h2>
        <p style={BODY_TEXT_STYLE}>נתקלתם בבעיית נגישות או שיש לכם הצעה לשיפור? נשמח לשמוע.</p>

        {/* OWNER ACTION BEFORE PUBLISHING: Israeli accessibility regulations expect a
            NAMED coordinator with a direct phone number when applicable (25+ employees
            or public body). Replace the contact details below if required before launch. */}
        <p style={MUTED_TEXT_STYLE}>
          <strong style={{ color: 'var(--fs-ink)' }}>רכז נגישות:</strong> צוות הנגישות של SparkOS
          Fitness
        </p>
        <p style={MUTED_TEXT_STYLE}>
          <strong style={{ color: 'var(--fs-ink)' }}>דוא״ל לפניות נגישות:</strong>{' '}
          <a
            href="mailto:support@sparkos.fitness"
            dir="ltr"
            className="focus-ring inline-flex items-center"
            style={{
              minHeight: 44,
              color: 'var(--fs-link)',
              textDecoration: 'underline',
              fontFamily: 'var(--font-body)',
            }}
          >
            support@sparkos.fitness
          </a>
        </p>
        <p style={{ ...MUTED_TEXT_STYLE, marginTop: 8, fontSize: 13 }}>
          בהתאם לתקנות, פניות יטופלו תוך זמן סביר ולא יאוחר מ-
          <span dir="ltr" className="kinetic-number">
            60
          </span>{' '}
          ימים ממועד קבלת הפנייה.
        </p>

        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            onClick={openA11yWidget}
            aria-keyshortcuts="Alt+A"
            className="focus-ring inline-flex items-center gap-2 px-4 transition-ui active:scale-[0.98]"
            style={{
              minHeight: 44,
              minWidth: 44,
              borderRadius: 'var(--radius-full)',
              background: 'var(--btn-primary-bg)',
              color: 'var(--btn-primary-text)',
              border: '1px solid var(--fs-edge)',
              fontFamily: 'var(--font-body)',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            <Accessibility size={16} aria-hidden="true" />
            פתיחת תפריט העדפות נגישות (<span dir="ltr">Alt+A</span>)
          </button>
        </div>
      </section>

      {/* ── Last updated ─────────────────────────────────────────────────── */}
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          color: 'var(--fs-muted)',
          textAlign: 'center',
          paddingBottom: '8px',
        }}
      >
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
      className="min-h-screen min-h-[100dvh] ambient-mesh ambient-mesh-soft"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      lang="he"
    >
      {!insideAppShell && (
        <a href="#main-content" className="skip-link">
          דילוג לתוכן הראשי
        </a>
      )}

      {/* ── Sticky header ────────────────────────────────────────────────── */}
      <header
        style={{
          paddingTop: 'max(20px, env(safe-area-inset-top, 20px))',
          paddingInlineStart: 'max(20px, var(--safe-inline-start))',
          paddingInlineEnd: 'max(20px, var(--safe-inline-end))',
          paddingBottom: 16,
          position: 'sticky',
          top: 0,
          zIndex: 20,
          background: 'var(--fs-bg)',
          borderBottom: '2px solid var(--fs-accent)',
        }}
      >
        <StatementBackButton />
        <p style={PAGE_SUBTITLE_STYLE}>SparkOS Fitness</p>
        <h1 style={PAGE_TITLE_STYLE}>הצהרת נגישות</h1>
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
