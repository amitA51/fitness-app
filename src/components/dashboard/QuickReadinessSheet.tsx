import { Activity, Check, Minus, Moon, Plus, ShieldCheck, Zap } from 'lucide-react';
import { type ReactNode, memo, useCallback, useMemo, useState } from 'react';
import {
  type RecoveryLog,
  type RecoveryScore,
  calculateRecoveryScore,
} from '../../services/recoveryScoring';
import { toLocalDateStr } from '../../utils/dateUtils';
import { Sheet } from '../ui/Sheet';
import {
  ENERGY_LABELS,
  type QuickReadinessDraft,
  RATINGS,
  type ReadinessRating,
  SLEEP_MAX,
  SLEEP_MIN,
  SLEEP_PRESETS,
  SLEEP_STEP,
  SORENESS_LABELS,
  STRESS_LABELS,
  buildPreviewLog,
  clampSleepHours,
  createInitialDraft,
  deriveSleepQuality,
} from './quickReadinessHelpers';
import { TACTILE_PRESS } from './surfaceStyles';
import './dashboard.css';

const BAND_META: Record<RecoveryScore['label'], { title: string; cue: string; toneClass: string }> =
  {
    excellent: {
      title: 'מוכנות מצוינת',
      cue: 'מוכנים להעלות עומס',
      toneClass: 'db-qr-preview--high',
    },
    good: {
      title: 'מוכנות טובה',
      cue: 'מוכנים לשמור על הקצב',
      toneClass: 'db-qr-preview--good',
    },
    fair: {
      title: 'מוכנות בינונית',
      cue: 'מומלץ עומס קל יותר',
      toneClass: 'db-qr-preview--fair',
    },
    poor: {
      title: 'מוכנות נמוכה',
      cue: 'מומלץ יום מנוחה',
      toneClass: 'db-qr-preview--poor',
    },
  };

const ICON_MOON = <Moon size={15} aria-hidden="true" className="shrink-0" />;
const ICON_ENERGY = <Zap size={15} aria-hidden="true" className="shrink-0" />;
const ICON_SORENESS = <Activity size={15} aria-hidden="true" className="shrink-0" />;
const ICON_STRESS = <ShieldCheck size={15} aria-hidden="true" className="shrink-0" />;

interface RatingPillRowProps {
  label: string;
  icon: ReactNode;
  value: ReadinessRating;
  scaleLabels: readonly string[];
  onChange: (next: ReadinessRating) => void;
}

const RatingPillRow = memo(function RatingPillRow({
  label,
  icon,
  value,
  scaleLabels,
  onChange,
}: RatingPillRowProps) {
  const activeText = scaleLabels[value - 1] ?? '';

  return (
    <fieldset className="db-qr-section">
      <legend className="db-qr-section-legend">
        <span className="db-qr-section-head">
          <span className="db-qr-section-title">
            <span className="db-qr-icon-tint">{icon}</span>
            <span>{label}</span>
          </span>
          <span className="db-qr-active-label">{activeText}</span>
        </span>
      </legend>

      <div className="grid grid-cols-5 gap-2">
        {RATINGS.map((rating) => {
          const selected = value === rating;
          const desc = scaleLabels[rating - 1] ?? '';
          return (
            <button
              key={rating}
              type="button"
              aria-pressed={selected}
              aria-label={`${label}: ${rating} מתוך 5, ${desc}`}
              onClick={() => onChange(rating)}
              className={`db-qr-pill ${selected ? 'db-qr-pill--active' : ''} focus-ring ${TACTILE_PRESS}`}
            >
              <span dir="ltr" className="kinetic-number">
                {rating}
              </span>
            </button>
          );
        })}
      </div>

      <div className="db-qr-scale-anchors" aria-hidden="true">
        <span>{scaleLabels[0]}</span>
        <span>{scaleLabels[4]}</span>
      </div>
    </fieldset>
  );
});

export interface QuickReadinessSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Today's existing recovery log when updating an earlier check-in. */
  initialLog?: RecoveryLog | null;
  /** Bumped each time the sheet opens so state resets without an effect. */
  openKey?: number;
  onSave: (entry: Omit<RecoveryLog, 'id' | 'createdAt'>) => Promise<void>;
}

interface QuickReadinessSheetContentProps {
  isOpen: boolean;
  onClose: () => void;
  initialLog: RecoveryLog | null | undefined;
  onSave: (entry: Omit<RecoveryLog, 'id' | 'createdAt'>) => Promise<void>;
}

