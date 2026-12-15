// ============================================================================
// BuilderConfigView — 4-group chip selector + note + status/error states
// ============================================================================

import { AlertTriangle, Dumbbell, Loader2, RotateCcw } from 'lucide-react';
import { memo } from 'react';
import { translateMuscle } from '../../../constants/muscleNames';
import {
  EQUIPMENT_ACCESS_LABELS_HE,
  GOAL_LABELS_HE,
  STRENGTH_MUSCLE_KEYS,
  WORKOUT_BUILDER_NOTE_MAX_CHARS,
  type WorkoutBuilderDuration,
  type WorkoutBuilderEquipment,
  type WorkoutBuilderGoal,
} from '../../../services/ai/workoutBuilder';
import type { TrainingLoadResult } from '../../../services/trainingLoadService';
import {
  DURATION_OPTIONS,
  EQUIPMENT_OPTIONS,
  GOAL_OPTIONS,
  type MuscleStatusSummary,
} from './builderHelpers';

interface BuilderConfigViewProps {
  noteInputId: string;
  consentDescId: string;
  trainingLoad: TrainingLoadResult | null;
  muscleStatuses: MuscleStatusSummary;
  goal: WorkoutBuilderGoal;
  targetMuscles: string[];
  durationMinutes: WorkoutBuilderDuration;
  equipment: WorkoutBuilderEquipment;
  note: string;
  canUseOnlineAi: boolean;
  consented: boolean;
  generating: boolean;
  error: string | null;
  onSelectGoal: (goal: WorkoutBuilderGoal) => void;
  onToggleMuscle: (key: string) => void;
  onSelectDuration: (mins: WorkoutBuilderDuration) => void;
  onSelectEquipment: (opt: WorkoutBuilderEquipment) => void;
  onChangeNote: (value: string) => void;
  onRetryAi: () => void;
}

