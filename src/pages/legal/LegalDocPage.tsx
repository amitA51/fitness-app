// ============================================================================
// LEGAL DOC PAGE — shared renderer for terms / privacy / coach_terms
//
// Public, content-only page (reachable WITHOUT auth) so it satisfies the
// App Store / Play requirement that Terms + Privacy links are accessible from
// outside the login wall and from the store listing. Mirrors the page chrome
// of AccessibilityStatement.tsx.
//
// Design system: Fresh Steel / Obsidian (var(--fs-*) tokens only).
// ============================================================================

import { ArrowRight } from 'lucide-react';
import { use, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { LegalDoc } from '../../content/legal/legalDocs';
import DataContext from '../../contexts/DataContext';
import './legalPages.css';

interface LegalDocPageProps {
  doc: LegalDoc;
}

const SUPPORT_EMAIL = 'support@sparkos.fitness';

function LegalParagraph({ text }: { text: string }) {
  const emailIndex = text.indexOf(SUPPORT_EMAIL);
  if (emailIndex === -1) {
    return <p className="legal-body-text">{text}</p>;
  }
  const before = text.slice(0, emailIndex);
  const after = text.slice(emailIndex + SUPPORT_EMAIL.length);
  return (
    <p className="legal-body-text">
      {before}
      <a href={`mailto:${SUPPORT_EMAIL}`} dir="ltr" className="legal-inline-link focus-ring">
        {SUPPORT_EMAIL}
      </a>
      {after}
    </p>
  );
}

/**
 * Renders a single legal document. Self-contained: no DB/network dependency,
 * so it works for unauthenticated visitors and offline.
 */
export default function LegalDocPage({ doc }: LegalDocPageProps) {
  const navigate = useNavigate();
  const insideAppShell = use(DataContext) !== undefined;

  const handleBack = useCallback(() => {
    // Deep links from a store listing have no in-app history — fall back home.
    if (window.history.length > 1) navigate(-1);
    else navigate('/');
  }, [navigate]);

  const article = (
    <article className="page-shell pt-6" aria-label={doc.title}>
      {/* Draft banner — visible until a lawyer-approved version replaces this. */}
      {doc.isDraft && (
        <aside className="legal-draft-banner" aria-label="הערת טיוטה">
          <p className="legal-draft-text">
            טיוטה: המסמך טרם עבר אישור משפטי סופי ואינו מהווה ייעוץ משפטי.
          </p>
        </aside>
      )}

      {/* Version + effective date — numbers/dates render LTR inside RTL. */}
      <p className="legal-meta-line">
        גרסה{' '}
        <span dir="ltr" className="kinetic-number">
          {doc.version}
        </span>{' '}
        · בתוקף מ-
        <span dir="ltr" className="kinetic-number">
          {doc.effectiveDate}
        </span>
      </p>

      {doc.sections.map((section) => (
        <section key={`${doc.docType}-${section.heading}`} className="legal-card">
          <h2 className="legal-section-heading">{section.heading}</h2>
          {section.body?.map((para) => (
            <LegalParagraph key={para} text={para} />
          ))}
          {section.bullets && (
            <ul className={`legal-list${section.body?.length ? ' legal-list--spaced' : ''}`}>
              {section.bullets.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
        </section>
      ))}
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
          <button
            type="button"
            onClick={handleBack}
            className="legal-back-btn focus-ring"
            aria-label="חזרה"
          >
            <ArrowRight size={18} aria-hidden="true" className="ltr:rotate-180" />
            חזרה
          </button>
          <p className="legal-page-subtitle">{doc.subtitle}</p>
          <h1 className="legal-page-title">{doc.title}</h1>
        </div>
      </header>

      {/* ── Main content ─────────────────────────────────────────────────── */}
      {insideAppShell ? (
        <div>{article}</div>
      ) : (
        <main id="main-content" tabIndex={-1}>
          {article}
        </main>
      )}
    </div>
  );
}
