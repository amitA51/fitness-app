// WorkoutOverlays — thin orchestrator composing the three scoped overlay groups:
//   • WorkoutInputOverlays    — numpad, plate calculator
//   • WorkoutSettingsOverlays — settings sheet (own error boundary)
//   • WorkoutFlowOverlays     — confirm-exit, drawer, pickers, flow modals, tutorial
//
// WorkoutOverlays itself is lazy-loaded by WorkoutLiveView, and each slice is
// mounted ONLY when at least one overlay inside that slice is open, avoiding
// nested lazy waterfalls while keeping closed slices completely off the tree.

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

const WorkoutOverlays: React.FC<WorkoutOverlaysProps> = ({ input, settings, flow }) => {
  const hasInputOpen = input.numpad.isOpen || input.showPlateCalc;
  const hasFlowOpen =
    flow.finishConfirm.open ||
    flow.finishConfirm.saving ||
    flow.drawer.open ||
    flow.pickers.selectorOpen ||
    flow.pickers.quickFormOpen ||
    flow.flowModals.goalOpen ||
    flow.flowModals.warmupOpen ||
    flow.flowModals.cooldownOpen ||
    (flow.tutorial.open && Boolean(flow.tutorial.exercise));

  return (
    <>
      {hasInputOpen && <WorkoutInputOverlays {...input} />}
      {settings.showSettings && <WorkoutSettingsOverlays {...settings} />}
      {hasFlowOpen && <WorkoutFlowOverlays {...flow} />}
    </>
  );
};

export default React.memo(WorkoutOverlays);
