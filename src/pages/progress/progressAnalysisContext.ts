import { createContext } from 'react';
import type { PlateauDetectionResult } from '../../services/intelligence/plateauDetector';
import type { TrainingLoadResult } from '../../services/trainingLoadService';
import type { WorkoutSession } from '../../types';

/**
 * Shared precomputed training-load and plateau analysis provided by ProgressPage
 * so deep drill-down views (e.g. ExerciseDetail) read cached results in O(1)
 * instead of rescanning up to 400 sessions on every exercise tap.
 */
export interface ProgressAnalysisContextValue {
  sessions: WorkoutSession[];
  trainingLoad: TrainingLoadResult;
  plateauReport: PlateauDetectionResult;
}

export const ProgressAnalysisContext = createContext<ProgressAnalysisContextValue | null>(null);
