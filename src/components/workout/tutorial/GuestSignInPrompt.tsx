// GuestSignInPrompt — shown inside ExerciseAskPanel when the user is browsing as guest.

import { LogIn } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { TUTORIAL_CARD_STYLE } from './tutorialTypes';

interface GuestSignInPromptProps {
  onClose: () => void;
}

export function GuestSignInPrompt({ onClose }: GuestSignInPromptProps) {
  const { clearGuest } = useAuth();
  return (
    <div className="grid gap-3" style={TUTORIAL_CARD_STYLE}>
      <h3
        className="m-0 font-semibold text-[17px]"
        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-heading)' }}
      >
        שאלו את מאמן ה-AI
      </h3>
      <p
        className="m-0 text-sm leading-[1.55]"
        style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
      >
        שאלות למאמן ה-AI לפי הנתונים שלכם בתרגיל זמינות בחשבון מחובר. מדריך הביצוע והפתקים עובדים גם
        בלי.
      </p>
      <button
        type="button"
        className="cta-secondary focus-ring"
        onClick={() => {
          onClose();
          clearGuest();
        }}
      >
        <LogIn size={18} className="rtl:-scale-x-100" aria-hidden="true" />
        התחברות או הרשמה
      </button>
    </div>
  );
}
