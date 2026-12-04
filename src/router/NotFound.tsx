import { Unlink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <div
      dir="rtl"
      lang="he"
      role="alert"
      className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center text-center"
      style={{ background: 'var(--fs-bg)', padding: '24px 20px', gap: 20 }}
    >
      <Unlink size={56} strokeWidth={1.5} aria-hidden="true" style={{ color: 'var(--fs-muted)' }} />
      <div style={{ maxWidth: 320 }}>
        <h1
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 600,
            fontSize: 24,
            letterSpacing: '-0.01em',
            color: 'var(--fs-ink)',
            margin: 0,
          }}
        >
          הקישור לא נמצא או פג תוקפו
        </h1>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 15,
            lineHeight: 1.6,
            color: 'var(--fs-muted)',
            margin: '10px 0 0',
          }}
        >
          ייתכן שהדף הוסר, השתנה, או שהקישור ששותף אתכם אינו תקין יותר.
        </p>
      </div>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="start-workout-btn active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-2"
        style={{ minHeight: 48, paddingInline: 28 }}
      >
        חזרה לבית
      </button>
    </div>
  );
}
