// PreWorkoutProgramBanners — Coach-assigned and structured 12-week program launch banners.

import { ChevronLeft, Play } from 'lucide-react';
import { memo } from 'react';
import { InsightBanner } from '../../atmospheric/InsightBanner';

export interface PreWorkoutProgramBannerConfig {
  title: string | null;
  subtitle?: string | null;
  status: 'idle' | 'starting';
  onStart: () => void;
}

export interface PreWorkoutProgramBannersProps {
  coachProgram?: PreWorkoutProgramBannerConfig | null;
  program?: PreWorkoutProgramBannerConfig | null;
}

const BANNER_PLAY_ICON = <Play size={16} fill="currentColor" />;
const BANNER_CHEVRON_ICON = <ChevronLeft size={16} aria-hidden="true" />;

export const PreWorkoutProgramBanners = memo<PreWorkoutProgramBannersProps>(
  ({ coachProgram, program }) => {
    if (!coachProgram && !program) return null;

    return (
      <>
        {coachProgram && (
          <InsightBanner
            tone="nutrition"
            icon={BANNER_PLAY_ICON}
            title={
              coachProgram.status === 'starting'
                ? 'טוען אימון מהמאמן...'
                : `מהמאמן · ${coachProgram.title || 'תוכנית אימון'}`
            }
            subtitle="לחיצה להתחלת האימון שהמאמן הקצה להיום"
            onClick={coachProgram.onStart}
            ariaLabel={`התחלת האימון שהמאמן הקצה: ${coachProgram.title || 'תוכנית אימון'}`}
            trailing={BANNER_CHEVRON_ICON}
          />
        )}

        {program && (
          <InsightBanner
            tone="readiness"
            icon={BANNER_PLAY_ICON}
            title={
              program.status === 'starting' ? 'טוען אימון...' : program.title || 'תוכנית 12 השבועות'
            }
            subtitle={program.subtitle || 'היום הבא בתוכנית המובנית'}
            onClick={program.onStart}
            ariaLabel={`התחלת היום הנוכחי בתוכנית האימון: ${program.title || 'תוכנית אימון'}`}
            trailing={BANNER_CHEVRON_ICON}
          />
        )}
      </>
    );
  }
);

PreWorkoutProgramBanners.displayName = 'PreWorkoutProgramBanners';
