// AskUnavailableState — guest, offline, or unavailable views for ExerciseAskPanel.

import { AlertCircle, WifiOff } from 'lucide-react';
import { GuestSignInPrompt } from './GuestSignInPrompt';
import { TUTORIAL_CARD_STYLE } from './tutorialTypes';

interface AskUnavailableStateProps {
  reason: string;
  onClose: () => void;
}

export function AskUnavailableState({ reason, onClose }: AskUnavailableStateProps) {
  if (reason === 'guest') {
    return (
      <div
        role="tabpanel"
        id="coach-panel-ask"
        aria-labelledby="coach-tab-ask"
        className="flex flex-col gap-4"
      >
        <GuestSignInPrompt onClose={onClose} />
      </div>
    );
  }

  const isOffline = reason === 'offline';

  return (
    <div
      role="tabpanel"
      id="coach-panel-ask"
      aria-labelledby="coach-tab-ask"
      className="flex flex-col gap-4"
    >
      <div className="grid gap-2.5" style={TUTORIAL_CARD_STYLE}>
        <div className="flex items-center gap-2">
          {isOffline ? (
            <WifiOff
              size={18}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-accent-text)' }}
            />
          ) : (
            <AlertCircle
              size={18}
              aria-hidden="true"
              className="shrink-0"
              style={{ color: 'var(--fs-accent-text)' }}
            />
          )}
          <h3
            className="m-0 font-semibold text-base"
            style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
          >
            {isOffline ? 'אין חיבור לאינטרנט' : 'שירות ה-AI אינו זמין כרגע'}
          </h3>
        </div>
        <p
          className="m-0 text-sm leading-[1.55]"
          style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
        >
          {isOffline
            ? 'שאלות למאמן ה-AI דורשות חיבור לאינטרנט. בינתיים אפשר להשתמש במדריך הביצוע ובפתקים.'
            : 'נסו שוב בעוד רגע, או המשיכו להיעזר במדריך הביצוע.'}
        </p>
      </div>
    </div>
  );
}
