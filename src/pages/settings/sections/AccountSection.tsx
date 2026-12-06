import { LogIn, LogOut, User } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { useAuth } from '../../../contexts/AuthContext';

interface Props {
  authEmail: string | null;
  onSignOut: () => void;
  /**
   * Sign-out is under way. It waits on the server (bounded) before the page
   * reloads; without this the tap looked ignored and got repeated.
   */
  signingOut?: boolean;
  /**
   * Render the "חשבון" card label. False when the enclosing SettingsGroup
   * heading already says it — the same words twice, one above the other, is
   * the heading soup the regroup set out to remove.
   */
  showLabel?: boolean;
}

export function AccountSection({
  authEmail,
  onSignOut,
  signingOut = false,
  showLabel = true,
}: Props) {
  // Guests reach Settings without a Supabase session. Calling clearGuest()
  // drops auth status to "unauthenticated", which renders the Login screen —
  // the only sign-in path out of the guest state.
  const { clearGuest } = useAuth();

  return (
    <div className="mb-5">
      {showLabel && <SectionLabel>חשבון</SectionLabel>}
      <SettingsCard>
        <SettingsRow
          icon={<User size={15} aria-hidden="true" />}
          label={authEmail ? 'מחוברים' : 'לא מחוברים לחשבון'}
          divider={!!authEmail}
        >
          {authEmail ? (
            <span
              dir="ltr"
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                letterSpacing: '-0.01em',
                color: 'var(--fs-muted)',
              }}
            >
              {authEmail}
            </span>
          ) : null}
        </SettingsRow>
        {authEmail ? (
          <div className="px-4 py-3">
            <Button
              variant="secondary"
              fullWidth
              shape="sharp"
              icon={<LogOut size={16} aria-hidden="true" className="rtl:-scale-x-100" />}
              onClick={onSignOut}
              loading={signingOut}
              loadingLabel="מתנתקים…"
            >
              התנתקות
            </Button>
          </div>
        ) : (
          <div className="px-4 py-3">
            <p
              style={{
                fontFamily: 'var(--font-hebrew)',
                fontSize: '13px',
                color: 'var(--fs-muted)',
                marginBottom: '12px',
                lineHeight: 1.5,
              }}
            >
              התחברו כדי לגבות ולסנכרן את הנתונים בין מכשירים. עד אז הם שמורים רק במכשיר הזה.
            </p>
            <Button
              variant="primary"
              fullWidth
              shape="sharp"
              icon={<LogIn size={16} aria-hidden="true" className="rtl:-scale-x-100" />}
              onClick={clearGuest}
            >
              התחברות או הרשמה
            </Button>
          </div>
        )}
      </SettingsCard>
    </div>
  );
}
