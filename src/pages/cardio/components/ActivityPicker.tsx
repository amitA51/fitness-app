// ============================================================================
// ActivityPicker — the six activities this user logs most, then every activity
// in four groups behind "כל הפעילויות". Shared by the /cardio hub (big tiles)
// and the log form (compact chips), so both read the same list the same way.
// ============================================================================

import { ChevronDown, ChevronUp } from 'lucide-react';
import { memo, useId, useState } from 'react';
import { ActivityIcon } from '../../../components/cardio/ActivityIcon';
import type { CardioActivity } from '../../../types';
import {
  CARDIO_GROUPS,
  DEFAULT_TOP_ACTIVITIES,
  cardioActivityConfig,
} from '../../../utils/cardio/activities';
import { ACTIVITIES_BY_GROUP, quickActivities } from './activityPickerUtils';

interface ActivityPickerProps {
  value: CardioActivity;
  onChange: (activity: CardioActivity) => void;
  /** The most-used activities, best first (see mostUsedActivities). */
  top?: readonly CardioActivity[];
  /** 'tiles' on the hub, 'chips' inside the log form. */
  variant: 'tiles' | 'chips';
  /** Heading of the whole picker, read by screen readers as the group's name. */
  label: string;
}

export const ActivityPicker = memo(function ActivityPicker({
  value,
  onChange,
  top = DEFAULT_TOP_ACTIVITIES,
  variant,
  label,
}: ActivityPickerProps) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const quick = quickActivities(value, top);

  const item = (id: CardioActivity) => {
    const pressed = value === id;
    const text = cardioActivityConfig(id).label;
    return variant === 'tiles' ? (
      <button
        key={id}
        type="button"
        className="cardio-tile focus-ring"
        aria-pressed={pressed}
        onClick={() => onChange(id)}
      >
        <span className="cardio-tile-icon">
          <ActivityIcon activity={id} />
        </span>
        {text}
      </button>
    ) : (
      <button
        key={id}
        type="button"
        className="cardio-chip cardio-activity-chip focus-ring"
        aria-pressed={pressed}
        onClick={() => onChange(id)}
      >
        <ActivityIcon activity={id} size={16} />
        {text}
      </button>
    );
  };

  const listClass = variant === 'tiles' ? 'cardio-grid' : 'cardio-chips';

  return (
    <fieldset className="cardio-picker cardio-fieldset">
      <legend className="cardio-group-title p-0 mb-2.5">{label}</legend>
      <div className={listClass}>{quick.map(item)}</div>

      <button
        type="button"
        className="cardio-more cardio-more--surface focus-ring"
        aria-expanded={open}
        aria-controls={`${uid}-all`}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'פחות פעילויות' : 'כל הפעילויות'}
        {open ? (
          <ChevronUp size={18} aria-hidden="true" />
        ) : (
          <ChevronDown size={18} aria-hidden="true" />
        )}
      </button>

      {open && (
        <div id={`${uid}-all`} className="page-stack gap-4">
          {CARDIO_GROUPS.map((group) => (
            <section
              key={group.id}
              className="cardio-group"
              aria-labelledby={`${uid}-g-${group.id}`}
            >
              <h3 id={`${uid}-g-${group.id}`} className="cardio-group-title">
                {group.title}
              </h3>
              <div className={listClass}>{ACTIVITIES_BY_GROUP[group.id].map(item)}</div>
            </section>
          ))}
        </div>
      )}
    </fieldset>
  );
});
