// ============================================================================
// GearShoeModal — Add, edit, retire, or delete a running shoe profile.
// ============================================================================

import { Archive, RotateCcw, Trash2, X } from 'lucide-react';
import { useId, useReducer } from 'react';
import { ModalOverlay } from '../../../components/ui/ModalOverlay';
import {
  DEFAULT_SHOE_MAX_KM,
  MAX_SHOE_MAX_KM,
  MAX_STARTING_KM,
  MIN_SHOE_MAX_KM,
  type RunningShoe,
  addShoe,
  deleteShoe,
  setShoeRetired,
  updateShoe,
} from '../../../services/running/gearTracker';
import { UNIT_KM, parseDecimal } from '../../../utils/cardio/format';
import { todayIso } from '../coach/coachFormat';
import '../cardio.css';

export interface GearShoeModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Shoe to edit, or null to create a new shoe. */
  shoe: RunningShoe | null;
}

interface ShoeFormState {
  name: string;
  brand: string;
  startingKm: string;
  maxKm: string;
  addedAt: string;
  submitted: boolean;
  confirmDelete: boolean;
}

type ShoeFormAction =
  | {
      type: 'SET_FIELD';
      field: 'name' | 'brand' | 'startingKm' | 'maxKm' | 'addedAt';
      value: string;
    }
  | { type: 'SUBMIT' }
  | { type: 'SET_CONFIRM_DELETE'; value: boolean };

const LIMIT_PRESETS = [500, 600, 800] as const;

function createInitialState(shoe: RunningShoe | null): ShoeFormState {
  if (shoe) {
    return {
      name: shoe.name,
      brand: shoe.brand ?? '',
      startingKm: String(shoe.startingKm),
      maxKm: String(shoe.maxKm),
      addedAt: shoe.addedAt,
      submitted: false,
      confirmDelete: false,
    };
  }
  return {
    name: '',
    brand: '',
    startingKm: '0',
    maxKm: String(DEFAULT_SHOE_MAX_KM),
    addedAt: todayIso(),
    submitted: false,
    confirmDelete: false,
  };
}

function shoeFormReducer(state: ShoeFormState, action: ShoeFormAction): ShoeFormState {
  switch (action.type) {
    case 'SET_FIELD':
      return { ...state, [action.field]: action.value };
    case 'SUBMIT':
      return { ...state, submitted: true };
    case 'SET_CONFIRM_DELETE':
      return { ...state, confirmDelete: action.value };
  }
}

function parseNonNegativeKm(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed === '0') return 0;
  const parsed = parseDecimal(trimmed);
  if (parsed === null || parsed > MAX_STARTING_KM) return null;
  return parsed;
}

