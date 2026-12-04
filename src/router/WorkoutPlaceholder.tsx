import { Suspense, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { WorkoutProvider } from '../components/workout/core';
import type { PersonalItem } from '../types';
import { WorkoutContent } from './lazyPages';

const placeholderItem: PersonalItem = {
  id: 'temp-workout',
  title: 'אימון חדש',
  exercises: [],
  createdAt: '',
};

const noop = () => {};

export function WorkoutPlaceholder() {
  const navigate = useNavigate();
  const { templateId } = useParams<{ templateId?: string }>();
  const handleExit = useCallback(() => navigate('/'), [navigate]);

  return (
    <WorkoutProvider item={placeholderItem} onUpdate={noop} onExit={handleExit}>
      <Suspense
        fallback={
          <div
            className="flex-center h-64"
            role="status"
            aria-live="polite"
            aria-label="מסך האימון נטען"
          >
            <div
              className="w-8 h-8 animate-spin"
              style={{
                border: '2px solid var(--fs-heading)',
                borderTopColor: 'transparent',
                borderRadius: '50%',
              }}
            />
          </div>
        }
      >
        <WorkoutContent
          item={placeholderItem}
          onUpdate={noop}
          onExit={handleExit}
          initialTemplateId={templateId}
        />
      </Suspense>
    </WorkoutProvider>
  );
}
