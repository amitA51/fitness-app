import { ActivityIcon } from '../../../components/cardio/ActivityIcon';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import type { CardioActivity } from '../../../types';
import { cardioPace, formatClock, formatKm } from '../../../utils/cardio/format';
import { CardioEntryForm, type CardioFormValues } from '../components/CardioEntryForm';
import { secToDurationParts } from '../components/durationParts';

const TACTILE_CLS =
  'transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100';

interface LiveFinishViewProps {
  activity: CardioActivity;
  activityLabel: string;
  usesGps: boolean;
  movingSec: number;
  distanceKm: number;
  elevationGainM: number;
  lapsCount: number;
  weightKg: number | null;
  saving: boolean;
  saveError: string | null;
  confirmExit: boolean;
  onSave: (values: CardioFormValues) => void;
  onReopen: () => void;
  onRequestDelete: () => void;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
}

export function LiveFinishView({
  activity,
  activityLabel,
  usesGps,
  movingSec,
  distanceKm,
  elevationGainM,
  lapsCount,
  weightKg,
  saving,
  saveError,
  confirmExit,
  onSave,
  onReopen,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}: LiveFinishViewProps) {
  const finishAvgPace = usesGps ? cardioPace(activity, distanceKm, movingSec) : null;

  return (
    <div className="cardio-live min-h-screen min-h-[100dvh]" dir="rtl" lang="he">
      <div className="cardio-live-top">
        <h1 className="cardio-live-title">סיכום {activityLabel}</h1>
      </div>
      <div className="cardio-live-body cardio-live-body--narrow">
        <section data-atmo="cardio" aria-label="סיכום מדידה" className="atmo-hero-card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="atmo-pill">
              <ActivityIcon activity={activity} size={14} />
              {activityLabel}
            </span>
            {lapsCount > 0 && (
              <span
                className="text-xs font-semibold"
                style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
              >
                <span className="kinetic-number tabular-nums" dir="ltr">
                  {lapsCount}
                </span>{' '}
                {lapsCount === 1 ? 'הקפה' : 'הקפות'}
              </span>
            )}
          </div>
          <ul
            className="atmo-kpi-tray list-none m-0 p-0"
            aria-label="סיכום מדדי אימון"
            style={{
              gridTemplateColumns:
                usesGps && distanceKm > 0
                  ? finishAvgPace
                    ? 'repeat(3, minmax(0, 1fr))'
                    : 'repeat(2, minmax(0, 1fr))'
                  : '1fr',
            }}
          >
            <li className="atmo-kpi-cell">
              <span className="cardio-live-label">זמן פעיל</span>
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-xl font-bold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
              >
                {formatClock(movingSec)}
              </span>
            </li>
            {usesGps && distanceKm > 0 && (
              <li className="atmo-kpi-cell">
                <span className="cardio-live-label">מרחק</span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-xl font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                >
                  {formatKm(distanceKm)}
                </span>
              </li>
            )}
            {finishAvgPace && (
              <li className="atmo-kpi-cell">
                <span className="cardio-live-label">ממוצע</span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-xl font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                >
                  {finishAvgPace.value}
                </span>
              </li>
            )}
          </ul>
        </section>

        <CardioEntryForm
          activity={activity}
          showWhen={false}
          initial={{
            durationParts: secToDurationParts(movingSec),
            distanceKm: usesGps && distanceKm > 0 ? distanceKm : null,
            elevationGainM: elevationGainM > 0 ? elevationGainM : null,
          }}
          weightKg={weightKg}
          submitLabel="שמירה"
          saving={saving}
          saveError={saveError}
          onSubmit={onSave}
          secondary={{ label: 'חזרה לאימון', onClick: onReopen }}
        />
        <button
          type="button"
          className={`cta-ghost focus-ring min-h-[48px] mb-6 ${TACTILE_CLS}`}
          style={{ color: 'var(--color-error-fg)' }}
          onClick={onRequestDelete}
        >
          מחיקת האימון
        </button>
      </div>
      <ConfirmDialog
        isOpen={confirmExit}
        variant="danger"
        title="למחוק את האימון?"
        description="מה שנמדד לא יישמר."
        confirmLabel="מחיקה"
        cancelLabel="ביטול"
        onConfirm={onConfirmDelete}
        onCancel={onCancelDelete}
      />
    </div>
  );
}
