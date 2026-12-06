// ============================================================================
// BarcodeScanner — camera (BarcodeDetector) + manual barcode entry sheet.
// ============================================================================
// Fresh Steel / Obsidian. Opens from AddMealModal's scan button. When the
// browser supports BarcodeDetector (Chrome/Android) it shows a live
// viewfinder and samples frames every ~300ms; everywhere else (iOS Safari)
// it degrades to manual numeric entry of the barcode. Lookup goes through
// Open Food Facts (services/barcodeFood); a found product is added through
// the SAME path as a library food.
//
// States: scan (viewfinder/manual) → lookup (inline spinner) → found
// (product card + 0.1-precision serving stepper + הוספה) | not-found | error.
// Camera tracks are stopped on early return, phase change, close, and unmount.

import { m } from 'framer-motion';
import { Loader2, Minus, PackageSearch, Plus, WifiOff } from 'lucide-react';
import { type CSSProperties, memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import {
  createBarcodeDetector,
  isValidBarcode,
  lookupBarcodeFood,
  parseServingSizeGrams,
} from '../../../services/barcodeFood';
import { calcFoodMacros } from '../../../services/nutritionService';
import type { FoodItem } from '../../../types';
import { cacheScannedFood, getCachedScannedFood } from '../recentFoods';
import { MacroGrid } from './shared/MacroGrid';

/** Frame-sampling cadence for BarcodeDetector.detect. */
const SCAN_INTERVAL_MS = 300;
const MIN_SERVINGS = 0.1;
const SERVINGS_STEP = 0.1;
const QUICK_MULTIPLIERS = [0.5, 1, 1.5, 2] as const;

const round1 = (n: number): number => Math.round(n * 10) / 10;

type ScanPhase = 'scan' | 'lookup' | 'found' | 'not-found' | 'error';

interface BarcodeScannerProps {
  /** Whether the sheet is open. */
  isOpen: boolean;
  onClose: () => void;
  /** True when BarcodeDetector camera scanning is available (per feature detect). */
  cameraSupported: boolean;
  /** Add the found food with its chosen serving multiplier. */
  onAdd: (food: FoodItem, servings: number) => void;
}

export const BarcodeScanner = memo(function BarcodeScanner({
  isOpen,
  onClose,
  cameraSupported,
  onAdd,
}: BarcodeScannerProps) {
  const [phase, setPhase] = useState<ScanPhase>('scan');
  const [cameraDenied, setCameraDenied] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [lastCode, setLastCode] = useState('');
  const [food, setFood] = useState<FoodItem | null>(null);
  const [servings, setServings] = useState(1);
  const videoRef = useRef<HTMLVideoElement>(null);
  // Ignore late lookup resolutions after the sheet closed/reset.
  const lookupSeqRef = useRef(0);

  // Fresh state each time the sheet opens (also invalidates in-flight lookups).
  useEffect(() => {
    if (!isOpen) return;
    lookupSeqRef.current += 1;
    setPhase('scan');
    setCameraDenied(false);
    setManualCode('');
    setLastCode('');
    setFood(null);
    setServings(1);
  }, [isOpen]);

  const runLookup = useCallback(async (code: string) => {
    const seq = ++lookupSeqRef.current;
    setLastCode(code);
    setPhase('lookup');

    const showCached = (cached: FoodItem): boolean => {
      if (seq !== lookupSeqRef.current) return true;
      setFood(cached);
      setServings(1);
      setPhase('found');
      return true;
    };

    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (offline) {
      const cached = getCachedScannedFood(code);
      if (cached) {
        showCached(cached);
        return;
      }
    }

    const result = await lookupBarcodeFood(code);
    if (seq !== lookupSeqRef.current) return;
    if (result.status === 'found') {
      cacheScannedFood(code, result.food);
      setFood(result.food);
      setServings(1);
      setPhase('found');
      return;
    }
    if (result.status === 'error') {
      const cached = getCachedScannedFood(code);
      if (cached) {
        showCached(cached);
        return;
      }
    }
    setPhase(result.status === 'not-found' ? 'not-found' : 'error');
  }, []);

  // Camera lifecycle — runs only while the sheet is open in the scan phase.
  // Cleanup stops EVERY track on early return, phase change, close, and unmount.
  useEffect(() => {
    if (!isOpen || !cameraSupported || cameraDenied || phase !== 'scan') return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let intervalId: number | undefined;

    const stopStream = () => {
      if (!stream) return;
      for (const t of stream.getTracks()) t.stop();
      stream = null;
    };

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
        });
      } catch {
        if (!cancelled) setCameraDenied(true);
        return;
      }
      if (cancelled) {
        stopStream();
        return;
      }
      const video = videoRef.current;
      const detector = createBarcodeDetector();
      if (!video || !detector) {
        stopStream();
        return;
      }
      video.srcObject = stream;
      try {
        await video.play();
      } catch {
        /* play() interrupted by close — cleanup stops the tracks */
      }
      if (cancelled) {
        stopStream();
        return;
      }
      let detecting = false;
      intervalId = window.setInterval(async () => {
        const v = videoRef.current;
        if (cancelled || detecting || !v || v.readyState < 2) return;
        detecting = true;
        try {
          const codes = await detector.detect(v);
          const hit = codes.find((c) => isValidBarcode(c.rawValue));
          if (hit && !cancelled) void runLookup(hit.rawValue.trim());
        } catch {
          /* per-frame detect failures are non-fatal — next tick retries */
        } finally {
          detecting = false;
        }
      }, SCAN_INTERVAL_MS);
    })();

    return () => {
      cancelled = true;
      if (intervalId !== undefined) window.clearInterval(intervalId);
      stopStream();
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [isOpen, cameraSupported, cameraDenied, phase, runLookup]);

  const parsedServing = useMemo(
    () => (food ? parseServingSizeGrams(food.servingSize) : null),
    [food]
  );

  const manualValid = isValidBarcode(manualCode);

  const handleAdd = () => {
    if (!food) return;
    onAdd(food, round1(Math.max(MIN_SERVINGS, servings)));
    onClose();
  };

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="סריקת ברקוד">
      <div className="space-y-4">
        {phase === 'scan' && (
          <>
            {cameraSupported && !cameraDenied && (
              <div>
                {/* Viewfinder */}
                <div
                  style={{
                    position: 'relative',
                    borderRadius: 14,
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
                  {/* Scan-line hint over the preview */}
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
                <p style={HINT_STYLE}>כוונו את המצלמה אל הברקוד שעל האריזה</p>
              </div>
            )}

            {cameraDenied && (
              <div role="alert" style={INLINE_ERROR_STYLE}>
                אין גישה למצלמה. אפשר להקליד את הברקוד ידנית.
              </div>
            )}

            {!cameraSupported && <p style={HINT_STYLE}>הקלידו את מספר הברקוד שמודפס על האריזה</p>}

            {/* Manual entry — always available, label above the input. */}
            <div>
              <label htmlFor="barcode-manual-input" style={LABEL_STYLE}>
                ברקוד (ספרות בלבד)
              </label>
              <div className="flex gap-2">
                <input
                  id="barcode-manual-input"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  dir="ltr"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.replace(/\D/g, ''))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && manualValid) void runLookup(manualCode.trim());
                  }}
                  placeholder="7290000000000"
                  className="focus-ring"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 48,
                    padding: '12px 16px',
                    backgroundColor: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 14,
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-mono)',
                    fontSize: 14,
                    fontVariantNumeric: 'tabular-nums',
                  }}
                />
                <m.button
                  type="button"
                  onClick={() => void runLookup(manualCode.trim())}
                  disabled={!manualValid}
                  whileTap={{ scale: manualValid ? 0.98 : 1 }}
                  className="focus-ring"
                  style={{
                    minHeight: 48,
                    paddingInline: 18,
                    borderRadius: 14,
                    border: 'none',
                    backgroundColor: manualValid ? 'var(--fs-accent)' : 'var(--fs-surface-2)',
                    color: manualValid ? 'var(--color-ink-on-accent)' : 'var(--fs-muted)',
                    fontFamily: 'var(--font-display)',
                    fontWeight: 600,
                    fontSize: 14,
                    cursor: manualValid ? 'pointer' : 'not-allowed',
                  }}
                >
                  חיפוש
                </m.button>
              </div>
              <p style={{ ...HINT_STYLE, marginTop: 6 }}>
                <span dir="ltr" className="kinetic-number">
                  8–14
                </span>{' '}
                ספרות, כמו על גבי האריזה
              </p>
            </div>
          </>
        )}

        {phase === 'lookup' && (
          <div className="flex flex-col items-center gap-3 py-10 text-center" role="status">
            <Loader2
              size={26}
              className="animate-spin motion-reduce:animate-none"
              style={{ color: 'var(--fs-accent)' }}
              aria-hidden="true"
            />
            <p style={{ ...HINT_STYLE, marginTop: 0 }}>
              מחפשים את המוצר…{' '}
              <span dir="ltr" style={{ fontFamily: 'var(--font-mono)' }}>
                {lastCode}
              </span>
            </p>
          </div>
        )}

        {phase === 'found' && food && (
          <div className="space-y-4">
            {/* Product card — name/brand + scaled macros */}
            <div
              style={{
                backgroundColor: 'var(--fs-surface-2)',
                borderRadius: 14,
                padding: 14,
              }}
            >
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 15,
                  fontWeight: 600,
                  color: 'var(--fs-ink)',
                  margin: 0,
                }}
              >
                {food.name}
              </p>
              {food.brand && (
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    color: 'var(--fs-muted)',
                    margin: '2px 0 0',
                  }}
                >
                  {food.brand}
                </p>
              )}
              <p style={{ ...KICKER_STYLE, margin: '10px 0 6px' }}>
                {parsedServing ? (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {Math.round(servings * parsedServing.amount)}
                    </span>{' '}
                    {parsedServing.unit === 'מ״ל' ? 'מ״ל' : 'גרם'}
                  </>
                ) : (
                  <>
                    <span dir="ltr" className="kinetic-number">
                      {servings}
                    </span>{' '}
                    × {food.servingSize}
                  </>
                )}
              </p>
              <MacroGrid macros={calcFoodMacros({ ...food, servings })} variant="inline" />
            </div>

            {/* Serving amount — 0.1-serving precision + quick multiplier chips */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span id="barcode-servings-label" style={{ ...LABEL_STYLE, marginBottom: 0 }}>
                  כמות מנות (מנה = {food.servingSize})
                </span>
                <div
                  className="flex items-center gap-1.5"
                  role="group"
                  aria-labelledby="barcode-servings-label"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setServings((s) => Math.max(MIN_SERVINGS, round1(s - SERVINGS_STEP)))
                    }
                    className="focus-ring"
                    style={STEPPER_BUTTON_STYLE}
                    aria-label="הפחתת עשירית מנה"
                  >
                    <Minus size={15} aria-hidden="true" />
                  </button>
                  <input
                    type="number"
                    inputMode="decimal"
                    dir="ltr"
                    min={MIN_SERVINGS}
                    max={99}
                    step={SERVINGS_STEP}
                    value={servings}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val) && val > 0) {
                        setServings(Math.min(99, Math.max(MIN_SERVINGS, round1(val))));
                      }
                    }}
                    aria-label="כמות מנות"
                    className="kinetic-number focus-ring"
                    style={{
                      width: 58,
                      minHeight: 44,
                      textAlign: 'center',
                      borderRadius: 10,
                      backgroundColor: 'var(--fs-surface-2)',
                      border: '1px solid var(--color-border)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 14,
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => setServings((s) => Math.min(99, round1(s + SERVINGS_STEP)))}
                    className="focus-ring"
                    style={STEPPER_BUTTON_STYLE}
                    aria-label="הוספת עשירית מנה"
                  >
                    <Plus size={15} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {QUICK_MULTIPLIERS.map((mult) => {
                  const active = Math.abs(servings - mult) < 0.01;
                  return (
                    <button
                      key={mult}
                      type="button"
                      onClick={() => setServings(mult)}
                      aria-pressed={active}
                      dir="ltr"
                      className="focus-ring flex-1 kinetic-number"
                      style={{
                        minHeight: 44,
                        borderRadius: 'var(--radius-md)',
                        border: active
                          ? '1px solid var(--fs-accent)'
                          : '1px solid var(--color-border)',
                        background: active ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                        color: active ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      ×{mult}
                    </button>
                  );
                })}
              </div>
            </div>

            <m.button
              type="button"
              onClick={handleAdd}
              whileTap={{ scale: 0.98 }}
              className="focus-ring"
              style={{
                width: '100%',
                minHeight: 52,
                borderRadius: 'var(--radius-full)',
                border: 'none',
                backgroundColor: 'var(--fs-accent)',
                color: 'var(--color-ink-on-accent)',
                fontFamily: 'var(--font-display)',
                fontWeight: 600,
                fontSize: 16,
                cursor: 'pointer',
              }}
            >
              הוספה
            </m.button>
          </div>
        )}

        {phase === 'not-found' && (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <PackageSearch size={28} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            <p style={{ ...HINT_STYLE, marginTop: 0 }}>
              המוצר לא נמצא במאגר — אפשר להוסיף ידנית מחיפוש המזון
            </p>
            <button
              type="button"
              onClick={() => setPhase('scan')}
              className="focus-ring"
              style={RETRY_BUTTON_STYLE}
            >
              סריקה נוספת
            </button>
          </div>
        )}

        {phase === 'error' && (
          <div className="flex flex-col items-center gap-3 py-8 text-center" role="alert">
            <WifiOff size={28} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            <p style={{ ...HINT_STYLE, marginTop: 0 }}>
              החיפוש נכשל. בדקו את החיבור לאינטרנט ונסו שוב.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void runLookup(lastCode)}
                className="focus-ring"
                style={RETRY_BUTTON_STYLE}
              >
                נסו שוב
              </button>
              <button
                type="button"
                onClick={() => setPhase('scan')}
                className="focus-ring"
                style={RETRY_BUTTON_STYLE}
              >
                סריקה נוספת
              </button>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
});

