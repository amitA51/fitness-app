// ============================================================================
// BarcodeScanner — camera (BarcodeDetector) + manual barcode entry sheet.
// ============================================================================
// Fresh Steel / Obsidian. Opens from AddMealModal's scan button. When the
// browser supports BarcodeDetector (Chrome/Android) it shows a live
// viewfinder and samples frames every ~300ms; everywhere else (iOS Safari)
// it degrades to manual numeric entry of the barcode. Lookup goes through
// Open Food Facts (services/barcodeFood); a found product is added through
// the SAME path as a library food.
// ============================================================================

import { Loader2, PackageSearch, WifiOff } from 'lucide-react';
import { memo, useCallback, useEffect, useReducer, useRef } from 'react';
import { Sheet } from '../../../components/ui/Sheet';
import {
  createBarcodeDetector,
  isValidBarcode,
  lookupBarcodeFood,
} from '../../../services/barcodeFood';
import type { FoodItem } from '../../../types';
import '../nutrition.css';
import { cacheScannedFood, getCachedScannedFood } from '../recentFoods';
import { BarcodeFoundView } from './barcode/BarcodeFoundView';
import { BarcodeScanView } from './barcode/BarcodeScanView';

const SCAN_INTERVAL_MS = 300;
const MIN_SERVINGS = 0.1;

const round1 = (n: number): number => Math.round(n * 10) / 10;

type ScanPhase = 'scan' | 'lookup' | 'found' | 'not-found' | 'error';

interface ScannerState {
  phase: ScanPhase;
  cameraDenied: boolean;
  manualCode: string;
  lastCode: string;
  food: FoodItem | null;
  servings: number;
}

type ScannerAction =
  | { type: 'reset' }
  | { type: 'setCameraDenied' }
  | { type: 'setManualCode'; code: string }
  | { type: 'startLookup'; code: string }
  | { type: 'found'; food: FoodItem }
  | { type: 'setPhase'; phase: ScanPhase }
  | { type: 'setServings'; servings: number };

const INITIAL_SCANNER_STATE: ScannerState = {
  phase: 'scan',
  cameraDenied: false,
  manualCode: '',
  lastCode: '',
  food: null,
  servings: 1,
};

