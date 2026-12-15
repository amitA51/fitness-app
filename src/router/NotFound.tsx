import { Unlink } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

export function NotFound() {
  const navigate = useNavigate();
  return (
    <div
      dir="rtl"
      lang="he"
      role="alert"
      className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center gap-5 px-5 py-6 text-center bg-[var(--fs-bg)] text-[var(--fs-ink)]"
    >
      <Unlink size={56} strokeWidth={1.5} aria-hidden="true" className="text-[var(--fs-muted)]" />
      <div className="max-w-[320px]">
        <h1
          className="m-0 text-2xl font-semibold text-[var(--fs-ink)]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          הקישור לא נמצא או פג תוקפו
        </h1>
        <p
          className="mt-2.5 mb-0 text-[15px] leading-relaxed text-[var(--fs-muted)]"
          style={{ fontFamily: 'var(--font-body)' }}
        >
          ייתכן שהדף הוסר, השתנה, או שהקישור ששותף אתכם אינו תקין יותר.
        </p>
      </div>
      <button
        type="button"
        onClick={() => navigate('/')}
        className="start-workout-btn focus-ring min-h-[48px] px-7 whitespace-nowrap active:scale-[0.98]"
      >
        חזרה לבית
      </button>
    </div>
  );
}