const HINT_STYLE: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  color: 'var(--fs-muted)',
  marginTop: 8,
  marginBottom: 0,
};

const LABEL_STYLE: CSSProperties = {
  display: 'block',
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  fontWeight: 600,
  color: 'var(--fs-ink)',
  marginBottom: 6,
};

const KICKER_STYLE: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  fontWeight: 600,
  color: 'var(--fs-muted)',
};

const INLINE_ERROR_STYLE: CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 13,
  color: 'var(--color-error-fg)',
  backgroundColor: 'var(--color-error-muted)',
  border: '1px solid var(--color-error)',
  borderRadius: 14,
  padding: '12px 14px',
};

const STEPPER_BUTTON_STYLE: CSSProperties = {
  width: 44,
  height: 44,
  borderRadius: 10,
  backgroundColor: 'var(--fs-surface)',
  color: 'var(--fs-ink)',
  border: '1px solid var(--color-border)',
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const RETRY_BUTTON_STYLE: CSSProperties = {
  minHeight: 44,
  paddingInline: 18,
  borderRadius: 14,
  border: '1px solid var(--color-border)',
  backgroundColor: 'var(--fs-surface-2)',
  color: 'var(--fs-ink)',
  fontFamily: 'var(--font-display)',
  fontWeight: 700,
  fontSize: 14,
  cursor: 'pointer',
};
