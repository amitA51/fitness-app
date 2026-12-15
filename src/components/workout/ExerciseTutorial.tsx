// ExerciseTutorial — the in-workout AI coach panel.
// Thin public entry point: mounts ExerciseTutorialDialog only while open and
// keys it by exerciseName so tab, carousel step, image errors, and note draft
// reset cleanly without effect-driven state synchronization.

import React from 'react';
import { ExerciseTutorialDialog } from './tutorial/ExerciseTutorialDialog';
import type { ExerciseTutorialProps } from './tutorial/tutorialTypes';

const ExerciseTutorial: React.FC<ExerciseTutorialProps> = (props) => {
  if (!props.isOpen) return null;
  return <ExerciseTutorialDialog key={props.exerciseName} {...props} />;
};

export default React.memo(ExerciseTutorial);
