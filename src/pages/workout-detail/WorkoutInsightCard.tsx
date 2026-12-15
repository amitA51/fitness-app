import { m } from 'framer-motion';
import { Sparkles } from 'lucide-react';
import { Card } from '../../components/ui/Card';
import type { WorkoutSession } from '../../types';
import { formatVolume } from '../../utils/dateUtils';
import { SectionCard } from '../progress/components/SectionCard';
import './workoutDetail.css';

interface WorkoutInsightCardProps {
  session: WorkoutSession;
  previousSession: WorkoutSession | null;
  reduceMotion: boolean;
}

export function WorkoutInsightCard({
  session,
  previousSession,
  reduceMotion,
}: WorkoutInsightCardProps) {
  return (
    <>
      <m.div
        initial={reduceMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={reduceMotion ? { duration: 0 } : { delay: 0.18, duration: 0.22 }}
      >
        <Card variant="elevated" asymmetric className="wd-insight-card">
          <div aria-hidden="true" className="wd-insight-rail" />
          <div className="wd-insight-head">
            <Sparkles size={14} aria-hidden="true" className="wd-icon-accent" />
            <span className="wd-insight-kicker">תובנה אוטומטית</span>
          </div>
          <p className="wd-insight-text">
            {previousSession ? (
              <>
                האימון הקודם הסתיים בנפח של{' '}
                <span dir="ltr" className="kinetic-number font-semibold">
                  {formatVolume(previousSession.totalVolume)}
                </span>{' '}
                ק״ג.{' '}
                {session.totalVolume > previousSession.totalVolume ? (
                  <>
                    שיפור של{' '}
                    <span dir="ltr" className="kinetic-number font-semibold">
                      {formatVolume(session.totalVolume - previousSession.totalVolume)}
                    </span>{' '}
                    ק״ג.
                  </>
                ) : (
                  'באימון הבא אפשר לנסות להוסיף סט או להעלות משקל בהדרגה.'
                )}
              </>
            ) : (
              'המשיכו לתעד אימונים כדי לראות השוואת נפח והתקדמות לאורך זמן.'
            )}
          </p>
        </Card>
      </m.div>

      {session.notes && (
        <m.div
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={reduceMotion ? { duration: 0 } : { delay: 0.22, duration: 0.22 }}
        >
          <SectionCard className="wd-section-bordered">
            <h3 className="wd-notes-heading">הערות</h3>
            <p className="wd-notes-text">{session.notes}</p>
          </SectionCard>
        </m.div>
      )}
    </>
  );
}