interface ShoeManageActionsProps {
  retired: boolean;
  confirmDelete: boolean;
  onToggleRetire: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

function ShoeManageActions({
  retired,
  confirmDelete,
  onToggleRetire,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: ShoeManageActionsProps) {
  const confirmId = useId();

  return (
    <div className="grid gap-2 pt-1">
      <button
        type="button"
        className="cta-secondary focus-ring min-h-[44px]"
        onClick={onToggleRetire}
      >
        {retired ? (
          <>
            <RotateCcw size={16} aria-hidden="true" />
            החזרה לפעילות
          </>
        ) : (
          <>
            <Archive size={16} aria-hidden="true" />
            הוצאה לגמלאות
          </>
        )}
      </button>

      {confirmDelete ? (
        <section className="rc-confirm" aria-labelledby={confirmId}>
          <p
            id={confirmId}
            className="m-0 text-sm font-semibold"
            style={{ color: 'var(--fs-ink)' }}
          >
            למחוק את הנעליים האלו מהמעקב?
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="cta-secondary focus-ring rc-danger flex-1 min-h-[44px]"
              onClick={onConfirmDelete}
            >
              כן, למחוק
            </button>
            <button
              type="button"
              className="cta-secondary focus-ring flex-1 min-h-[44px]"
              onClick={onCancelDelete}
            >
              השארה
            </button>
          </div>
        </section>
      ) : (
        <button
          type="button"
          className="cta-ghost focus-ring rc-danger min-h-[44px] justify-self-start px-1"
          onClick={onRequestDelete}
        >
          <Trash2 size={15} aria-hidden="true" />
          מחיקת נעליים
        </button>
      )}
    </div>
  );
}

export function GearShoeModal({ isOpen, onClose, shoe }: GearShoeModalProps) {
  const uid = useId();
  const titleId = `${uid}-shoe-title`;
  const [state, dispatch] = useReducer(shoeFormReducer, shoe, createInitialState);

  const trimmedName = state.name.trim();
  const parsedStartKm = parseNonNegativeKm(state.startingKm);
  const parsedMaxKm = parseDecimal(state.maxKm);

  const nameError = !trimmedName ? 'נא להזין שם דגם לנעליים.' : null;
  const startError =
    parsedStartKm === null ? `קילומטראז׳ התחלתי חייב להיות בין 0 ל-${MAX_STARTING_KM} ק״מ.` : null;
  const maxError =
    parsedMaxKm === null || parsedMaxKm < MIN_SHOE_MAX_KM || parsedMaxKm > MAX_SHOE_MAX_KM
      ? `יעד החלפה חייב להיות בין ${MIN_SHOE_MAX_KM} ל-${MAX_SHOE_MAX_KM} ק״מ.`
      : null;

  const handleSave = () => {
    dispatch({ type: 'SUBMIT' });
    if (nameError || startError || maxError || parsedStartKm === null || parsedMaxKm === null) {
      return;
    }

    const brand = state.brand.trim();
    if (shoe) {
      updateShoe(shoe.id, {
        name: trimmedName,
        brand,
        startingKm: parsedStartKm,
        maxKm: Math.round(parsedMaxKm),
        addedAt: state.addedAt,
      });
    } else {
      addShoe({
        name: trimmedName,
        ...(brand ? { brand } : {}),
        startingKm: parsedStartKm,
        maxKm: Math.round(parsedMaxKm),
        addedAt: state.addedAt,
      });
    }
    onClose();
  };

  return (
    <ModalOverlay
      isOpen={isOpen}
      onClose={onClose}
      variant="bottomSheet"
      desktopMode="dialog"
      desktopSize="md"
      ariaLabelledBy={titleId}
    >
      <div
        className="sheet-surface flex flex-col w-full rounded-t-[var(--radius-2xl)] lg:rounded-[var(--radius-2xl)] lg:max-h-[86dvh] overflow-hidden"
        style={{ maxHeight: '88dvh' }}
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
          <h2
            id={titleId}
            data-sheet-drag-handle
            className="m-0 text-[19px] font-semibold tracking-[-0.02em] text-start"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            {shoe ? 'עריכת נעלי ריצה' : 'הוספת נעלי ריצה'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת חלון נעלי הריצה"
            className="sheet-close-btn focus-ring"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div
          className="overflow-y-auto px-5 py-4 grid gap-4"
          style={{ flex: '1 1 auto', minHeight: 0, overscrollBehavior: 'contain' }}
        >
          <div className="cardio-field">
            <label htmlFor={`${uid}-name`} className="cardio-label">
              שם הדגם
            </label>
            <input
              id={`${uid}-name`}
              className={`input${state.submitted && nameError ? ' input-error' : ''}`}
              autoComplete="off"
              placeholder="למשל Pegasus 41 או Clifton 9"
              value={state.name}
              onChange={(e) =>
                dispatch({ type: 'SET_FIELD', field: 'name', value: e.target.value })
              }
              aria-label="שם הדגם"
              aria-invalid={state.submitted && nameError ? true : undefined}
              aria-describedby={state.submitted && nameError ? `${uid}-name-err` : undefined}
            />
            {state.submitted && nameError && (
              <p id={`${uid}-name-err`} className="cardio-error" role="alert">
                {nameError}
              </p>
            )}
          </div>

          <div className="cardio-field">
            <label htmlFor={`${uid}-brand`} className="cardio-label">
              מותג (לא חובה)
            </label>
            <input
              id={`${uid}-brand`}
              className="input"
              autoComplete="off"
              placeholder="למשל Nike, ASICS, Hoka"
              aria-label="מותג (לא חובה)"
              value={state.brand}
              onChange={(e) =>
                dispatch({ type: 'SET_FIELD', field: 'brand', value: e.target.value })
              }
            />
          </div>

          <div className="cardio-row">
            <div className="cardio-field">
              <label htmlFor={`${uid}-start-km`} className="cardio-label">
                קילומטראז׳ התחלתי
              </label>
              <div className="cardio-unit-input" dir="ltr">
                <input
                  id={`${uid}-start-km`}
                  className={`input${state.submitted && startError ? ' input-error' : ''}`}
                  inputMode="decimal"
                  autoComplete="off"
                  aria-label="קילומטראז׳ התחלתי"
                  value={state.startingKm}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_FIELD',
                      field: 'startingKm',
                      value: e.target.value.replace(/[^\d.,]/g, ''),
                    })
                  }
                  aria-invalid={state.submitted && startError ? true : undefined}
                />
                <span className="cardio-unit">{UNIT_KM}</span>
              </div>
              {state.submitted && startError && (
                <p className="cardio-error" role="alert">
                  {startError}
                </p>
              )}
            </div>

            <div className="cardio-field">
              <label htmlFor={`${uid}-max-km`} className="cardio-label">
                יעד החלפה
              </label>
              <div className="cardio-unit-input" dir="ltr">
                <input
                  id={`${uid}-max-km`}
                  className={`input${state.submitted && maxError ? ' input-error' : ''}`}
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label="יעד החלפה"
                  value={state.maxKm}
                  onChange={(e) =>
                    dispatch({
                      type: 'SET_FIELD',
                      field: 'maxKm',
                      value: e.target.value.replace(/\D/g, '').slice(0, 4),
                    })
                  }
                  aria-invalid={state.submitted && maxError ? true : undefined}
                />
                <span className="cardio-unit">{UNIT_KM}</span>
              </div>
              {state.submitted && maxError && (
                <p className="cardio-error" role="alert">
                  {maxError}
                </p>
              )}
            </div>
          </div>

          <fieldset className="cardio-fieldset">
            <legend className="sr-only">יעדי החלפה נפוצים</legend>
            <div className="cardio-chips">
              {LIMIT_PRESETS.map((km) => (
                <button
                  key={km}
                  type="button"
                  className="cardio-chip focus-ring"
                  aria-pressed={Number(state.maxKm) === km}
                  onClick={() => dispatch({ type: 'SET_FIELD', field: 'maxKm', value: String(km) })}
                >
                  <span dir="ltr" className="kinetic-number">
                    {km}
                  </span>{' '}
                  {UNIT_KM}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="cardio-field">
            <label htmlFor={`${uid}-added-at`} className="cardio-label">
              תאריך תחילת שימוש
            </label>
            <input
              id={`${uid}-added-at`}
              type="date"
              dir="ltr"
              className="input"
              aria-label="תאריך תחילת שימוש"
              value={state.addedAt}
              onChange={(e) =>
                dispatch({ type: 'SET_FIELD', field: 'addedAt', value: e.target.value })
              }
            />
            <span className="cardio-hint">
              כל ריצה שתירשם מתאריך זה והלאה תתווסף אוטומטית לקילומטראז׳ הנעליים.
            </span>
          </div>

          {shoe && (
            <ShoeManageActions
              retired={shoe.retired}
              confirmDelete={state.confirmDelete}
              onToggleRetire={() => {
                setShoeRetired(shoe.id, !shoe.retired);
                onClose();
              }}
              onRequestDelete={() => dispatch({ type: 'SET_CONFIRM_DELETE', value: true })}
              onCancelDelete={() => dispatch({ type: 'SET_CONFIRM_DELETE', value: false })}
              onConfirmDelete={() => {
                deleteShoe(shoe.id);
                onClose();
              }}
            />
          )}
        </div>

        <div
          className="px-5 pt-3 shrink-0 grid gap-1.5"
          style={{
            borderTop: '1px solid var(--color-separator)',
            paddingBottom: 'calc(var(--space-4) + env(safe-area-inset-bottom, 0px))',
            background: 'var(--fs-surface)',
          }}
        >
          <button
            type="button"
            className="start-workout-btn focus-ring min-h-[48px]"
            onClick={handleSave}
          >
            {shoe ? 'שמירת שינויים' : 'שמירת נעליים'}
          </button>
          <button type="button" className="cta-ghost focus-ring min-h-[44px]" onClick={onClose}>
            ביטול
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}
