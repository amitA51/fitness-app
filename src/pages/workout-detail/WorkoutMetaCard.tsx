import { m } from 'framer-motion';
import { Clock, Target } from 'lucide-react';
import { formatHebrewTime } from '../../utils/dateUtils';
import { SectionCard } from '../progress/components/SectionCard';
import './workoutDetail.css';

interface WorkoutMetaCardProps {
  startTime: string;
  endTime: string | null | undefined;
  goalLabel: string | null;
  reduceMotion: boolean;
}

export function WorkoutMetaCard({
  startTime,
  endTime,
  goalLabel,
  reduceMotion,
}: WorkoutMetaCardProps) {
  return (
    <m.div
      initial={reduceMotion ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={reduceMotion ? { duration: 0 } : { delay: 0.1, duration: 0.22 }}
    >
      <SectionCard className="wd-section-bordered">
        <div className="wd-meta-row">
          <div className="wd-meta-label-group">
            <Clock size={14} aria-hidden="true" className="wd-icon-accent" />
            <span className="wd-meta-label">שעת התחלה</span>
          </div>
          <span dir="ltr" className="kinetic-number wd-meta-value">
            {formatHebrewTime(startTime)}
          </span>
        </div>

        <div className="wd-meta-divider" />

        <div className="wd-meta-row">
          <div className="wd-meta-label-group">
            <Clock size={14} aria-hidden="true" className="wd-icon-accent" />
            <span className="wd-meta-label">שעת סיום</span>
          </div>
          <span dir="ltr" className="kinetic-number wd-meta-value">
            {endTime ? formatHebrewTime(endTime) : '-'}
          </span>
        </div>

        {goalLabel && (
          <>
            <div className="wd-meta-divider" />
            <div className="wd-meta-row">
              <div className="wd-meta-label-group">
                <Target size={14} aria-hidden="true" className="wd-icon-accent" />
                <span className="wd-meta-label">סוג אימון</span>
              </div>
              <span className="wd-goal-badge">{goalLabel}</span>
            </div>
          </>
        )}
      </SectionCard>
    </m.div>
  );
}
