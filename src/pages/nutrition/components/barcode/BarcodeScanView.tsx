import { m } from 'framer-motion';
import { type RefObject, memo } from 'react';
import { useReducedMotion } from '../../../../hooks/useReducedMotion';

interface BarcodeScanViewProps {
  cameraSupported: boolean;
  cameraDenied: boolean;
  manualCode: string;
  manualValid: boolean;
  videoRef: RefObject<HTMLVideoElement | null>;
  onManualCodeChange: (digits: string) => void;
  onSubmitLookup: (code: string) => void;
}

export const BarcodeScanView = memo(function BarcodeScanView({
  cameraSupported,
  cameraDenied,
  manualCode,
  manualValid,
  videoRef,
  onManualCodeChange,
  onSubmitLookup,
}: BarcodeScanViewProps) {
  const reduced = useReducedMotion();

  return (
    <>
      {cameraSupported && !cameraDenied ? (
        <div>
          <div
            style={{
              position: 'relative',
              borderRadius: 'var(--radius-lg)',
              overflow: 'hidden',
              background: 'var(--fs-panel)',
              aspectRatio: '4 / 3',
            }}
          >
            <video
              ref={videoRef}
              muted
              playsInline
              aria-label="תצוגת מצלמה לסריקת ברקוד"
              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                insetInline: '12%',
                top: '50%',
                height: 2,
                borderRadius: 'var(--radius-full)',
                background: 'color-mix(in srgb, var(--fs-accent) 85%, transparent)',
              }}
            />
          </div>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-muted)',
              marginTop: 8,
              marginBottom: 0,
            }}
          >
            כוונו את המצלמה אל הברקוד שעל האריזה
          </p>
        </div>
      ) : null}

      {cameraDenied ? (
        <div
          role="alert"
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--color-error-fg)',
            backgroundColor: 'var(--color-error-muted)',
            border: '1px solid var(--color-error)',
            borderRadius: 'var(--radius-lg)',
            padding: '12px 14px',
          }}
        >
          אין גישה למצלמה. אפשר להקליד את הברקוד ידנית.
        </div>
      ) : null}

      {!cameraSupported ? (
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--fs-muted)',
            marginTop: 8,
            marginBottom: 0,
          }}
        >
          הקלידו את מספר הברקוד שמודפס על האריזה
        </p>
      ) : null}

      <div>
        <label
          htmlFor="barcode-manual-input"
          style={{
            display: 'block',
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--fs-ink)',
            marginBottom: 6,
          }}
        >
          ברקוד (ספרות בלבד)
        </label>
        <div className="flex gap-2">
          <input
            id="barcode-manual-input"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            dir="ltr"
            aria-label="ברקוד (ספרות בלבד)"
            value={manualCode}
            onChange={(e) => onManualCodeChange(e.target.value.replace(/\D/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && manualValid) onSubmitLookup(manualCode.trim());
            }}
            placeholder="7290000000000"
            className="nut-barcode-input focus-ring"
          />
          <m.button
            type="button"
            onClick={() => onSubmitLookup(manualCode.trim())}
            disabled={!manualValid}
            whileTap={reduced || !manualValid ? undefined : { scale: 0.98 }}
            className="nut-barcode-search-btn focus-ring"
          >
            חיפוש
          </m.button>
        </div>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            color: 'var(--fs-muted)',
            marginTop: 6,
            marginBottom: 0,
          }}
        >
          <span dir="ltr" className="kinetic-number">
            8–14
          </span>{' '}
          ספרות, כמו על גבי האריזה
        </p>
      </div>
    </>
  );
});
