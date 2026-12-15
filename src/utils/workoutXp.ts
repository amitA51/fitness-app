// workoutXp — session XP calculation for the gamification layer.
//
// Research basis (You.com, Oct 2026): Workout Quest / GymXP / ogamic all
// converge on the same shape — XP per session derived from WORK DONE, not
// time spent. Volume (kg lifted) is the primary driver; completed sets give a
// flat consistency bonus; PRs multiply. The formula stays legible so the
// number feels earned, not random.
//
//   xp = floor(volume/100) + sets*5 + prs*25   (+50 perfect-week-style streak day)

export interface WorkoutXpInput {
  totalVolumeKg: number;
  completedSets: number;
  personalRecords?: number;
}

const nonNegative = (n: number): number => (Number.isFinite(n) && n > 0 ? n : 0);

export function computeWorkoutXp({
  totalVolumeKg,
  completedSets,
  personalRecords = 0,
}: WorkoutXpInput): number {
  const volumeXp = Math.floor(nonNegative(totalVolumeKg) / 100);
  const setBonus = nonNegative(completedSets) * 5;
  const prBonus = nonNegative(personalRecords) * 25;
  return volumeXp + setBonus + prBonus;
}