function scannerReducer(state: ScannerState, action: ScannerAction): ScannerState {
  switch (action.type) {
    case 'reset':
      return INITIAL_SCANNER_STATE;
    case 'setCameraDenied':
      return { ...state, cameraDenied: true };
    case 'setManualCode':
      return { ...state, manualCode: action.code };
    case 'startLookup':
      return { ...state, lastCode: action.code, phase: 'lookup' };
    case 'found':
      return { ...state, food: action.food, servings: 1, phase: 'found' };
    case 'setPhase':
      return { ...state, phase: action.phase };
    case 'setServings':
      return { ...state, servings: action.servings };
  }
}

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
  const [state, dispatch] = useReducer(scannerReducer, INITIAL_SCANNER_STATE);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lookupSeqRef = useRef(0);

  // Fresh state each time the sheet opens (also invalidates in-flight lookups).
  useEffect(() => {
    if (!isOpen) return;
    lookupSeqRef.current += 1;
    dispatch({ type: 'reset' });
  }, [isOpen]);

  const runLookup = useCallback(async (code: string) => {
    const seq = ++lookupSeqRef.current;
    dispatch({ type: 'startLookup', code });

    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (offline) {
      const cached = getCachedScannedFood(code);
      if (cached) {
        if (seq === lookupSeqRef.current) dispatch({ type: 'found', food: cached });
        return;
      }
    }

    const result = await lookupBarcodeFood(code);
    if (seq === lookupSeqRef.current) {
      if (result.status === 'found') {
        cacheScannedFood(code, result.food);
        dispatch({ type: 'found', food: result.food });
      } else if (result.status === 'error') {
        const cached = getCachedScannedFood(code);
        if (cached) {
          dispatch({ type: 'found', food: cached });
        } else {
          dispatch({ type: 'setPhase', phase: 'error' });
        }
      } else {
        dispatch({ type: 'setPhase', phase: 'not-found' });
      }
    }
  }, []);

  // Camera lifecycle — runs only while the sheet is open in the scan phase.
  // Cleanup stops EVERY track on early return, phase change, close, and unmount.
  useEffect(() => {
    if (!isOpen || !cameraSupported || state.cameraDenied || state.phase !== 'scan') return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    let intervalId: number | undefined;
    const videoEl = videoRef.current;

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
        if (!cancelled) dispatch({ type: 'setCameraDenied' });
        return;
      }
      if (cancelled) {
        stopStream();
        return;
      }
      const detector = createBarcodeDetector();
      if (!videoEl || !detector) {
        stopStream();
        return;
      }
      videoEl.srcObject = stream;
      try {
        await videoEl.play();
      } catch {
        /* play() interrupted by close — cleanup stops the tracks */
      }
      if (cancelled) {
        stopStream();
        return;
      }
      let detecting = false;
      intervalId = window.setInterval(async () => {
        if (cancelled || detecting || videoEl.readyState < 2) return;
        detecting = true;
        try {
          const codes = await detector.detect(videoEl);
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
      if (videoEl) videoEl.srcObject = null;
    };
  }, [isOpen, cameraSupported, state.cameraDenied, state.phase, runLookup]);

  const manualValid = isValidBarcode(state.manualCode);

  const handleManualCodeChange = useCallback(
    (code: string) => dispatch({ type: 'setManualCode', code }),
    []
  );

  const handleServingsChange = useCallback(
    (servings: number) => dispatch({ type: 'setServings', servings }),
    []
  );

  const handleSubmitLookup = useCallback(
    (code: string) => {
      void runLookup(code);
    },
    [runLookup]
  );

  const handleAdd = useCallback(() => {
    if (!state.food) return;
    onAdd(state.food, round1(Math.max(MIN_SERVINGS, state.servings)));
    onClose();
  }, [state.food, state.servings, onAdd, onClose]);

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="סריקת ברקוד">
      <div className="space-y-4">
        {state.phase === 'scan' ? (
          <BarcodeScanView
            cameraSupported={cameraSupported}
            cameraDenied={state.cameraDenied}
            manualCode={state.manualCode}
            manualValid={manualValid}
            videoRef={videoRef}
            onManualCodeChange={handleManualCodeChange}
            onSubmitLookup={handleSubmitLookup}
          />
        ) : null}

        {state.phase === 'lookup' ? (
          <output className="flex flex-col items-center gap-3 py-10 text-center">
            <Loader2
              size={26}
              className="animate-spin motion-reduce:animate-none"
              style={{ color: 'var(--fs-accent)' }}
              aria-hidden="true"
            />
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              מחפשים את המוצר…{' '}
              <span dir="ltr" style={{ fontFamily: 'var(--font-mono)' }}>
                {state.lastCode}
              </span>
            </p>
          </output>
        ) : null}

        {state.phase === 'found' && state.food ? (
          <BarcodeFoundView
            food={state.food}
            servings={state.servings}
            onServingsChange={handleServingsChange}
            onAdd={handleAdd}
          />
        ) : null}

        {state.phase === 'not-found' ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center">
            <PackageSearch size={28} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              המוצר לא נמצא במאגר. אפשר להוסיף ידנית מחיפוש המזון.
            </p>
            <button
              type="button"
              onClick={() => dispatch({ type: 'setPhase', phase: 'scan' })}
              className="nut-ai-retry-btn focus-ring"
            >
              סריקה נוספת
            </button>
          </div>
        ) : null}

        {state.phase === 'error' ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center" role="alert">
            <WifiOff size={28} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              החיפוש נכשל. בדקו את החיבור לאינטרנט ונסו שוב.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void runLookup(state.lastCode)}
                className="nut-ai-retry-btn focus-ring"
              >
                נסו שוב
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: 'setPhase', phase: 'scan' })}
                className="nut-ai-retry-btn focus-ring"
              >
                סריקה נוספת
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Sheet>
  );
});
