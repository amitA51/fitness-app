// ============================================================================
// MuscleRecoveryHeatmap — Interactive Front + Back Per-Muscle Recovery Heatmap
// ============================================================================
// Orchestrates anatomical SVG figures (`MuscleHeatmapFigure`), recovery legend
// (`MuscleHeatmapLegend`), inline detail panel (`MuscleDetailCard`), quick
// muscle filter chips, and daily ready-to-train recommendations.
// ============================================================================

import { m } from 'framer-motion';
import { Activity, Dumbbell, Sparkles } from 'lucide-react';
import type React from 'react';
import { memo, useCallback, useMemo, useState } from 'react';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  type MuscleRecoveryItem,
  computeMuscleRecovery,
} from '../../services/analytics/muscleRecovery';
import type { WorkoutSession } from '../../types';
import { useHighContrast } from '../charts/useHighContrast';
import { ActionLink, MuscleDetailCard } from './MuscleDetailCard';
import { MuscleHeatmapFigure } from './MuscleHeatmapFigure';
import { MuscleHeatmapLegend } from './MuscleHeatmapLegend';
import './muscle-heatmap.css';
import {
  STATUS_SHORT_HE,
  type ViewSide,
  getOverallRecoveryStatus,
  orderMuscleChips,
  statusBadgeBg,
  statusBadgeBorder,
  statusSwatchColor,
} from './muscleHeatmapData';
import type { MuscleRegion } from './muscleMapData';

export interface MuscleRecoveryHeatmapProps {
  /** Completed (or mixed) workout sessions; the engine filters completed workouts from the last 7d. */
  sessions?: readonly WorkoutSession[] | undefined;
  /** Optional clock override for deterministic rendering and tests. */
  now?: Date;
  /** Optional initially expanded muscle region. */
  initialSelected?: MuscleRegion | null;
  /** Optional callback fired when a muscle region is selected or cleared. */
  onSelectMuscle?: (muscle: MuscleRecoveryItem | null) => void;
  className?: string;
}

const EMPTY_SESSIONS: readonly WorkoutSession[] = [];

const SIDE_TABS: readonly { id: ViewSide; label: string }[] = [
  { id: 'front', label: 'חזית' },
  { id: 'back', label: 'גב' },
];

