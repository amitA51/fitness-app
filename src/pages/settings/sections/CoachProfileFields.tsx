import { ChevronLeft, ChevronRight, Dumbbell, LayoutDashboard, UserCog, Users } from 'lucide-react';
import { useId } from 'react';
import { Button } from '../../../components/ui/Button';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import { useIsRTL } from '../../../hooks/useIsRTL';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';
import '../settings.css';

interface CoachProfileFieldsProps {
  coachWorkspaceEnabled: boolean;
  businessName: string;
  bio: string;
  businessNameError: string | null;
  bioError: string | null;
  leaving: boolean;
  onToggleCoachWorkspace: () => void;
  onBusinessNameChange: (value: string) => void;
  onBioChange: (value: string) => void;
  onOpenDashboard: () => void;
  onRequestLeave: () => void;
}

export function CoachProfileFields({
  coachWorkspaceEnabled,
  businessName,
  bio,
  businessNameError,
  bioError,
  leaving,
  onToggleCoachWorkspace,
  onBusinessNameChange,
  onBioChange,
  onOpenDashboard,
  onRequestLeave,
}: CoachProfileFieldsProps) {
  const businessNameId = useId();
  const bioId = useId();
  const isRTL = useIsRTL();
  const NavChevron = isRTL ? ChevronLeft : ChevronRight;
  const businessNameErrorId = `${businessNameId}-error`;
  const bioErrorId = `${bioId}-error`;

  return (
    <SettingsCard>
      {/* Coach workspace shell preference (defaults OFF: Personal-First Solo Mode) */}
      <div className="flex flex-col">
        <div className="flex items-start gap-3 ps-4 pe-4 py-3.5 min-h-[52px]">
          <IconBox>
            <LayoutDashboard
              size={15}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)' }}
            />
          </IconBox>
          <div className="flex-1 min-w-0">
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '15px',
                fontWeight: 500,
                color: 'var(--fs-ink)',
                display: 'block',
              }}
            >
              הצגת סביבת המאמן במסך הראשי
            </span>
            <span
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: '13px',
                color: 'var(--fs-muted)',
                display: 'block',
                marginTop: '2px',
              }}
            >
              כבוי כברירת מחדל, האימונים האישיים נפתחים ראשונים
            </span>
          </div>
          <div className="shrink-0 self-center">
            <SettingsToggle
              checked={coachWorkspaceEnabled}
              onChange={onToggleCoachWorkspace}
              label="הצגת סביבת המאמן במסך הראשי"
            />
          </div>
        </div>
        <Divider />
      </div>

      {/* Direct entry to coach dashboard (always reachable even in Personal-First mode) */}
      <div className="flex flex-col">
        <button type="button" onClick={onOpenDashboard} className="settings-action-row focus-ring">
          <IconBox>
            <UserCog size={15} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />
          </IconBox>
          <span
            className="flex-1"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '15px',
              fontWeight: 500,
              color: 'var(--fs-ink)',
            }}
          >
            פתיחת מרכז המאמן
          </span>
          <NavChevron size={18} aria-hidden="true" style={{ color: 'var(--fs-muted)' }} />
        </button>
        <Divider />
      </div>

      {/* Business name */}
      <div className="flex flex-col">
        <div className="flex items-center gap-3 ps-4 pe-4 py-3.5 min-h-[52px]">
          <IconBox>
            <Dumbbell size={15} aria-hidden="true" />
          </IconBox>
          <label
            htmlFor={businessNameId}
            className="flex-1"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '15px',
              fontWeight: 500,
              color: 'var(--fs-ink)',
              cursor: 'pointer',
            }}
          >
            שם העסק
          </label>
          <input
            id={businessNameId}
            type="text"
            dir="auto"
            value={businessName}
            onChange={(e) => onBusinessNameChange(e.target.value)}
            placeholder="לדוגמה: סטודיו כוח"
            aria-invalid={Boolean(businessNameError)}
            aria-describedby={businessNameError ? businessNameErrorId : undefined}
            className="settings-input focus-ring"
          />
        </div>
        {businessNameError && (
          <p
            id={businessNameErrorId}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '12px',
              color: 'var(--color-error-fg)',
              marginInline: '16px',
              marginBottom: '8px',
              marginTop: 0,
            }}
            role="alert"
          >
            {businessNameError}
          </p>
        )}
        <Divider />
      </div>

      {/* Bio */}
      <div className="flex flex-col">
        <div className="flex items-start gap-3 ps-4 pe-4 py-3.5 min-h-[52px]">
          <IconBox>
            <Users size={15} aria-hidden="true" />
          </IconBox>
          <label
            htmlFor={bioId}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '15px',
              fontWeight: 500,
              color: 'var(--fs-ink)',
              paddingTop: '2px',
              flexShrink: 0,
              cursor: 'pointer',
            }}
          >
            אודות
          </label>
          <textarea
            id={bioId}
            dir="auto"
            value={bio}
            onChange={(e) => onBioChange(e.target.value)}
            placeholder="ספרו על הניסיון ועל תחומי ההתמחות שלכם"
            rows={3}
            aria-invalid={Boolean(bioError)}
            aria-describedby={bioError ? bioErrorId : undefined}
            className="settings-textarea focus-ring"
          />
        </div>
        {bioError && (
          <p
            id={bioErrorId}
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: '12px',
              color: 'var(--color-error-fg)',
              marginInline: '16px',
              marginBottom: '8px',
              marginTop: 0,
            }}
            role="alert"
          >
            {bioError}
          </p>
        )}
        <Divider />
      </div>

      {/* Leave coach mode — server refuses with active clients; returning requires team approval */}
      <div className="flex flex-col gap-3 ps-4 pe-4 py-4">
        <Button
          variant="secondary"
          shape="sharp"
          isLoading={leaving}
          onClick={onRequestLeave}
          aria-label="חזרה לחשבון מתאמן"
          fullWidth
        >
          חזרה לחשבון מתאמן
        </Button>
        <p
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: '12px',
            color: 'var(--fs-muted)',
            margin: 0,
            lineHeight: 1.5,
          }}
        >
          החשבון יחזור למצב מתאמן. חזרה למצב מאמן בעתיד תדרוש אישור מחדש מצוות האפליקציה.
        </p>
      </div>
    </SettingsCard>
  );
}
