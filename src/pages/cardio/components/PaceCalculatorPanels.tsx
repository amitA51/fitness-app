// Focused subcomponents for PaceCalculatorSheet:
// 1. DurationTriplet      — accessible H:M:S numeric triplet (visible labels above inputs)
// 2. RacePredictionsPanel — Riegel finish times & paces across 1K..Marathon
// 3. TrainingZonesPanel   — 5 VDOT training pace zones
// 4. PaceSplitsPanel      — target race per-km cumulative split preview

import { Flag, Timer } from 'lucide-react';
import { useId, useState } from 'react';
import {
  type PaceSplitRow,
  RACE_DISTANCES,
  type RaceDistanceId,
  type RacePrediction,
  type TrainingPaceZone,
  buildPaceSplits,
} from '../../../services/running/racePredictor';
import { UNIT_KM, UNIT_PACE_KM, formatClock, formatPace } from '../../../utils/cardio/format';
import { paceRangeText } from '../coach/coachFormat';
import { type DurationParts, durationPartsToSec } from './durationParts';

const digitsOnly = (raw: string, max: number) => raw.replace(/\D/g, '').slice(0, max);

// ---------------------------------------------------------------------------
// 0. Accessible Hours : Minutes : Seconds Triplet
// ---------------------------------------------------------------------------

interface DurationTripletProps {
  legend: string;
  value: DurationParts;
  onChange: (next: DurationParts) => void;
  minutePlaceholder?: string;
}

const TRIPLET_SPECS: readonly {
  key: keyof DurationParts;
  label: string;
  max: number;
  placeholder: string;
}[] = [
  { key: 'h', label: 'שעות', max: 2, placeholder: '0' },
  { key: 'm', label: 'דקות', max: 3, placeholder: '25' },
  { key: 's', label: 'שניות', max: 2, placeholder: '00' },
];

