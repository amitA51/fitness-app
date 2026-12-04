import { UserCheck } from 'lucide-react';

/** A name that starts with a Hebrew letter takes the prefix ל directly. */
const STARTS_HEBREW = /^[\u0590-\u05FF]/;

/**
 * The words before the coach's name: "מחוברים ל" for a Hebrew name, "מחוברים
 * ל־" (with a maqaf) before a Latin one, and the whole line "מחוברים למאמן"
 * when the name is not known. Exported for the test.
 */
export function joinedLinePrefix(name: string | null): string {
  if (!name) return 'מחוברים למאמן';
  return STARTS_HEBREW.test(name) ? 'מחוברים ל' : 'מחוברים ל־';
}

/**
 * Onboarding's confirmation that the invite worked. A toast would unmount with
 * the app shell the moment onboarding takes over, so the line lives inside the
 * flow and stays on every screen of it.
 */
export function JoinedCoachLine({ name }: { name: string | null }) {
  return (
    <p
      role="status"
      className="flex items-center gap-2 min-w-0"
      style={{
        fontFamily: 'var(--font-body)',
        fontSize: 14,
        fontWeight: 600,
        letterSpacing: '-0.01em',
        color: 'var(--fs-ink)',
        background: 'rgba(var(--fs-accent-rgb), 0.12)',
        border: '1px solid rgba(var(--fs-accent-rgb), 0.4)',
        borderRadius: 999,
        minHeight: 36,
        paddingInline: '10px 14px',
        margin: 0,
        maxWidth: '100%',
      }}
    >
      <UserCheck
        size={18}
        aria-hidden="true"
        style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
      />
      <span className="truncate">
        {joinedLinePrefix(name)}
        {name && <bdi>{name}</bdi>}
      </span>
    </p>
  );
}