export const BuilderConfigView = memo(function BuilderConfigView({
  noteInputId,
  consentDescId,
  trainingLoad,
  muscleStatuses,
  goal,
  targetMuscles,
  durationMinutes,
  equipment,
  note,
  canUseOnlineAi,
  consented,
  generating,
  error,
  onSelectGoal,
  onToggleMuscle,
  onSelectDuration,
  onSelectEquipment,
  onChangeNote,
  onRetryAi,
}: BuilderConfigViewProps) {
  return (
    <>
      {trainingLoad?.recommendation === 'deload' && (
        <output className="ai-builder-notice">
          <AlertTriangle
            size={16}
            aria-hidden="true"
            style={{ color: 'var(--fs-warn)', flexShrink: 0, marginTop: 2 }}
          />
          <span>
            מדד העומס מצביע על עייפות מצטברת: נפח הסטים יופחת אוטומטית בכ־
            <span className="kinetic-number" dir="ltr">
              20%
            </span>{' '}
            (דלואד) כדי לשמור על התאוששות.
          </span>
        </output>
      )}

      {/* 1. Goal */}
      <section aria-label="מטרת האימון" className="space-y-2">
        <div className="ai-label-section">מטרה</div>
        <fieldset aria-label="בחירת מטרה" className="ai-fieldset grid grid-cols-2 gap-2">
          {GOAL_OPTIONS.map((opt) => {
            const selected = goal === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectGoal(opt)}
                className={
                  selected
                    ? 'ai-builder-chip ai-builder-chip--selected px-3 py-2 text-center focus-ring'
                    : 'ai-builder-chip px-3 py-2 text-center focus-ring'
                }
              >
                {GOAL_LABELS_HE[opt]}
              </button>
            );
          })}
        </fieldset>
      </section>

      {/* 2. Target Muscles */}
      <section aria-label="קבוצות שריר" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="ai-label-section">קבוצות שריר</span>
          <span className="ai-caption">נבחרו אוטומטית לפי התאוששות</span>
        </div>
        <fieldset aria-label="בחירת קבוצות שריר" className="ai-fieldset grid grid-cols-3 gap-2">
          {STRENGTH_MUSCLE_KEYS.map((key) => {
            const selected = targetMuscles.includes(key);
            const statusInfo = muscleStatuses[key];
            const isFatigued = statusInfo?.status === 'fatigued' || Boolean(statusInfo?.isTight);
            const isNeglected = statusInfo?.status === 'neglected' && !isFatigued;
            const label = translateMuscle(key);
            const chipClasses = [
              'ai-builder-chip ai-builder-chip--compact px-2.5 py-2 flex flex-col items-center justify-center gap-0.5 focus-ring',
              selected ? 'ai-builder-chip--selected' : '',
              !selected && isFatigued ? 'ai-builder-chip--fatigued' : '',
            ]
              .filter(Boolean)
              .join(' ');

            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                aria-label={isFatigued ? `${label}, עייף` : label}
                onClick={() => onToggleMuscle(key)}
                className={chipClasses}
              >
                <span>{label}</span>
                {isFatigued && (
                  <span
                    className="ai-builder-tag inline-flex items-center gap-0.5"
                    style={{ color: selected ? 'var(--nav-pill-text)' : 'var(--fs-ink)' }}
                  >
                    <AlertTriangle
                      size={11}
                      aria-hidden="true"
                      style={{ color: selected ? 'var(--nav-pill-text)' : 'var(--fs-warn)' }}
                    />
                    עייף
                  </span>
                )}
                {!isFatigued && isNeglected && (
                  <span
                    className="ai-builder-tag"
                    style={{
                      fontWeight: 600,
                      color: selected ? 'var(--nav-pill-text)' : 'var(--fs-accent-text)',
                    }}
                  >
                    רענן
                  </span>
                )}
              </button>
            );
          })}
        </fieldset>
      </section>

      {/* 3. Duration */}
      <section aria-label="משך האימון" className="space-y-2">
        <div className="ai-label-section">משך האימון</div>
        <fieldset aria-label="בחירת משך אימון" className="ai-fieldset grid grid-cols-4 gap-2">
          {DURATION_OPTIONS.map((mins) => {
            const selected = durationMinutes === mins;
            return (
              <button
                key={mins}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectDuration(mins)}
                className={
                  selected
                    ? 'ai-builder-chip ai-builder-chip--selected ai-builder-chip--compact p-2 text-center focus-ring'
                    : 'ai-builder-chip ai-builder-chip--compact p-2 text-center focus-ring'
                }
              >
                <span className="kinetic-number" dir="ltr">
                  {mins}
                </span>{' '}
                דק׳
              </button>
            );
          })}
        </fieldset>
      </section>

      {/* 4. Equipment */}
      <section aria-label="ציוד זמין" className="space-y-2">
        <div className="flex items-center gap-1.5">
          <Dumbbell size={14} style={{ color: 'var(--fs-muted)' }} aria-hidden="true" />
          <span className="ai-label-section">ציוד זמין</span>
        </div>
        <fieldset aria-label="בחירת ציוד זמין" className="ai-fieldset grid grid-cols-2 gap-2">
          {EQUIPMENT_OPTIONS.map((opt) => {
            const selected = equipment === opt;
            return (
              <button
                key={opt}
                type="button"
                aria-pressed={selected}
                onClick={() => onSelectEquipment(opt)}
                className={
                  selected
                    ? 'ai-builder-chip ai-builder-chip--selected ai-builder-chip--sm px-3 py-2 text-center focus-ring'
                    : 'ai-builder-chip ai-builder-chip--sm px-3 py-2 text-center focus-ring'
                }
              >
                {EQUIPMENT_ACCESS_LABELS_HE[opt]}
              </button>
            );
          })}
        </fieldset>
      </section>

      {/* Optional 1-line note */}
      <section className="space-y-1.5">
        <label htmlFor={noteInputId} className="ai-label-section">
          הערה או מגבלה (אופציונלי)
        </label>
        <input
          id={noteInputId}
          type="text"
          dir="auto"
          maxLength={WORKOUT_BUILDER_NOTE_MAX_CHARS}
          value={note}
          onChange={(e) => onChangeNote(e.target.value)}
          placeholder="לדוגמה: בלי לחץ על הברכיים"
          className="ai-builder-input focus-ring"
        />
      </section>

      {/* Consent disclosure (App Store 5.1.2(i)) when online AI is ready */}
      {canUseOnlineAi && !consented && (
        <p id={consentDescId} className="ai-builder-disclosure">
          כדי לבנות אימון עם AI, המטרה, השרירים שבחרתם, הציוד, מדד העומס וההערה נשלחים לשירות בינה
          מלאכותית חיצוני. השם והמייל שלכם לא נשלחים.
        </p>
      )}

      {!canUseOnlineAi && (
        <p className="ai-body-muted" style={{ fontSize: 12.5 }}>
          בנייה מהירה מהספרייה עובדת מיד גם בלי חיבור או חשבון, ובוחרת תרגילים מאוזנים שמתאימים
          לציוד ולזמן שלכם.
        </p>
      )}

      {/* Loading state */}
      {generating && (
        <output aria-live="polite" className="ai-builder-loading">
          <Loader2
            size={17}
            className="animate-spin motion-reduce:animate-none"
            style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            aria-hidden="true"
          />
          בונים עבורכם תוכנית אימון מתוך הספרייה…
        </output>
      )}

      {/* Error state with Retry */}
      {error && !generating && (
        <div role="alert" className="ai-builder-error">
          <span className="ai-error-text font-semibold" style={{ fontSize: 13 }}>
            {error}
          </span>
          {canUseOnlineAi && (
            <button
              type="button"
              onClick={onRetryAi}
              className="ai-btn-link self-start focus-ring"
              style={{ fontSize: 13, fontWeight: 700 }}
            >
              <RotateCcw size={14} aria-hidden="true" />
              נסו שוב
            </button>
          )}
        </div>
      )}
    </>
  );
});
