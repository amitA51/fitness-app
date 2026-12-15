/**
 * StatItem — single stat tile in the WorkoutDetail stats grid.
 */

import { TrendingDown, TrendingUp } from 'lucide-react';
import type React from 'react';
import './workoutDetail.css';

interface StatItemProps {
  icon: React.ReactNode;
  label: string;
  value: string;
  subValue?: string;
  trend?: 'up' | 'down' | 'neutral';
}

export function StatItem({ icon, label, value, subValue, trend }: StatItemProps) {
  return (
    <div className="wd-stat-card">
      <div aria-hidden="true" className="wd-stat-rail" />
      <div aria-hidden="true" className="wd-stat-icon">
        {icon}
      </div>
      <p dir="ltr" className="wd-stat-value kinetic-number">
        {value}
        {trend === 'up' && <TrendingUp size={12} aria-hidden="true" className="wd-stat-trend-up" />}
        {trend === 'down' && (
          <TrendingDown size={12} aria-hidden="true" className="wd-stat-trend-down" />
        )}
      </p>
      <p className="wd-stat-label">{label}</p>
      {subValue && <p className="wd-stat-sub">{subValue}</p>}
    </div>
  );
}
