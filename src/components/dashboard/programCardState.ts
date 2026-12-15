import {
  BBT_PROGRAM_METADATA,
  getBlockForWeek,
  getProgramDayMetadata,
} from '../../data/bbtProgramMetadata';
import { onProgramProgressUpdated } from '../../services/dataEvents';
import { TRAINING_DAYS, getProgress } from '../../services/programProgressService';

export type ProgramView =
  | { kind: 'not-started'; totalWeeks: number; titleHe: string }
  | {
      kind: 'active';
      week: number;
      dayHe: string;
      blockHe: string;
      exerciseCount: number;
      completedCount: number;
      totalDays: number;
      pct: number;
    }
  | { kind: 'completed'; totalWeeks: number };

// Resolves synchronously from small, eagerly available metadata plus local progress.
// Eliminates mount skeleton flash while keeping the full exercise catalog lazy.
function computeProgramView(progress: ReturnType<typeof getProgress>): ProgramView {
  const totalDays = BBT_PROGRAM_METADATA.totalWeeks * TRAINING_DAYS.length;
  if (!progress) {
    return {
      kind: 'not-started',
      totalWeeks: BBT_PROGRAM_METADATA.totalWeeks,
      titleHe: BBT_PROGRAM_METADATA.titleHe,
    };
  }
  if (progress.status === 'completed') {
    return { kind: 'completed', totalWeeks: BBT_PROGRAM_METADATA.totalWeeks };
  }

  const dayType = TRAINING_DAYS[progress.currentDayIndex] ?? 'Upper';
  const day = getProgramDayMetadata(progress.currentWeek, dayType);
  const block = getBlockForWeek(progress.currentWeek);
  const completedCount = progress.completed.length;

  return {
    kind: 'active',
    week: progress.currentWeek,
    dayHe: day?.dayHe ?? dayType,
    blockHe: block.nameHe,
    exerciseCount: day?.exerciseCount ?? 0,
    completedCount,
    totalDays,
    pct: Math.round((completedCount / totalDays) * 100),
  };
}

// Re-read on return-to-tab or program progress event: finishing a program
// day advances the pointer via the save-flow reconcile.
export function subscribeProgramProgress(onStoreChange: () => void): () => void {
  const unsubscribe = onProgramProgressUpdated(onStoreChange);
  window.addEventListener('focus', onStoreChange);
  document.addEventListener('visibilitychange', onStoreChange);
  return () => {
    unsubscribe();
    window.removeEventListener('focus', onStoreChange);
    document.removeEventListener('visibilitychange', onStoreChange);
  };
}

let cachedProgressKey: string | null = null;
let cachedProgramView: ProgramView | null = null;

export function getProgramViewSnapshot(): ProgramView {
  const progress = getProgress();
  const key = progress
    ? `${progress.status}|${progress.currentWeek}|${progress.currentDayIndex}|${progress.completed.length}`
    : 'none';
  if (cachedProgramView !== null && cachedProgressKey === key) {
    return cachedProgramView;
  }
  cachedProgressKey = key;
  cachedProgramView = computeProgramView(progress);
  return cachedProgramView;
}
