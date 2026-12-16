// ============================================================================
// PaceCalculatorSheet — Race Time Predictor (Riegel), VDOT Training Pace Zones,
// and Target Race Split Preview inside an Obsidian / Fresh Steel ModalOverlay.
// ============================================================================

import { Calculator, Gauge, Sparkles, X } from 'lucide-react';
import { useId, useMemo, useReducer } from 'react';
import { ModalOverlay } from '../../../components/ui/ModalOverlay';
import {
  DEFAULT_PACE_SEED,
  MAX_PREDICTOR_KM,
  MIN_PREDICTOR_KM,
  RACE_DISTANCES,
  type RaceDistanceId,
  type RacePrediction,
  computeTrainingPaceZones,
  estimateVdot,
  matchRacePreset,
  predictAllRaceTimes,
  predictRiegelTimeSec,
  resolveInitialPaceSeed,
} from '../../../services/running/racePredictor';
import type { WorkoutSession } from '../../../types';
import {
  UNIT_KM,
  UNIT_PACE_KM,
  formatClock,
  formatKm,
  formatPace,
  parseDecimal,
} from '../../../utils/cardio/format';
import {
  DurationTriplet,
  PaceSplitsPanel,
  RacePredictionsPanel,
  TrainingZonesPanel,
} from './PaceCalculatorPanels';
import { type DurationParts, durationPartsToSec, secToDurationParts } from './durationParts';
import '../cardio.css';

export interface PaceCalculatorSheetProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: readonly WorkoutSession[];
}

type CalcTab = 'predictions' | 'zones' | 'splits';
type RefDistanceChoice = RaceDistanceId | 'custom';

interface CalcState {
  activeTab: CalcTab;
  refDistance: RefDistanceChoice;
  customKmText: string;
  refDuration: DurationParts;
  seededFromHistory: boolean;
  splitTargetId: RaceDistanceId;
  splitGoalParts: DurationParts;
}

type CalcAction =
  | { type: 'SET_TAB'; tab: CalcTab }
  | { type: 'SET_REF_DISTANCE'; choice: RefDistanceChoice }
  | { type: 'SET_CUSTOM_KM'; value: string }
  | { type: 'SET_REF_DURATION'; parts: DurationParts }
  | { type: 'INSPECT_SPLITS'; prediction: RacePrediction }
  | { type: 'SET_SPLIT_TARGET'; id: RaceDistanceId; predictedSec: number | null }
  | { type: 'SET_SPLIT_GOAL'; parts: DurationParts }
  | { type: 'RESET_DEFAULT' };

function createInitialState(sessions: readonly WorkoutSession[]): CalcState {
  const seed = resolveInitialPaceSeed(sessions);
  const matched = matchRacePreset(seed.distanceKm);
  const defaultTargetId: RaceDistanceId = matched ?? '10k';
  const defaultTargetPreset =
    RACE_DISTANCES.find((d) => d.id === defaultTargetId) ?? RACE_DISTANCES[2]!;
  const predictedTargetSec =
    matched === defaultTargetId
      ? seed.durationSec
      : Math.round(
          predictRiegelTimeSec(seed.durationSec, seed.distanceKm, defaultTargetPreset.km) ??
            seed.durationSec
        );

  return {
    activeTab: 'predictions',
    refDistance: matched ?? 'custom',
    customKmText: matched ? '' : formatKm(seed.distanceKm),
    refDuration: secToDurationParts(seed.durationSec),
    seededFromHistory: seed.source === 'history',
    splitTargetId: defaultTargetId,
    splitGoalParts: secToDurationParts(predictedTargetSec),
  };
}

function calcReducer(state: CalcState, action: CalcAction): CalcState {
  switch (action.type) {
    case 'SET_TAB':
      return { ...state, activeTab: action.tab };
    case 'SET_REF_DISTANCE':
      return { ...state, refDistance: action.choice, seededFromHistory: false };
    case 'SET_CUSTOM_KM':
      return { ...state, customKmText: action.value, seededFromHistory: false };
    case 'SET_REF_DURATION':
      return { ...state, refDuration: action.parts, seededFromHistory: false };
    case 'INSPECT_SPLITS':
      return {
        ...state,
        activeTab: 'splits',
        splitTargetId: action.prediction.id,
        splitGoalParts: secToDurationParts(action.prediction.predictedSec),
      };
    case 'SET_SPLIT_TARGET':
      return {
        ...state,
        splitTargetId: action.id,
        splitGoalParts:
          action.predictedSec !== null
            ? secToDurationParts(action.predictedSec)
            : state.splitGoalParts,
      };
    case 'SET_SPLIT_GOAL':
      return { ...state, splitGoalParts: action.parts };
    case 'RESET_DEFAULT':
      return {
        ...state,
        refDistance: '5k',
        customKmText: '',
        refDuration: secToDurationParts(DEFAULT_PACE_SEED.durationSec),
        seededFromHistory: false,
        splitTargetId: '5k',
        splitGoalParts: secToDurationParts(DEFAULT_PACE_SEED.durationSec),
      };
  }
}

