import { SkeletonBox, SkeletonCircle } from '../../components/ui/SkeletonLoader';
import { getProgramDayMetadata } from '../../data/bbtProgramMetadata';
import { TRAINING_DAYS, type TrainingDay } from '../../services/programProgressService';
import './program.css';

const SKELETON_ROW_KEYS = ['row-1', 'row-2', 'row-3', 'row-4'] as const;

interface ProgramDaysSkeletonProps {
  selectedWeek: number;
  currentWeek: number;
  currentDayType: TrainingDay;
  expanded: TrainingDay | null;
}

export function ProgramDaysSkeleton({
  selectedWeek,
  currentWeek,
  currentDayType,
  expanded,
}: ProgramDaysSkeletonProps) {
  return (
    <output
      aria-live="polite"
      aria-busy="true"
      aria-label="טוען את תרגילי התוכנית"
      className="prog-skeleton-list"
    >
      {TRAINING_DAYS.map((dt) => {
        const isCurrent = selectedWeek === currentWeek && dt === currentDayType;
        const isExpanded = expanded === dt;
        const meta = getProgramDayMetadata(selectedWeek, dt);
        return (
          <div
            key={dt}
            className="prog-skeleton-card"
            data-current={isCurrent ? 'true' : undefined}
          >
            <div className="prog-skeleton-card__head">
              <SkeletonCircle size={30} />
              <div className="prog-skeleton-card__meta">
                <SkeletonBox height={15} width={meta ? '58%' : '52%'} borderRadius="sm" />
                <SkeletonBox height={12} width="32%" borderRadius="sm" />
              </div>
              <SkeletonBox height={18} width={18} borderRadius="sm" />
            </div>
            {isExpanded && (
              <div className="prog-skeleton-card__body">
                {SKELETON_ROW_KEYS.map((rowKey) => (
                  <div key={rowKey} className="prog-skeleton-row">
                    <div className="prog-skeleton-row__top">
                      <SkeletonBox height={14} width="54%" borderRadius="sm" />
                      <SkeletonBox height={14} width={44} borderRadius="sm" />
                    </div>
                    <SkeletonBox height={12} width="38%" borderRadius="sm" />
                    <div className="prog-skeleton-row__chips">
                      <SkeletonBox height={20} width={76} borderRadius="full" />
                      <SkeletonBox height={20} width={88} borderRadius="full" />
                    </div>
                  </div>
                ))}
                <SkeletonBox height={46} width="100%" borderRadius="full" className="mt-1" />
              </div>
            )}
          </div>
        );
      })}
    </output>
  );
}
