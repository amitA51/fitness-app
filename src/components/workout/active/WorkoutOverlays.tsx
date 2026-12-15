// WorkoutOverlays — thin orchestrator composing the three scoped overlay groups:
//   • WorkoutInputOverlays    — numpad, plate calculator
//   • WorkoutSettingsOverlays — settings sheet (own error boundary)
//   • WorkoutFlowOverlays     — confirm-exit, drawer, pickers, flow modals, tutorial

import React from 'react';
import WorkoutFlowOverlays, { type WorkoutFlowOverlaysProps } from './WorkoutFlowOverlays';
import WorkoutInputOverlays, { type WorkoutInputOverlaysProps } from './WorkoutInputOverlays';
import WorkoutSettingsOverlays, {
  type WorkoutSettingsOverlaysProps,
} from './WorkoutSettingsOverlays';

export interface WorkoutOverlaysProps {
  input: WorkoutInputOverlaysProps;
  settings: WorkoutSettingsOverlaysProps;
  flow: WorkoutFlowOverlaysProps;
}

const WorkoutOverlays: React.FC<WorkoutOverlaysProps> = ({ input, settings, flow }) => (
  <>
    <WorkoutInputOverlays {...input} />
    <WorkoutSettingsOverlays {...settings} />
    <WorkoutFlowOverlays {...flow} />
  </>
);

export default React.memo(WorkoutOverlays);