const QuickReadinessSheetContent = memo(function QuickReadinessSheetContent({
  isOpen,
  onClose,
  initialLog,
  onSave,
}: QuickReadinessSheetContentProps) {
  const [draft, setDraft] = useState<QuickReadinessDraft>(() => createInitialDraft(initialLog));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewScore = useMemo(
    () => calculateRecoveryScore(buildPreviewLog(draft, initialLog)),
    [draft, initialLog]
  );

  const band = BAND_META[previewScore.label];
  const scoreRatio = Math.max(0, Math.min(1, previewScore.overall / 100));

  const adjustSleep = useCallback((delta: number) => {
    setDraft((prev) => ({ ...prev, sleepHours: clampSleepHours(prev.sleepHours + delta) }));
  }, []);

  const handleEnergyChange = useCallback((energyLevel: ReadinessRating) => {
    setDraft((prev) => ({ ...prev, energyLevel }));
  }, []);

  const handleSorenessChange = useCallback((sorenessLevel: ReadinessRating) => {
    setDraft((prev) => ({ ...prev, sorenessLevel }));
  }, []);

  const handleStressChange = useCallback((stressLevel: ReadinessRating) => {
    setDraft((prev) => ({ ...prev, stressLevel }));
  }, []);

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const sleepQuality =
        initialLog && initialLog.sleepHours === draft.sleepHours
          ? initialLog.sleepQuality
          : deriveSleepQuality(draft.sleepHours);
      await onSave({
        date: toLocalDateStr(new Date()),
        sleepHours: draft.sleepHours,
        sleepQuality,
        sorenessLevel: draft.sorenessLevel,
        energyLevel: draft.energyLevel,
        stressLevel: draft.stressLevel,
        tightAreas: initialLog?.tightAreas ?? [],
        ...(initialLog?.notes !== undefined ? { notes: initialLog.notes } : {}),
      });
    } catch {
      setError('שמירת דיווח המוכנות נכשלה. נסו שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={initialLog ? 'עדכון מוכנות יומי' : 'דיווח מוכנות יומי'}
      footer={
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className={`db-qr-save-btn focus-ring whitespace-nowrap ${TACTILE_PRESS}`}
        >
          <Check size={18} strokeWidth={2.4} aria-hidden="true" className="shrink-0" />
          <span>
            {saving ? 'שומר...' : initialLog ? 'עדכון דיווח מוכנות' : 'שמירת דיווח מוכנות'}
          </span>
        </button>
      }
    >
      <div className="space-y-5">
        {/* Live Readiness Preview Header */}
        <output
          aria-live="polite"
          aria-label={`ציון מוכנות משוער ${previewScore.overall} מתוך 100, ${band.title}`}
          className={`db-qr-preview ${band.toneClass}`}
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <span className="db-qr-preview-kicker">ציון מוכנות משוער</span>
              <div className="db-qr-preview-title">{band.title}</div>
              <div className="db-qr-preview-cue">{band.cue}</div>
            </div>
            <div className="db-qr-score-badge">
              <span dir="ltr" className="kinetic-number db-qr-score-num">
                {previewScore.overall}
              </span>
              <span dir="ltr" className="kinetic-number db-qr-score-denom">
                /100
              </span>
            </div>
          </div>

          <div className="db-qr-meter-track" aria-hidden="true">
            <div className="db-qr-meter-fill" style={{ transform: `scaleX(${scoreRatio})` }} />
          </div>
        </output>

        {/* Sleep Duration Quick Picks + ±0.5 Stepper */}
        <fieldset className="db-qr-section">
          <legend className="db-qr-section-legend">
            <span className="db-qr-section-head">
              <span className="db-qr-section-title">
                <span className="db-qr-icon-tint">{ICON_MOON}</span>
                <span>שינה</span>
              </span>
              <span className="db-qr-sleep-readout">
                <span dir="ltr" className="kinetic-number">
                  {draft.sleepHours}
                </span>{' '}
                <span className="db-qr-unit">שע׳</span>
              </span>
            </span>
          </legend>

          <div className="grid grid-cols-4 gap-2">
            {SLEEP_PRESETS.map((preset) => {
              const selected = draft.sleepHours === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${preset} שעות שינה`}
                  onClick={() => setDraft((prev) => ({ ...prev, sleepHours: preset }))}
                  className={`db-qr-pill ${selected ? 'db-qr-pill--active' : ''} focus-ring ${TACTILE_PRESS}`}
                >
                  <span dir="ltr" className="kinetic-number">
                    {preset}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="db-qr-stepper">
            <button
              type="button"
              onClick={() => adjustSleep(-SLEEP_STEP)}
              disabled={draft.sleepHours <= SLEEP_MIN}
              aria-label="הפחתת חצי שעת שינה"
              className={`db-qr-step-btn focus-ring ${TACTILE_PRESS}`}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <span className="db-qr-stepper-value">
              <span dir="ltr" className="kinetic-number">
                {draft.sleepHours}
              </span>{' '}
              <span className="db-qr-unit">שע׳</span>
            </span>
            <button
              type="button"
              onClick={() => adjustSleep(SLEEP_STEP)}
              disabled={draft.sleepHours >= SLEEP_MAX}
              aria-label="הוספת חצי שעת שינה"
              className={`db-qr-step-btn focus-ring ${TACTILE_PRESS}`}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        </fieldset>

        <RatingPillRow
          label="אנרגיה"
          icon={ICON_ENERGY}
          value={draft.energyLevel}
          scaleLabels={ENERGY_LABELS}
          onChange={handleEnergyChange}
        />

        <RatingPillRow
          label="רעננות שרירים"
          icon={ICON_SORENESS}
          value={draft.sorenessLevel}
          scaleLabels={SORENESS_LABELS}
          onChange={handleSorenessChange}
        />

        <RatingPillRow
          label="רמת לחץ"
          icon={ICON_STRESS}
          value={draft.stressLevel}
          scaleLabels={STRESS_LABELS}
          onChange={handleStressChange}
        />

        {error && (
          <p role="alert" className="db-qr-error">
            {error}
          </p>
        )}
      </div>
    </Sheet>
  );
});

export const QuickReadinessSheet = memo(function QuickReadinessSheet({
  isOpen,
  onClose,
  initialLog = null,
  openKey = 0,
  onSave,
}: QuickReadinessSheetProps) {
  return (
    <QuickReadinessSheetContent
      key={openKey}
      isOpen={isOpen}
      onClose={onClose}
      initialLog={initialLog}
      onSave={onSave}
    />
  );
});

export default QuickReadinessSheet;
