import { useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { WorkoutContent } from '../components/workout/ActiveWorkoutNew';
import { WorkoutProvider } from '../components/workout/core/WorkoutProvider';
import type { PersonalItem } from '../types';

const placeholderItem: PersonalItem = {
  id: 'temp-workout',
  title: 'אימון חדש',
  exercises: [],
  createdAt: '',
};

const noop = () => {};

/**
 * Route-level workout shell (lazy-loaded via `router/lazyPages.ts`).
 * Keeping `WorkoutProvider` + `WorkoutContent` together inside this lazy chunk
 * removes `immer` and the workout reducer from cold boot while avoiding a
 * two-step waterfall when entering `/workout`.
 */
export function WorkoutPlaceholder() {
  const navigate = useNavigate();
  const { templateId } = useParams<{ templateId?: string }>();
  const handleExit = useCallback(() => navigate('/'), [navigate]);

  return (
    <WorkoutProvider item={placeholderItem} onUpdate={noop} onExit={handleExit}>
      <WorkoutContent
        item={placeholderItem}
        onUpdate={noop}
        onExit={handleExit}
        initialTemplateId={templateId}
      />
    </WorkoutProvider>
  );
}

export default WorkoutPlaceholder;