export const MuscleRecoveryHeatmap = memo(function MuscleRecoveryHeatmap({
  sessions = EMPTY_SESSIONS,
  now,
  initialSelected = null,
  onSelectMuscle,
  className,
}: MuscleRecoveryHeatmapProps) {
  const reduced = useReducedMotion();
  const highContrast = useHighContrast();
  const isWide = useMediaQuery('(min-width: 640px)');

  const [activeSide, setActiveSide] = useState<ViewSide>('front');
  const [selectedRegion, setSelectedRegion] = useState<MuscleRegion | null>(initialSelected);
  const [showAllChips, setShowAllChips] = useState(false);

  const report = useMemo(() => computeMuscleRecovery(sessions, now), [sessions, now]);
  const selectedItem = selectedRegion ? report.byId[selectedRegion] : null;

  const handleSelectRegion = useCallback(
    (region: MuscleRegion, syncSide = false) => {
      setSelectedRegion((prev) => {
        const next = prev === region ? null : region;
        onSelectMuscle?.(next ? report.byId[next] : null);
        return next;
      });
      if (syncSide) {
        const item = report.byId[region];
        if (item.side === 'front' || item.side === 'back') {
          setActiveSide(item.side);
        }
      }
    },
    [onSelectMuscle, report.byId]
  );

  const handleFigureSelect = useCallback(
    (region: MuscleRegion) => {
      handleSelectRegion(region, false);
    },
    [handleSelectRegion]
  );

  const handleClearSelection = useCallback(() => {
    setSelectedRegion(null);
    onSelectMuscle?.(null);
  }, [onSelectMuscle]);

  const handleSideKeyDown = useCallback((e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveSide((prev) => (prev === 'front' ? 'back' : 'front'));
    }
  }, []);

  const orderedChips = useMemo(() => orderMuscleChips(report.muscles), [report.muscles]);
  const visibleChips = showAllChips ? orderedChips : orderedChips.slice(0, 6);
  const topReady = useMemo(() => report.readyToTrain.slice(0, 5), [report.readyToTrain]);
  const overallStatus = getOverallRecoveryStatus(report.overallScore);

  const cardClass = [
    'mrh-card',
    highContrast ? 'mrh-card--hc' : '',
    reduced ? 'mrh-reduced' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <section dir="rtl" aria-label="מפת התאוששות שרירים" className={cardClass}>
      {/* Header */}
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <Activity size={16} aria-hidden="true" className="mrh-header-icon" />
            <h3 className="mrh-title">מפת התאוששות שרירים</h3>
          </div>
          <p className="mrh-subtitle">
            {report.hasRecentWorkouts
              ? 'הערכת עומס והתאוששות לפי 7 הימים האחרונים'
              : 'מעקב אוטומטי אחר התאוששות כל קבוצת שרירים'}
          </p>
        </div>

        {report.hasRecentWorkouts && (
          <div
            className="shrink-0 flex flex-col items-end"
            aria-label={`מוכנות כללית: ${report.overallScore}%`}
          >
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 mrh-overall-badge"
              style={{
                background: statusBadgeBg(overallStatus),
                border: `1px solid ${statusBadgeBorder(overallStatus)}`,
              }}
            >
              <span
                aria-hidden="true"
                className="size-2 rounded-full shrink-0"
                style={{ background: statusSwatchColor(overallStatus) }}
              />
              <span dir="ltr" className="kinetic-number font-bold mrh-overall-score">
                {report.overallScore}%
              </span>
            </span>
            <span className="mrh-overall-caption">מוכנות כללית</span>
          </div>
        )}
      </div>

      {/* Empty State for brand-new users */}
      {!report.hasRecentWorkouts ? (
        <div
          className="flex flex-col items-center text-center py-4 px-2 gap-4"
          data-testid="muscle-recovery-empty"
        >
          <div className="flex items-center justify-center gap-6 w-full max-w-[260px]">
            <MuscleHeatmapFigure
              side="front"
              caption="חזית"
              byId={report.byId}
              selectedRegion={null}
              onSelect={handleFigureSelect}
              reduced={reduced}
              highContrast={highContrast}
              decorativeOnly
            />
            <MuscleHeatmapFigure
              side="back"
              caption="גב"
              byId={report.byId}
              selectedRegion={null}
              onSelect={handleFigureSelect}
              reduced={reduced}
              highContrast={highContrast}
              decorativeOnly
            />
          </div>

          <div className="max-w-[320px] space-y-1.5">
            <p className="mrh-empty-title">מפת השרירים תתעדכן לאחר האימון הראשון</p>
            <p className="mrh-empty-body">
              אחרי תיעוד אימון כוח, כל קבוצת שרירים תיצבע אוטומטית לפי נפח הסטים וזמן ההתאוששות שלה
              כדי לעזור לבחור מה לאמן היום.
            </p>
          </div>

          <ActionLink
            to="/templates"
            className="focus-ring inline-flex items-center justify-center gap-2 rounded-full px-6 font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 mrh-cta-link"
          >
            <Dumbbell size={16} aria-hidden="true" />
            <span>בחירת תבנית אימון</span>
          </ActionLink>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Mobile Front / Back Segmented Toggle */}
          {!isWide && (
            <div
              role="tablist"
              aria-label="בחירת צד הגוף"
              className="grid grid-cols-2 gap-1 p-1 rounded-full mrh-tablist"
            >
              {SIDE_TABS.map((tab) => {
                const active = activeSide === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveSide(tab.id)}
                    onKeyDown={handleSideKeyDown}
                    className={`focus-ring rounded-full font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 mrh-tab${active ? ' mrh-tab--active' : ''}`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          )}

          {/* Legend */}
          <MuscleHeatmapLegend highContrast={highContrast} />

          {/* Interactive SVG Body Map */}
          {isWide ? (
            <div className="flex items-start justify-center gap-6 py-1">
              <MuscleHeatmapFigure
                side="front"
                caption="חזית"
                byId={report.byId}
                selectedRegion={selectedRegion}
                onSelect={handleFigureSelect}
                reduced={reduced}
                highContrast={highContrast}
              />
              <MuscleHeatmapFigure
                side="back"
                caption="גב"
                byId={report.byId}
                selectedRegion={selectedRegion}
                onSelect={handleFigureSelect}
                reduced={reduced}
                highContrast={highContrast}
              />
            </div>
          ) : (
            <m.div
              key={activeSide}
              initial={reduced ? false : { opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={reduced ? { duration: 0 } : { duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
              className="flex items-start justify-center py-1"
            >
              <MuscleHeatmapFigure
                side={activeSide}
                caption={activeSide === 'front' ? 'חזית' : 'גב'}
                byId={report.byId}
                selectedRegion={selectedRegion}
                onSelect={handleFigureSelect}
                reduced={reduced}
                highContrast={highContrast}
              />
            </m.div>
          )}

          {/* Inline Detail Panel */}
          {selectedItem ? (
            <MuscleDetailCard
              item={selectedItem}
              reduced={reduced}
              highContrast={highContrast}
              onClose={handleClearSelection}
            />
          ) : (
            <p className="text-center mrh-hint">
              לחיצה על אזור במפה או על אחד השרירים למטה תציג פירוט מלא
            </p>
          )}

          {/* Quick Muscle Pill Chips */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <span className="mrh-section-label">פירוט לפי שריר</span>
              {orderedChips.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllChips((prev) => !prev)}
                  className="focus-ring rounded-full px-3 font-semibold whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 mrh-toggle-all-btn"
                >
                  {showAllChips ? 'הצגת פחות' : `כל השרירים (${orderedChips.length})`}
                </button>
              )}
            </div>

            <fieldset
              aria-label="בחירת קבוצת שרירים"
              className="mrh-chip-fieldset flex flex-wrap gap-2"
            >
              {visibleChips.map((muscle) => {
                const isSelected = selectedRegion === muscle.id;
                return (
                  <button
                    key={muscle.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectRegion(muscle.id, true)}
                    className={`focus-ring inline-flex items-center gap-2 rounded-full px-3.5 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 mrh-chip${isSelected ? ' mrh-chip--selected' : ''}`}
                    style={isSelected ? { background: statusBadgeBg(muscle.status) } : undefined}
                  >
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full shrink-0"
                      style={{ background: statusSwatchColor(muscle.status) }}
                    />
                    <span>{muscle.nameHe}</span>
                    <span dir="ltr" className="kinetic-number mrh-chip-pct">
                      {muscle.recoveryPct}%
                    </span>
                  </button>
                );
              })}
            </fieldset>
          </div>

          {/* Ready To Train Today Strip */}
          <div data-testid="ready-to-train-strip" className="mrh-ready-strip">
            <div className="flex items-center gap-1.5 mb-2.5">
              <Sparkles size={14} aria-hidden="true" className="mrh-header-icon" />
              <span className="mrh-ready-heading">מוכן לאימון היום</span>
            </div>

            {topReady.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {topReady.map((muscle) => (
                  <button
                    key={muscle.id}
                    type="button"
                    onClick={() => handleSelectRegion(muscle.id, true)}
                    aria-label={`${muscle.nameHe}: ${muscle.recoveryPct}% (${STATUS_SHORT_HE[muscle.status]})`}
                    className="focus-ring inline-flex items-center gap-1.5 rounded-full px-3.5 whitespace-nowrap active:scale-[0.98] motion-reduce:active:scale-100 mrh-ready-chip"
                  >
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full shrink-0 mrh-ready-dot"
                    />
                    <span>{muscle.nameHe}</span>
                    <span dir="ltr" className="kinetic-number mrh-ready-pct">
                      {muscle.recoveryPct}%
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p className="mrh-ready-empty">
                כל קבוצות השרירים בעומס כרגע. יום מנוחה או תנועתיות קלה יתרמו להתאוששות מיטבית.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
});

export default MuscleRecoveryHeatmap;
