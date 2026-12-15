/**
 * Program page — the built-in 12-week "Bodybuilding Transformation System"
 * presented as a guided, self-paced program. Shows the current week/day, lets
 * the trainee start the day's workout, browse all weeks grouped by mesocycle
 * block, swap movements, and track completion.
 *
 * State management lives in ./program/useProgramState; presentational slices
 * and stylesheet live under ./program/. Catalog data is loaded dynamically via
 * programCatalogService (never statically importing bbtProgram.generated).
 */

import { CloudOff, RotateCcw } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Stagger, StaggerItem } from '../components/motion/Stagger';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { getBlockForWeek } from '../data/bbtProgramMetadata';
import { useReducedMotion } from '../hooks/useReducedMotion';
import { findProgramDay } from '../services/programCatalogService';
import { TRAINING_DAYS } from '../services/programProgressService';
import { ProgramContinueCard } from './program/ProgramContinueCard';
import { ProgramDayCard } from './program/ProgramDayCard';
import { ProgramDaysSkeleton } from './program/ProgramDaysSkeleton';
import { ProgramHeroHeader } from './program/ProgramHeroHeader';
import { ProgramWeekSelector } from './program/ProgramWeekSelector';
import './program/program.css';
import { useProgramState } from './program/useProgramState';

export default function Program() {
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const {
    state,
    completedSet,
    currentDayType,
    fetchCatalog,
    selectWeek,
    toggleDay,
    swapExercise,
    startDay,
    openResetDialog,
    closeResetDialog,
    confirmReset,
  } = useProgramState(navigate);

  const { progress, selectedWeek, expanded, starting, showReset, swaps, catalog, catalogStatus } =
    state;
  const block = getBlockForWeek(selectedWeek);

  return (
    <div dir="rtl" lang="he" className="prog-page min-h-screen min-h-[100dvh]">
      <div className="page-shell page-shell--wide">
        <Stagger>
          <StaggerItem>
            <ProgramHeroHeader
              completedSet={completedSet}
              currentWeek={progress.currentWeek}
              reduceMotion={reduceMotion}
            />
          </StaggerItem>

          <div className="mt-3 lg:grid lg:grid-cols-12 lg:gap-6 lg:items-start">
            {/* Sticky inline-start control rail on desktop: current-day CTA + 12-week selector */}
            <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-5 min-w-0">
              <StaggerItem>
                <ProgramContinueCard
                  status={progress.status}
                  week={progress.currentWeek}
                  dayType={currentDayType}
                  starting={starting}
                  onStart={() => void startDay(progress.currentWeek, currentDayType)}
                />
              </StaggerItem>

              <StaggerItem>
                <ProgramWeekSelector
                  selectedWeek={selectedWeek}
                  currentWeek={progress.currentWeek}
                  completedSet={completedSet}
                  onSelectWeek={selectWeek}
                />
              </StaggerItem>
            </div>

            <div className="lg:col-span-7 min-w-0">
              <StaggerItem>
                {/* Days of the selected week */}
                <section className="prog-days-section" aria-label={`אימוני שבוע ${selectedWeek}`}>
                  <div className="prog-days-heading">
                    שבוע{' '}
                    <span className="kinetic-number" dir="ltr">
                      {selectedWeek}
                    </span>{' '}
                    · {block.nameHe}
                  </div>

                  {catalogStatus === 'loading' && !catalog ? (
                    <ProgramDaysSkeleton
                      selectedWeek={selectedWeek}
                      currentWeek={progress.currentWeek}
                      currentDayType={currentDayType}
                      expanded={expanded}
                    />
                  ) : catalogStatus === 'error' && !catalog ? (
                    <div role="alert" className="prog-error-card">
                      <CloudOff size={28} className="prog-error-card__icon" aria-hidden="true" />
                      <p className="prog-error-card__text">
                        טעינת תרגילי התוכנית נכשלה. בדקו את החיבור ונסו שוב.
                      </p>
                      <button
                        type="button"
                        onClick={fetchCatalog}
                        className="btn-primary focus-ring active:scale-[0.98] motion-reduce:active:scale-100 prog-error-card__retry"
                      >
                        נסו שוב
                      </button>
                    </div>
                  ) : catalog ? (
                    TRAINING_DAYS.map((dt) => {
                      const day = findProgramDay(catalog, selectedWeek, dt);
                      if (!day) return null;
                      return (
                        <ProgramDayCard
                          key={dt}
                          day={day}
                          week={selectedWeek}
                          swaps={swaps}
                          done={completedSet.has(`${selectedWeek}-${dt}`)}
                          isCurrent={selectedWeek === progress.currentWeek && dt === currentDayType}
                          expanded={expanded === dt}
                          starting={starting}
                          onToggle={() => toggleDay(dt)}
                          onStart={() => void startDay(selectedWeek, dt)}
                          onSwap={(order, choice) => swapExercise(selectedWeek, dt, order, choice)}
                        />
                      );
                    })
                  ) : null}
                </section>
              </StaggerItem>
            </div>
          </div>
        </Stagger>

        {/* Reset */}
        <div className="prog-reset-wrap">
          <button type="button" onClick={openResetDialog} className="prog-reset-btn focus-ring">
            <RotateCcw size={14} aria-hidden="true" />
            איפוס ההתקדמות בתוכנית
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={showReset}
        title="לאפס את התוכנית?"
        description="כל ההתקדמות בתוכנית (אילו אימונים סומנו כהושלמו) תימחק. האימונים השמורים שלכם לא יושפעו."
        confirmLabel="איפוס"
        variant="warning"
        cancelLabel="ביטול"
        onConfirm={confirmReset}
        onCancel={closeResetDialog}
      />
    </div>
  );
}