export function DurationTriplet({
  legend,
  value,
  onChange,
  minutePlaceholder = '25',
}: DurationTripletProps) {
  const uid = useId();

  return (
    <fieldset className="cardio-field cardio-fieldset">
      <legend className="cardio-label p-0 mb-1.5">{legend}</legend>
      <div dir="ltr" className="cardio-duration">
        {TRIPLET_SPECS.map((spec, index) => (
          <div key={spec.key} className="contents">
            {index > 0 && (
              <span className="cardio-duration-sep" aria-hidden="true">
                :
              </span>
            )}
            <div className="cardio-duration-part">
              <label
                htmlFor={`${uid}-${spec.key}`}
                className="text-xs font-semibold"
                style={{ color: 'var(--fs-muted)' }}
              >
                {spec.label}
              </label>
              <input
                id={`${uid}-${spec.key}`}
                className="input"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                placeholder={spec.key === 'm' ? minutePlaceholder : spec.placeholder}
                aria-label={spec.label}
                value={value[spec.key]}
                onChange={(e) =>
                  onChange({
                    ...value,
                    [spec.key]: digitsOnly(e.target.value, spec.max),
                  })
                }
              />
            </div>
          </div>
        ))}
      </div>
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// 1. Riegel Race Predictions Panel
// ---------------------------------------------------------------------------

interface RacePredictionsPanelProps {
  predictions: readonly RacePrediction[];
  onInspectSplits: (prediction: RacePrediction) => void;
}

export function RacePredictionsPanel({ predictions, onInspectSplits }: RacePredictionsPanelProps) {
  if (predictions.length === 0) {
    return (
      <p className="cardio-note" role="status">
        הזינו מרחק וזמן תקינים כדי לחשב תחזית מרוצים.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      <ul className="cardio-pred-list" aria-label="תחזיות זמני סיום למרוצים">
        {predictions.map((pred) => {
          const paceStr = formatPace(pred.paceSecPerKm);
          return (
            <li
              key={pred.id}
              className="cardio-pred-row"
              data-reference={pred.isReference ? 'true' : undefined}
            >
              <div className="grid gap-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className="font-bold text-[15px]"
                    style={{ color: 'var(--fs-heading)', fontFamily: 'var(--font-body)' }}
                  >
                    {pred.label}
                  </span>
                  {pred.isReference && <span className="cardio-accent-pill">ריצת הייחוס</span>}
                </div>
                <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                  <span dir="ltr" className="kinetic-number tabular-nums">
                    {pred.displayKm}
                  </span>{' '}
                  {UNIT_KM}
                  {paceStr && (
                    <>
                      {' · '}
                      <span dir="ltr" className="kinetic-number tabular-nums font-semibold">
                        {paceStr}
                      </span>{' '}
                      {UNIT_PACE_KM}
                    </>
                  )}
                </span>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-[20px] font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                >
                  {formatClock(pred.predictedSec)}
                </span>
                <button
                  type="button"
                  className="cardio-split-mini-btn focus-ring"
                  aria-label={`הצגת פיצולי קצב עבור ${pred.label}`}
                  onClick={() => onInspectSplits(pred)}
                >
                  פיצולים
                </button>
              </div>
            </li>
          );
        })}
      </ul>

      <p className="cardio-hint m-0 leading-relaxed">
        החישוב מבוסס על נוסחת ריגל (<span dir="ltr">T2 = T1 × (D2 / D1)^1.06</span>) ומניח הכנה
        מותאמת למרחק היעד.
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. VDOT Training Pace Zones Panel
// ---------------------------------------------------------------------------

interface TrainingZonesPanelProps {
  zones: readonly TrainingPaceZone[];
  vdot: number | null;
}

export function TrainingZonesPanel({ zones, vdot }: TrainingZonesPanelProps) {
  if (zones.length === 0) {
    return (
      <p className="cardio-note" role="status">
        הזינו מרחק וזמן תקינים כדי לחשב אזורי קצב לאימון.
      </p>
    );
  }

  return (
    <div className="grid gap-3">
      <ul className="cardio-pred-list" aria-label="אזורי קצב אימון לפי VDOT">
        {zones.map((zone) => (
          <li key={zone.id} className="cardio-zone-row" data-tone={zone.tone}>
            <div className="grid gap-0.5 min-w-0">
              <span
                className="font-bold text-[15px]"
                style={{ color: 'var(--fs-heading)', fontFamily: 'var(--font-body)' }}
              >
                {zone.label}
              </span>
              <span className="text-xs leading-snug" style={{ color: 'var(--fs-muted)' }}>
                {zone.description}
              </span>
            </div>
            <div className="grid justify-items-end shrink-0">
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-[17px] font-bold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
              >
                {paceRangeText(zone.fastSec, zone.slowSec)}
              </span>
              <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                {UNIT_PACE_KM}
              </span>
            </div>
          </li>
        ))}
      </ul>

      <p className="cardio-hint m-0 leading-relaxed">
        {vdot !== null ? (
          <>
            אזורי האימון נגזרים מרמת כושר מוערכת של{' '}
            <strong dir="ltr" className="kinetic-number tabular-nums">
              VDOT {vdot.toFixed(1)}
            </strong>{' '}
            ומסייעים לחלק את השבוע בין ריצות קלות לאימוני איכות.
          </>
        ) : (
          'אזורי האימון מחלקים את הקצב מריצת התאוששות קלה ועד חזרות מהירות.'
        )}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Target Race Splits Preview Panel
// ---------------------------------------------------------------------------

interface PaceSplitsPanelProps {
  targetId: RaceDistanceId;
  goalParts: DurationParts;
  onSelectTarget: (id: RaceDistanceId) => void;
  onChangeGoalParts: (parts: DurationParts) => void;
}

export function PaceSplitsPanel({
  targetId,
  goalParts,
  onSelectTarget,
  onChangeGoalParts,
}: PaceSplitsPanelProps) {
  const [stepMode, setStepMode] = useState<'every_km' | 'every_5k'>('every_km');

  const targetPreset = RACE_DISTANCES.find((d) => d.id === targetId) ?? RACE_DISTANCES[1]!;
  const goalSec = durationPartsToSec(goalParts);
  const allSplits: PaceSplitRow[] =
    goalSec !== null ? buildPaceSplits(targetPreset.km, goalSec) : [];
  const targetPace =
    goalSec !== null && allSplits.length > 0 ? formatPace(goalSec / targetPreset.km) : null;

  const supportsMilestones = targetPreset.km > 10;
  const visibleSplits =
    supportsMilestones && stepMode === 'every_5k'
      ? allSplits.filter((row) => row.isFinish || row.isHalfway || row.km % 5 === 0)
      : allSplits;

  return (
    <div className="grid gap-3.5">
      <fieldset className="cardio-field cardio-fieldset">
        <legend className="cardio-label p-0 mb-1.5">מרחק מרוץ היעד</legend>
        <div className="cardio-chips">
          {RACE_DISTANCES.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="cardio-chip focus-ring"
              aria-pressed={targetId === preset.id}
              onClick={() => onSelectTarget(preset.id)}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </fieldset>

      <DurationTriplet
        legend="זמן יעד לסיום"
        value={goalParts}
        onChange={onChangeGoalParts}
        minutePlaceholder="50"
      />

      {targetPace && goalSec !== null ? (
        <>
          <div className="cardio-calc-summary" aria-live="polite">
            <div className="flex items-center gap-2">
              <Timer size={16} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
              <span className="text-sm font-semibold" style={{ color: 'var(--fs-ink)' }}>
                קצב מטרה קבוע:{' '}
                <strong
                  dir="ltr"
                  className="kinetic-number tabular-nums text-base"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                >
                  {targetPace}
                </strong>{' '}
                {UNIT_PACE_KM}
              </span>
            </div>

            {supportsMilestones && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="cardio-split-mini-btn focus-ring"
                  aria-pressed={stepMode === 'every_km'}
                  onClick={() => setStepMode('every_km')}
                >
                  כל ק״מ
                </button>
                <button
                  type="button"
                  className="cardio-split-mini-btn focus-ring"
                  aria-pressed={stepMode === 'every_5k'}
                  onClick={() => setStepMode('every_5k')}
                >
                  כל 5 ק״מ
                </button>
              </div>
            )}
          </div>

          <div className="cardio-splits-scroll">
            <table
              className="cardio-splits-table"
              aria-label={`פיצולי קצב ל-${targetPreset.label}`}
            >
              <thead>
                <tr>
                  <th scope="col">נקודת מעבר</th>
                  <th scope="col">זמן מצטבר</th>
                  <th scope="col">קצב לק״מ</th>
                </tr>
              </thead>
              <tbody>
                {visibleSplits.map((row) => (
                  <tr
                    key={row.km}
                    data-finish={row.isFinish ? 'true' : undefined}
                    data-halfway={row.isHalfway ? 'true' : undefined}
                  >
                    <td>
                      <span className="inline-flex items-center gap-1.5">
                        {row.isFinish && (
                          <Flag
                            size={13}
                            aria-hidden="true"
                            style={{ color: 'var(--fs-accent-text)' }}
                          />
                        )}
                        <span dir="ltr" className="kinetic-number tabular-nums font-semibold">
                          {row.markerLabel}
                        </span>{' '}
                        {UNIT_KM}
                        {row.isFinish && (
                          <span
                            className="text-xs font-bold"
                            style={{ color: 'var(--fs-accent-text)' }}
                          >
                            · סיום
                          </span>
                        )}
                        {row.isHalfway && !row.isFinish && (
                          <span
                            className="text-xs font-semibold"
                            style={{ color: 'var(--fs-muted)' }}
                          >
                            · אמצע הדרך
                          </span>
                        )}
                      </span>
                    </td>
                    <td>
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums font-bold"
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {formatClock(row.cumulativeSec)}
                      </span>
                    </td>
                    <td>
                      <span dir="ltr" className="kinetic-number tabular-nums">
                        {formatPace(row.paceSecPerKm)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="cardio-error" role="alert">
          הזינו זמן יעד סביר למרחק שנבחר כדי לראות פיצולי קצב.
        </p>
      )}
    </div>
  );
}