const REF_OPTIONS: readonly { id: RefDistanceChoice; label: string }[] = [
  ...RACE_DISTANCES.map((d) => ({ id: d.id as RefDistanceChoice, label: d.label })),
  { id: 'custom', label: 'אחר' },
];

const CALC_TABS: readonly { id: CalcTab; label: string }[] = [
  { id: 'predictions', label: 'תחזית מרוצים' },
  { id: 'zones', label: 'אזורי אימון' },
  { id: 'splits', label: 'פיצולי קצב' },
];

export function PaceCalculatorSheet({ isOpen, onClose, sessions }: PaceCalculatorSheetProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const [state, dispatch] = useReducer(calcReducer, sessions, createInitialState);

  const refKm = useMemo(() => {
    if (state.refDistance !== 'custom') {
      return RACE_DISTANCES.find((d) => d.id === state.refDistance)?.km ?? 5;
    }
    const parsed = parseDecimal(state.customKmText);
    if (parsed === null || parsed < MIN_PREDICTOR_KM || parsed > MAX_PREDICTOR_KM) return null;
    return parsed;
  }, [state.refDistance, state.customKmText]);

  const refSec = useMemo(() => durationPartsToSec(state.refDuration), [state.refDuration]);

  const predictions = useMemo(
    () => (refKm !== null && refSec !== null ? predictAllRaceTimes(refKm, refSec) : []),
    [refKm, refSec]
  );

  const zones = useMemo(
    () => (refKm !== null && refSec !== null ? computeTrainingPaceZones(refKm, refSec) : []),
    [refKm, refSec]
  );

  const vdot = useMemo(
    () => (refKm !== null && refSec !== null ? estimateVdot(refKm, refSec) : null),
    [refKm, refSec]
  );

  const refPace =
    refKm !== null && refSec !== null && predictions.length > 0 ? formatPace(refSec / refKm) : null;

  const inputError =
    refKm === null
      ? `הזינו מרחק בין ${MIN_PREDICTOR_KM} ל-${MAX_PREDICTOR_KM} ק״מ.`
      : refSec === null || predictions.length === 0
        ? 'הזינו זמן ריצה סביר למרחק שנבחר (למשל 25:00 ל-5 ק״מ).'
        : null;

  const handleSelectSplitTarget = (id: RaceDistanceId) => {
    const pred = predictions.find((p) => p.id === id);
    dispatch({
      type: 'SET_SPLIT_TARGET',
      id,
      predictedSec: pred ? pred.predictedSec : null,
    });
  };

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={onClose}
      variant="bottomSheet"
      desktopMode="dialog"
      desktopSize="lg"
      ariaLabelledBy={titleId}
    >
      <div
        className="sheet-surface flex flex-col w-full rounded-t-[var(--radius-2xl)] lg:rounded-[var(--radius-2xl)] lg:max-h-[88dvh] overflow-hidden"
        style={{ maxHeight: '90dvh' }}
        dir="rtl"
        lang="he"
      >
        <div
          data-sheet-drag-handle
          className="flex lg:hidden justify-center pt-3 pb-2 shrink-0"
          style={{ touchAction: 'none', cursor: 'grab' }}
          aria-hidden="true"
        >
          <div
            className="bottom-sheet-handle"
            style={{
              width: 36,
              height: 4,
              borderRadius: 'var(--radius-full)',
              background: 'var(--color-drag-handle)',
            }}
          />
        </div>

        <div
          className="flex items-center justify-between gap-3 px-5 pb-3 lg:pt-5 lg:pb-4 shrink-0"
          style={{ borderBottom: '1px solid var(--color-separator)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="cardio-tool-trigger-icon" aria-hidden="true">
              <Calculator size={18} />
            </span>
            <div className="min-w-0">
              <h2
                id={titleId}
                data-sheet-drag-handle
                className="m-0 text-[19px] font-semibold tracking-[-0.02em] text-start truncate"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
              >
                מחשבון קצב ומרוצים
              </h2>
              <p className="m-0 text-xs" style={{ color: 'var(--fs-muted)' }}>
                תחזית ריגל, אזורי אימון ופיצולי קצב
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת מחשבון הקצב"
            className="sheet-close-btn focus-ring"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div
          className="overflow-y-auto px-5 py-4 grid gap-4"
          style={{ flex: '1 1 auto', minHeight: 0, overscrollBehavior: 'contain' }}
        >
          <section className="grid gap-3" aria-label="ריצת ייחוס לחישוב">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="cardio-label">ריצת ייחוס</span>
              {state.seededFromHistory ? (
                <span className="cardio-accent-pill">
                  <Sparkles size={12} aria-hidden="true" />
                  נטען מהריצה הטובה האחרונה
                </span>
              ) : (
                <button
                  type="button"
                  className="cta-ghost focus-ring min-h-[44px] px-2 text-xs"
                  onClick={() => dispatch({ type: 'RESET_DEFAULT' })}
                >
                  איפוס ל-5 ק״מ · 25:00
                </button>
              )}
            </div>

            <fieldset className="cardio-fieldset">
              <legend className="sr-only">בחירת מרחק ייחוס</legend>
              <div className="cardio-chips">
                {REF_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="cardio-chip focus-ring"
                    aria-pressed={state.refDistance === opt.id}
                    onClick={() => dispatch({ type: 'SET_REF_DISTANCE', choice: opt.id })}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </fieldset>

            {state.refDistance === 'custom' && (
              <div className="cardio-field">
                <label htmlFor={`${uid}-custom-km`} className="cardio-label">
                  מרחק מותאם אישית ({UNIT_KM})
                </label>
                <div className="cardio-unit-input" dir="ltr">
                  <input
                    id={`${uid}-custom-km`}
                    className={`input${refKm === null ? ' input-error' : ''}`}
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="5.0"
                    value={state.customKmText}
                    onChange={(e) =>
                      dispatch({
                        type: 'SET_CUSTOM_KM',
                        value: e.target.value.replace(/[^\d.,]/g, ''),
                      })
                    }
                    aria-label={`מרחק מותאם אישית (${UNIT_KM})`}
                    aria-invalid={refKm === null ? true : undefined}
                  />
                  <span className="cardio-unit">{UNIT_KM}</span>
                </div>
              </div>
            )}

            <DurationTriplet
              legend="זמן סיום בריצת הייחוס"
              value={state.refDuration}
              onChange={(parts) => dispatch({ type: 'SET_REF_DURATION', parts })}
            />

            {inputError ? (
              <p className="cardio-error" role="alert">
                {inputError}
              </p>
            ) : (
              refPace &&
              refSec !== null &&
              refKm !== null && (
                <div className="cardio-calc-summary" aria-live="polite">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Gauge
                      size={16}
                      aria-hidden="true"
                      style={{ color: 'var(--fs-accent-text)' }}
                    />
                    <span className="text-sm" style={{ color: 'var(--fs-ink)' }}>
                      קצב ייחוס{' '}
                      <strong
                        dir="ltr"
                        className="kinetic-number tabular-nums text-base"
                        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                      >
                        {refPace}
                      </strong>{' '}
                      {UNIT_PACE_KM}
                    </span>
                    <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                      (
                      <span dir="ltr" className="kinetic-number tabular-nums">
                        {formatKm(refKm)}
                      </span>{' '}
                      {UNIT_KM} ·{' '}
                      <span dir="ltr" className="kinetic-number tabular-nums">
                        {formatClock(refSec)}
                      </span>
                      )
                    </span>
                  </div>

                  {vdot !== null && (
                    <span className="cardio-vdot-pill" dir="ltr">
                      VDOT {vdot.toFixed(1)}
                    </span>
                  )}
                </div>
              )
            )}
          </section>

          <div className="cardio-calc-tabs" role="tablist" aria-label="תצוגות מחשבון הקצב">
            {CALC_TABS.map((tab) => (
              <button
                key={tab.id}
                id={`${uid}-tab-${tab.id}`}
                type="button"
                role="tab"
                className="cardio-calc-tab focus-ring"
                aria-selected={state.activeTab === tab.id}
                aria-controls={`${uid}-panel-${tab.id}`}
                onClick={() => dispatch({ type: 'SET_TAB', tab: tab.id })}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div
            id={`${uid}-panel-${state.activeTab}`}
            role="tabpanel"
            aria-labelledby={`${uid}-tab-${state.activeTab}`}
          >
            {state.activeTab === 'predictions' && (
              <RacePredictionsPanel
                predictions={predictions}
                onInspectSplits={(prediction) => dispatch({ type: 'INSPECT_SPLITS', prediction })}
              />
            )}

            {state.activeTab === 'zones' && <TrainingZonesPanel zones={zones} vdot={vdot} />}

            {state.activeTab === 'splits' && (
              <PaceSplitsPanel
                targetId={state.splitTargetId}
                goalParts={state.splitGoalParts}
                onSelectTarget={handleSelectSplitTarget}
                onChangeGoalParts={(parts) => dispatch({ type: 'SET_SPLIT_GOAL', parts })}
              />
            )}
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
}
