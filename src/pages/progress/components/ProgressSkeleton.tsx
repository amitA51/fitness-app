// ============================================================================
// ProgressSkeleton — initial-load placeholder for the Progress screen.
// ============================================================================

import { memo } from 'react';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import '../progress.css';

const STAT_SLOTS = ['stat-1', 'stat-2', 'stat-3'] as const;
const LIST_SLOTS = ['row-1', 'row-2', 'row-3'] as const;

export const ProgressSkeleton = memo(function ProgressSkeleton() {
  return (
    <output
      className="flex flex-col gap-4"
      aria-live="polite"
      aria-busy="true"
      aria-label="טוען נתוני התקדמות"
    >
      {/* Chapter rule */}
      <div className="flex items-center gap-3 mb-1">
        <SkeletonBox height={1} width="40%" borderRadius="sm" />
        <SkeletonBox height={18} width={80} borderRadius="sm" />
      </div>

      {/* Hero stat card */}
      <div className="pg-section-card">
        <SkeletonBox height={12} width={120} borderRadius="sm" />
        <div className="grid grid-cols-3 gap-3 mt-4">
          {STAT_SLOTS.map((slot) => (
            <div key={slot} className="flex flex-col gap-2">
              <SkeletonBox height={28} width="70%" borderRadius="sm" />
              <SkeletonBox height={10} width="90%" borderRadius="sm" />
            </div>
          ))}
        </div>
      </div>

      {/* Trend surface */}
      <div className="pg-section-card">
        <SkeletonBox height={14} width={140} borderRadius="sm" />
        <SkeletonBox
          height={160}
          width="100%"
          borderRadius="var(--radius-asymmetric)"
          className="mt-3"
        />
      </div>

      {/* Secondary list card */}
      <div className="pg-section-card">
        <SkeletonBox height={12} width={100} borderRadius="sm" />
        <div className="flex flex-col gap-2 mt-3">
          {LIST_SLOTS.map((slot) => (
            <SkeletonBox key={slot} height={40} width="100%" borderRadius="md" />
          ))}
        </div>
      </div>
    </output>
  );
});

export default ProgressSkeleton;
