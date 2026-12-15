// ============================================================================
// CLIENT 360 — pure training session row title helper
// ============================================================================

import type { WorkoutSession } from '../../../../types';
import { exerciseLabel } from '../../../progress/strengthFormat';

/**
 * Row title of a recent session. The cloud `title` column is not used: the
 * trainee's sync never writes it (it is NULL for every logged workout), so the
 * title comes from what was trained — "סקוואט ועוד 3" tells a leg day from an
 * upper-body day, where "אימון" said nothing. The coach's own note wins, and a
 * run reads as its activity. The name sits in a bidi isolate (FSI…PDI) so a
 * Latin custom name cannot flip "ועוד N" around it.
 */
export function sessionRowTitle(
  session: Pick<WorkoutSession, 'notes' | 'exercises'>,
  cardioTitle: string | null
): string {
  const note = session.notes?.trim();
  if (note) return note;
  if (cardioTitle) return cardioTitle;
  const first = session.exercises[0];
  const name = first ? exerciseLabel(first.exerciseName || first.name || '') : '';
  if (!name) return 'אימון';
  const more = session.exercises.length - 1;
  const isolated = `\u2068${name}\u2069`;
  return more > 0 ? `${isolated} ועוד ${more}` : isolated;
}
