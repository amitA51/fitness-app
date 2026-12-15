import type React from 'react';

// ========================================
// Skeleton Primitive Components
// Premium shimmer surface — single source of truth via .premium-shimmer
// ========================================

// Radii match the actual content shapes for seamless loading transitions
const RADIUS_MAP: Record<string, string> = {
  full: '9999px',
  lg: '12px',
  xl: '16px',
  md: '8px',
  sm: '4px',
};

const getRadiusStyle = (radius?: string): string => {
  if (!radius) return '8px';
  return RADIUS_MAP[radius] || radius;
};

interface SkeletonProps {
  width?: string | number;
  height?: string | number;
  borderRadius?: string;
  className?: string;
  /** Whether to apply shimmer animation (default true). When false, renders a static placeholder. */
  shimmer?: boolean;
}

export const SkeletonBox: React.FC<SkeletonProps> = ({
  width = '100%',
  height = '20px',
  borderRadius = '0',
  className = '',
  shimmer = true,
}) => (
  <div
    aria-hidden="true"
    className={`${shimmer ? 'premium-shimmer' : 'bg-[var(--fs-surface-2)]'} ${className}`.trim()}
    style={{
      width: typeof width === 'number' ? `${width}px` : width,
      height: typeof height === 'number' ? `${height}px` : height,
      borderRadius: getRadiusStyle(borderRadius),
    }}
  />
);

export const SkeletonCircle: React.FC<{ size?: number; className?: string; shimmer?: boolean }> = ({
  size = 40,
  className = '',
  shimmer = true,
}) => (
  <div
    aria-hidden="true"
    className={`${shimmer ? 'premium-shimmer' : 'bg-[var(--fs-surface-2)]'} ${className}`.trim()}
    style={{
      width: `${size}px`,
      height: `${size}px`,
      borderRadius: '50%',
    }}
  />
);
