import { m } from 'framer-motion';
import { AlertTriangle } from 'lucide-react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';

export function LoadingState() {
  const reduced = useReducedMotion();

  return (
    <div
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      role="status"
      aria-busy="true"
      aria-label="טוען תבניות אימון"
    >
      <div className="page-shell page-shell--wide pt-6">
        {/* Header skeleton */}
        <div className="flex items-center justify-between mb-6">
          <div className="space-y-2">
            <div className="w-24 h-3.5 rounded-full skeleton-shimmer" />
            <div className="w-36 h-8 rounded-xl skeleton-shimmer" />
          </div>
          <div className="w-28 h-11 rounded-full skeleton-shimmer" />
        </div>

        {/* Filter chips skeleton */}
        <div className="flex gap-2 mb-6 overflow-hidden">
          {[64, 58, 70, 76, 62].map((w, idx) => (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton chips
              key={idx}
              className="h-11 rounded-full skeleton-shimmer shrink-0"
              style={{ width: w }}
            />
          ))}
        </div>

        {/* Cards grid matching TemplateList */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 lg:gap-4">
          {[1, 2, 3].map((i) => (
            <m.div
              key={i}
              initial={reduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={reduced ? { duration: 0 } : { delay: i * 0.06, duration: 0.2 }}
              className="card p-5 flex flex-col justify-between gap-4"
              style={{ minHeight: 204 }}
            >
              <div className="space-y-2.5">
                <div className="w-20 h-3.5 rounded-full skeleton-shimmer" />
                <div className="w-40 h-6 rounded-lg skeleton-shimmer" />
                <div className="w-32 h-3.5 rounded-lg skeleton-shimmer" />
              </div>
              <div className="w-full h-12 rounded-full skeleton-shimmer" />
            </m.div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const reduced = useReducedMotion();

  return (
    <div
      className="min-h-screen min-h-[100dvh] flex flex-col items-center justify-center px-6 text-center"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      role="alert"
    >
      <m.div
        initial={reduced ? false : { opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={reduced ? { duration: 0 } : { duration: 0.2 }}
        className="w-16 h-16 rounded-full flex items-center justify-center mb-5"
        style={{
          background: 'var(--color-error-muted)',
          color: 'var(--color-error-fg)',
        }}
      >
        <AlertTriangle size={28} aria-hidden="true" />
      </m.div>
      <p
        className="mb-2 font-bold"
        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)', fontSize: 18 }}
      >
        שגיאה בטעינה
      </p>
      <p className="mb-6 max-w-[30ch]" style={{ color: 'var(--fs-muted)', fontSize: 14.5 }}>
        לא הצלחנו לטעון את התבניות. בדקו את החיבור ונסו שוב.
      </p>
      <m.button
        type="button"
        whileTap={reduced ? undefined : { scale: 0.98 }}
        onClick={onRetry}
        className="btn btn-primary focus-ring whitespace-nowrap"
        style={{ minHeight: 48 }}
      >
        נסו שוב
      </m.button>
    </div>
  );
}
