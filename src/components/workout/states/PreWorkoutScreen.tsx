/**
 * PreWorkoutScreen — Atmospheric Interactive Workout Launchpad.
 * Delegates to PreWorkoutLaunchpad with structured program banner configs.
 */

import type React from 'react';
import { PreWorkoutLaunchpad, type PreWorkoutLaunchpadProps } from './PreWorkoutLaunchpad';
import type { PreWorkoutProgramBannerConfig } from './PreWorkoutProgramBanners';

export type { PreWorkoutProgramBannerConfig };
export type PreWorkoutScreenProps = PreWorkoutLaunchpadProps;

interface PreWorkoutScreenFC extends React.FC<PreWorkoutScreenProps> {
  displayName?: string;
}

const PreWorkoutScreen: PreWorkoutScreenFC = (props) => <PreWorkoutLaunchpad {...props} />;

PreWorkoutScreen.displayName = 'PreWorkoutScreen';

export default PreWorkoutScreen;
