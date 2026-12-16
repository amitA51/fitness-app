// ============================================================================
// GearTrackerCard — Compact Running Shoes / Gear Mileage Tracker for /cardio.
// Shows active shoe wear progress (mint -> amber >80% -> coral >95%), supports
// multiple active shoes + retired archive, and opens GearShoeModal inline.
// ============================================================================

import { AlertTriangle, ChevronDown, ChevronUp, Footprints, Pencil, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  type RunningShoe,
  type ShoeWearStatus,
  computeAllShoeMileages,
  useRunningGear,
} from '../../../services/running/gearTracker';
import type { WorkoutSession } from '../../../types';
import { UNIT_KM, formatKm } from '../../../utils/cardio/format';
import { GearShoeModal } from './GearShoeModal';
import '../cardio.css';

export interface GearTrackerCardProps {
  sessions: readonly WorkoutSession[];
}

type ModalMode = { open: false } | { open: true; shoe: RunningShoe | null };

const STATUS_LABEL: Readonly<Record<ShoeWearStatus, string>> = {
  good: 'מצב תקין',
  warn: 'מתקרבות להחלפה',
  replace: 'הגיע הזמן להחליף נעליים',
};

export function GearTrackerCard({ sessions }: GearTrackerCardProps) {
  const shoes = useRunningGear();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showRetired, setShowRetired] = useState(false);
  const [modal, setModal] = useState<ModalMode>({ open: false });

  const summaries = useMemo(() => computeAllShoeMileages(shoes, sessions), [shoes, sessions]);
  const activeSummaries = useMemo(() => summaries.filter((s) => !s.shoe.retired), [summaries]);
  const retiredSummaries = useMemo(() => summaries.filter((s) => s.shoe.retired), [summaries]);

  const featured =
    activeSummaries.find((s) => s.shoe.id === selectedId) ?? activeSummaries[0] ?? null;

  const modalKey = modal.open ? (modal.shoe ? `edit-${modal.shoe.id}` : 'add-new') : 'closed';

  if (shoes.length === 0) {
    return (
      <>
        <section className="cardio-gear-card" aria-label="מעקב נעלי ריצה">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="cardio-tool-trigger-icon" aria-hidden="true">
                <Footprints size={20} />
              </span>
              <div className="grid gap-0.5 min-w-0">
                <h2
                  className="m-0 text-[16px] font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                >
                  נעלי ריצה
                </h2>
                <p className="m-0 text-xs leading-snug" style={{ color: 'var(--fs-muted)' }}>
                  הוסיפו נעלי ריצה למעקב קילומטראז׳
                </p>
              </div>
            </div>

            <button
              type="button"
              className="cardio-gear-action-btn focus-ring shrink-0"
              onClick={() => setModal({ open: true, shoe: null })}
            >
              <Plus size={15} aria-hidden="true" />
              הוספה
            </button>
          </div>
        </section>

        <GearShoeModal
          key={modalKey}
          isOpen={modal.open}
          shoe={modal.open ? modal.shoe : null}
          onClose={() => setModal({ open: false })}
        />
      </>
    );
  }

  return (
    <>
      <section className="cardio-gear-card" aria-label="מעקב נעלי ריצה">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Footprints size={16} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
            <h2
              className="m-0 text-[15px] font-bold"
              style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
            >
              נעלי ריצה
            </h2>
          </div>

          <button
            type="button"
            className="cardio-gear-action-btn focus-ring"
            onClick={() => setModal({ open: true, shoe: null })}
          >
            <Plus size={15} aria-hidden="true" />
            נעליים חדשות
          </button>
        </div>

        {activeSummaries.length > 1 && (
          <fieldset className="cardio-fieldset">
            <legend className="sr-only">בחירת נעליים פעילות</legend>
            <div className="cardio-chips">
              {activeSummaries.map((item) => (
                <button
                  key={item.shoe.id}
                  type="button"
                  className="cardio-chip focus-ring"
                  aria-pressed={featured?.shoe.id === item.shoe.id}
                  onClick={() => setSelectedId(item.shoe.id)}
                >
                  {item.shoe.name}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        {featured ? (
          <div className="grid gap-2.5">
            <div className="flex items-start justify-between gap-2 flex-wrap">
              <div className="grid gap-0.5 min-w-0">
                <div className="flex items-baseline gap-2 flex-wrap">
                  <span
                    className="text-[17px] font-bold"
                    style={{ color: 'var(--fs-heading)', fontFamily: 'var(--font-body)' }}
                  >
                    <bdi>{featured.shoe.name}</bdi>
                  </span>
                  {featured.shoe.brand && (
                    <span className="text-xs font-medium" style={{ color: 'var(--fs-muted)' }}>
                      <bdi>{featured.shoe.brand}</bdi>
                    </span>
                  )}
                </div>
                <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                  {featured.runCount > 0
                    ? `כולל ${featured.runCount} ${featured.runCount === 1 ? 'ריצה' : 'ריצות'} מתועדות (${formatKm(featured.loggedRunKm)} ${UNIT_KM})`
                    : 'הקילומטראז׳ מתעדכן אוטומטית בכל ריצה'}
                </span>
              </div>

              <span className="cardio-gear-badge" data-status={featured.status}>
                {featured.status === 'replace' && <AlertTriangle size={13} aria-hidden="true" />}
                {STATUS_LABEL[featured.status]}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2">
              <div className="inline-flex items-baseline gap-1.5">
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-[20px] font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
                >
                  {formatKm(featured.totalKm)} / {formatKm(featured.shoe.maxKm)}
                </span>
                <span className="text-xs font-semibold" style={{ color: 'var(--fs-muted)' }}>
                  {UNIT_KM}
                </span>
              </div>
              <span
                dir="ltr"
                className="kinetic-number tabular-nums text-sm font-bold"
                style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
              >
                {featured.wearPercent}%
              </span>
            </div>

            <div className="cardio-gear-bar" aria-hidden="true">
              <span
                className="cardio-gear-bar-fill"
                data-status={featured.status}
                style={{ transform: `scaleX(${featured.fillScale})` }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
              <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                {featured.remainingKm > 0 ? (
                  <>
                    נותרו{' '}
                    <strong dir="ltr" className="kinetic-number tabular-nums">
                      {formatKm(featured.remainingKm)}
                    </strong>{' '}
                    {UNIT_KM} עד יעד ההחלפה
                  </>
                ) : (
                  'חרגו מיעד הקילומטראז׳ שהוגדר'
                )}
              </span>

              <button
                type="button"
                className="cardio-gear-action-btn focus-ring"
                aria-label={`עריכת ${featured.shoe.name}`}
                onClick={() => setModal({ open: true, shoe: featured.shoe })}
              >
                <Pencil size={14} aria-hidden="true" />
                עריכה
              </button>
            </div>
          </div>
        ) : (
          <p className="cardio-note m-0 text-sm">
            כל הנעליים הועברו לארכיון. הוסיפו זוג חדש או החזירו זוג מהארכיון לפעילות.
          </p>
        )}

        {retiredSummaries.length > 0 && (
          <div
            className="grid gap-2 pt-1"
            style={{ borderTop: '1px solid var(--color-separator)' }}
          >
            <button
              type="button"
              className="cta-ghost focus-ring min-h-[44px] justify-between w-full px-1 text-xs"
              aria-expanded={showRetired}
              onClick={() => setShowRetired((prev) => !prev)}
            >
              <span>נעליים שיצאו לגמלאות ({retiredSummaries.length})</span>
              {showRetired ? (
                <ChevronUp size={15} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} aria-hidden="true" />
              )}
            </button>

            {showRetired && (
              <ul className="cardio-pred-list" aria-label="ארכיון נעלי ריצה">
                {retiredSummaries.map((item) => (
                  <li key={item.shoe.id} className="cardio-gear-retired-row">
                    <div className="grid gap-0.5 min-w-0">
                      <span
                        className="text-sm font-semibold truncate"
                        style={{ color: 'var(--fs-ink)' }}
                      >
                        <bdi>{item.shoe.name}</bdi>
                      </span>
                      <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                        <span dir="ltr" className="kinetic-number tabular-nums">
                          {formatKm(item.totalKm)} / {formatKm(item.shoe.maxKm)}
                        </span>{' '}
                        {UNIT_KM}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="cardio-gear-action-btn focus-ring shrink-0"
                      onClick={() => setModal({ open: true, shoe: item.shoe })}
                    >
                      עריכה
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <GearShoeModal
        key={modalKey}
        isOpen={modal.open}
        shoe={modal.open ? modal.shoe : null}
        onClose={() => setModal({ open: false })}
      />
    </>
  );
}
