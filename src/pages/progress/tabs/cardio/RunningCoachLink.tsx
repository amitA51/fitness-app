// One row from the running numbers to the running coach (next run, paces,
// goal). A link, not a card: it shows no numbers of its own.

import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ActivityIcon } from '../../../../components/cardio/ActivityIcon';
import './progress-cardio.css';

export function RunningCoachLink() {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="choice-row focus-ring"
      onClick={() => navigate('/cardio/coach')}
    >
      <span className="choice-row-icon" aria-hidden="true">
        <ActivityIcon activity="run" />
      </span>
      <span className="pc-coach-link-label">מאמן הריצה</span>
      <ChevronLeft size={20} aria-hidden="true" className="pc-chevron ltr:rotate-180" />
    </button>
  );
}
