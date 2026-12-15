import { UserCheck } from 'lucide-react';
import '../onboarding.css';
import { joinedLinePrefix } from './joinedCoachUtils';

/**
 * Onboarding's confirmation that the invite worked. A toast would unmount with
 * the app shell the moment onboarding takes over, so the line lives inside the
 * flow and stays on every screen of it.
 */
export function JoinedCoachLine({ name }: { name: string | null }) {
  return (
    <p role="status" className="onboarding-joined-coach flex items-center gap-2 min-w-0">
      <UserCheck size={18} aria-hidden="true" className="onboarding-joined-coach-icon" />
      <span className="truncate">
        {joinedLinePrefix(name)}
        {name && <bdi>{name}</bdi>}
      </span>
    </p>
  );
}
