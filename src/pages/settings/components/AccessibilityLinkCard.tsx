import { ChevronLeft, Eye } from 'lucide-react';
import { Link } from 'react-router-dom';
import '../settings.css';

/** Direct /accessibility entry outside collapsed disclosures (IS 5568). */
export function AccessibilityLinkCard() {
  return (
    <Link to="/accessibility" className="settings-nav-card-link focus-ring">
      <span className="flex items-center gap-3 min-w-0">
        <span
          aria-hidden="true"
          className="size-8 rounded-[10px] flex items-center justify-center shrink-0"
          style={{
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            color: 'var(--fs-accent-text)',
          }}
        >
          <Eye size={16} aria-hidden="true" />
        </span>
        <span className="flex flex-col min-w-0">
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontWeight: 600,
              fontSize: 15,
              color: 'var(--fs-ink)',
            }}
          >
            הצהרת נגישות
          </span>
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-muted)',
            }}
          >
            התאמות נגישות, מקלדת ותקן ישראלי{' '}
            <span dir="ltr" className="kinetic-number">
              5568
            </span>
          </span>
        </span>
      </span>
      <ChevronLeft
        size={18}
        aria-hidden="true"
        className="ltr:rotate-180 shrink-0"
        style={{ color: 'var(--fs-muted)' }}
      />
    </Link>
  );
}
