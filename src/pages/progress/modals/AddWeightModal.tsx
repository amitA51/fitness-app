// ============================================================================
// AddWeightModal — body-weight entry sheet.
// ============================================================================
// Refactored onto the foundation <Sheet>: the drag handle, header (title + 44px
// close), scrollable body, sticky footer, focus trap, scroll lock, Esc-to-close
// and backdrop-dismiss all come from Sheet/ModalOverlay. Only the form body and
// the save action remain here. The sheet stays mounted and is driven by
// `isOpen`; form state resets each time it opens.

import { Calendar } from 'lucide-react';
import { memo, useEffect, useId, useState } from 'react';
import { GlassDateReel } from '../../../components/liquid-glass/glass-date-reel';
import { Sheet } from '../../../components/ui/Sheet';
import { TunerRulerPicker } from '../../../components/ui/TunerRulerPicker';
import type { BodyWeightEntry } from '../../../services/bodyStatsService';
import { todayStr } from '../../../utils/dateUtils';

export const AddWeightModal = memo(function AddWeightModal({
  isOpen,
  onSave,
  onClose,
  initialEntry = null,
  suggestedWeight = null,
}: {
  isOpen: boolean;
  onSave: (weight: number, notes: string, date?: string) => Promise<void>;
  onClose: () => void;
  /** When provided, pre-fills the form to edit an existing weigh-in. */
  initialEntry?: BodyWeightEntry | null;
  /** Latest known weigh-in used to centre the FM-dial ruler for new entries. */
  suggestedWeight?: number | null;
}) {
  const [weight, setWeight] = useState('');
  const [date, setDate] = useState(todayStr);
  const [showDateReel, setShowDateReel] = useState(false);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const weightId = useId();
  const dateId = useId();

  // Fresh form on every open (or seed from `initialEntry` when editing).
  useEffect(() => {
    if (isOpen) {
      setWeight(initialEntry ? String(initialEntry.weight) : '');
      setDate(initialEntry?.date?.slice(0, 10) || todayStr());
      setShowDateReel(false);
      setNotes(initialEntry?.notes ?? '');
      setSaving(false);
      setError(null);
    }
  }, [isOpen, initialEntry]);

  // Mirror bodyStatsService validation (0 < weight < 700) so invalid input
  // (e.g. "-5") disables the CTA instead of throwing at save time.
  const parsedWeight = Number.parseFloat(weight);
  const isValidWeight = Number.isFinite(parsedWeight) && parsedWeight > 0 && parsedWeight < 700;
  const isValidDate = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const canSave = !!weight && isValidWeight && isValidDate && !saving;
  const rulerValue = isValidWeight
    ? Math.min(220, Math.max(30, parsedWeight))
    : suggestedWeight && suggestedWeight >= 30 && suggestedWeight <= 220
      ? suggestedWeight
      : 75;
  const today = todayStr();
  const formattedDateLabel =
    date === today
      ? 'היום'
      : new Date(`${date}T12:00:00`).toLocaleDateString('he-IL', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        });

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSave(parsedWeight, notes, date);
    } catch {
      // Inline, below the input — the sheet stays open so the value isn't lost.
      setError('שמירת המשקל נכשלה. נסו שוב.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onClose={onClose}
      title={initialEntry ? 'עריכת שקילה' : 'עדכון משקל'}
      footer={
        <SaveButton
          onClick={handleSave}
          disabled={!canSave}
          saving={saving}
          label={initialEntry ? 'שמירת שינויים' : 'שמירה'}
        />
      }
    >
      <div className="space-y-5">
        <div className="text-center py-4">
          <label
            htmlFor={weightId}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              color: 'var(--fs-muted)',
              marginBottom: 12,
              display: 'block',
              fontWeight: 500,
            }}
          >
            משקל
          </label>
          <input
            id={weightId}
            type="number"
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            placeholder="0.0"
            aria-label="משקל בק״ג"
            style={{
              width: 144,
              textAlign: 'center',
              background: 'transparent',
              color: 'var(--fs-ink)',
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 48,
              borderBottom: '2px solid var(--fs-accent)',
              outline: 'none',
              direction: 'ltr',
            }}
            step="0.1"
            inputMode="decimal"
            enterKeyHint="done"
          />
          <div
            style={{
              fontSize: 18,
              color: 'var(--fs-muted)',
              marginTop: 8,
              fontWeight: 500,
              fontFamily: 'var(--font-body)',
            }}
          >
            ק״ג
          </div>
          <div style={{ marginTop: 16 }}>
            <TunerRulerPicker
              value={rulerValue}
              onChange={(next) => setWeight(next.toFixed(1))}
              min={30}
              max={220}
              step={0.1}
              majorStep={1}
              unit="ק״ג"
              ariaLabel="גלילת סקאלת משקל בק״ג"
            />
          </div>
          {!!weight && !isValidWeight && (
            <p
              role="alert"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--color-error)',
                marginTop: 8,
              }}
            >
              יש להזין משקל בין 0 ל-700 ק״ג
            </p>
          )}
          {error && (
            <p
              role="alert"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--color-error)',
                marginTop: 8,
              }}
            >
              {error}
            </p>
          )}
        </div>
        <div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 8,
            }}
          >
            <label
              htmlFor={dateId}
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                color: 'var(--fs-muted)',
                fontWeight: 600,
              }}
            >
              תאריך השקילה
            </label>
            <button
              type="button"
              onClick={() => setShowDateReel((open) => !open)}
              aria-expanded={showDateReel}
              className="liquid-glass-pill focus-ring inline-flex items-center gap-1.5"
              style={{
                minHeight: 36,
                padding: '4px 12px',
                borderRadius: 9999,
                fontFamily: 'var(--font-body)',
                fontSize: 12.5,
                fontWeight: 600,
                color: 'var(--fs-accent-text)',
                cursor: 'pointer',
              }}
            >
              <Calendar size={13} aria-hidden="true" />
              <span>{formattedDateLabel}</span>
              <span style={{ opacity: 0.7 }}>{showDateReel ? '· סגירה' : '· גלגלת'}</span>
            </button>
          </div>
          {showDateReel ? (
            <div
              className="liquid-glass-rail"
              style={{
                borderRadius: 18,
                padding: '8px 12px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div dir="ltr">
                <GlassDateReel
                  mode="date"
                  locale="he-IL"
                  min="2020-01-01"
                  max={today}
                  value={date}
                  onValueChange={(next) => {
                    if (next) setDate(next.slice(0, 10));
                  }}
                  aria-label="בחירת תאריך השקילה"
                />
              </div>
              {date !== today && (
                <button
                  type="button"
                  onClick={() => setDate(today)}
                  className="liquid-glass-pill focus-ring"
                  style={{
                    minHeight: 36,
                    padding: '4px 14px',
                    borderRadius: 9999,
                    fontFamily: 'var(--font-body)',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--fs-ink)',
                    cursor: 'pointer',
                  }}
                >
                  חזרה להיום
                </button>
              )}
            </div>
          ) : (
            <input
              id={dateId}
              type="date"
              value={date}
              max={today}
              onChange={(e) => setDate(e.target.value)}
              aria-label="תאריך השקילה"
              style={{
                width: '100%',
                minHeight: 44,
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                borderRadius: 12,
                padding: '10px 14px',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                outline: 'none',
              }}
            />
          )}
        </div>
        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="הערות (אופציונלי)"
          aria-label="הערות"
          style={{
            width: '100%',
            background: 'var(--fs-surface-2)',
            border: '1px solid var(--color-border)',
            borderRadius: 12,
            padding: '14px 16px',
            color: 'var(--fs-ink)',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            outline: 'none',
          }}
        />
      </div>
    </Sheet>
  );
});

/** Shared sharp primary save action used by the three Add* sheets. */
export function SaveButton({
  onClick,
  disabled,
  saving,
  label,
}: {
  onClick: () => void;
  disabled: boolean;
  saving: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="transition-transform active:scale-[0.98] motion-reduce:active:scale-100 disabled:active:scale-100"
      style={{
        width: '100%',
        padding: 16,
        minHeight: 44,
        borderRadius: 12,
        background: disabled ? 'var(--fs-surface-2)' : 'var(--btn-primary-bg)',
        color: disabled ? 'var(--fs-muted)' : 'var(--btn-primary-text)',
        fontFamily: 'var(--font-display)',
        fontWeight: 600,
        fontSize: 16,
        border: 'none',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {saving ? 'שומרים…' : label}
    </button>
  );
}

export default AddWeightModal;
