import { ChevronLeft, ChevronRight, Dumbbell, UserCog, Users } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CoachRequestCard } from '../../../components/coach/CoachRequestCard';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { useCoach } from '../../../contexts/CoachContext';
import { updateMyCoachProfile } from '../../../services/coach';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';
import { SavedIndicator } from '../components/SavedIndicator';
import { useSavedFlash } from '../hooks/useAutosave';

const DEBOUNCE_MS = 600;

/**
 * Coach section — Fresh Steel / Obsidian design language.
 *
 * Coach: autosaving businessName + bio fields, navigation to /coach, and the
 * voluntary exit back to a trainee account. Trainee: the coach-request card
 * (ask the app owner for a coach account; nothing self-promotes).
 */
export function CoachSection() {
  const { isCoach, coachProfile, loading, disable } = useCoach();
  const navigate = useNavigate();
  const { saved, flash } = useSavedFlash();
  const businessNameId = useId();
  const bioId = useId();

  // Leave-coach-mode flow state
  const [leaving, setLeaving] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);

  // Local field state (controlled inputs, debounced save)
  const [businessName, setBusinessName] = useState(coachProfile?.businessName ?? '');
  const [bio, setBio] = useState(coachProfile?.bio ?? '');
  const [businessNameError, setBusinessNameError] = useState<string | null>(null);
  const [bioError, setBioError] = useState<string | null>(null);

  const businessNameDirtyRef = useRef(false);
  const bioDirtyRef = useRef(false);
  const businessNameTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bioTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Hydrate fields when CoachContext finishes loading on cold mount (without
  // overwriting anything the coach has already started typing).
  useEffect(() => {
    if (!coachProfile) {
      businessNameDirtyRef.current = false;
      bioDirtyRef.current = false;
      setBusinessName('');
      setBio('');
      return;
    }
    if (!businessNameDirtyRef.current) {
      setBusinessName(coachProfile.businessName ?? '');
    }
    if (!bioDirtyRef.current) {
      setBio(coachProfile.bio ?? '');
    }
  }, [coachProfile]);

  // Clear pending debounce timers on unmount so unmounted writes never fire.
  useEffect(
    () => () => {
      if (businessNameTimer.current) clearTimeout(businessNameTimer.current);
      if (bioTimer.current) clearTimeout(bioTimer.current);
    },
    []
  );

  // ── Debounced save helpers ─────────────────────────────────────────────────

  const saveField = useCallback(
    async (
      updates: Parameters<typeof updateMyCoachProfile>[0],
      setError: (e: string | null) => void
    ) => {
      const { error } = await updateMyCoachProfile(updates);
      if (error) {
        setError(error);
      } else {
        setError(null);
        flash();
      }
    },
    [flash]
  );

  const handleBusinessNameChange = (value: string) => {
    businessNameDirtyRef.current = true;
    setBusinessName(value);
    setBusinessNameError(null);
    if (businessNameTimer.current) clearTimeout(businessNameTimer.current);
    businessNameTimer.current = setTimeout(() => {
      void saveField({ businessName: value }, setBusinessNameError);
    }, DEBOUNCE_MS);
  };

  const handleBioChange = (value: string) => {
    bioDirtyRef.current = true;
    setBio(value);
    setBioError(null);
    if (bioTimer.current) clearTimeout(bioTimer.current);
    bioTimer.current = setTimeout(() => {
      void saveField({ bio: value }, setBioError);
    }, DEBOUNCE_MS);
  };

  // ── Leave handler ───────────────────────────────────────────────────────────

  const handleLeave = async () => {
    setLeaveConfirmOpen(false);
    setLeaving(true);
    try {
      await disable();
      showToast('חזרתם לחשבון מתאמן', 'success');
      navigate('/');
    } catch (err) {
      // The server refuses while active/pending client links exist.
      const message =
        err instanceof Error && err.message.includes('coach_has_active_clients')
          ? 'יש לכם מתאמנים פעילים. סיימו את הקשר איתם במסך המתאמנים ואז נסו שוב.'
          : 'היציאה מחשבון מאמן נכשלה. נסו שוב.';
      showToast(message, 'error');
    } finally {
      setLeaving(false);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  // Avoid flicker while context initialises
  if (loading) return null;

  // Coach status is server-assigned. A trainee cannot grant it to themselves;
  // they can only ask the app owner, who approves on the operator screen.
  if (!isCoach) return <CoachRequestCard sectionLabel="חשבון מאמן" />;

  // ── Coach view ──────────────────────────────────────────────────────────────

  // Determine RTL for chevron direction (Hebrew-first app is RTL by default)
  const isRTL = document.documentElement.dir !== 'ltr';
  const NavChevron = isRTL ? ChevronLeft : ChevronRight;

  return (
    <div className="mb-5">
      <SectionLabel trailing={<SavedIndicator saved={saved} />}>מאמן</SectionLabel>
      <SettingsCard>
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
              onChange={(e) => handleBusinessNameChange(e.target.value)}
              placeholder="לדוגמה: סטודיו כוח"
              className="focus-ring"
              style={{
                width: '144px',
                minHeight: '44px',
                padding: '6px 10px',
                fontSize: '14px',
                backgroundColor: 'var(--fs-surface)',
                border: '1px solid var(--color-border-strong)',
                borderRadius: 12,
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                textAlign: 'start',
              }}
            />
          </div>
          {businessNameError && (
            <p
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
              onChange={(e) => handleBioChange(e.target.value)}
              placeholder="ספרו על הניסיון ועל תחומי ההתמחות שלכם"
              rows={3}
              className="focus-ring"
              style={{
                flex: 1,
                minHeight: '72px',
                padding: '6px 10px',
                fontSize: '14px',
                backgroundColor: 'var(--fs-surface)',
                border: '1px solid var(--color-border-strong)',
                borderRadius: 12,
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
                resize: 'vertical',
                lineHeight: '1.5',
              }}
            />
          </div>
          {bioError && (
            <p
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

        {/* Navigate to coach dashboard */}
        <SettingsRow
          icon={
            <IconBox>
              <UserCog size={15} aria-hidden="true" />
            </IconBox>
          }
          label="ניהול מתאמנים"
          divider
        >
          <button
            type="button"
            onClick={() => navigate('/coach')}
            aria-label="מעבר לניהול מתאמנים"
            className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100 rounded-xl hover:bg-[var(--fs-overlay-hover)] transition-[background-color,transform] duration-150"
            style={{
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              minWidth: 44,
              minHeight: 44,
              padding: '4px',
              color: 'var(--fs-muted)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <NavChevron size={18} aria-hidden="true" />
          </button>
        </SettingsRow>

        {/* Leave coach mode — server refuses with active clients; returning requires team approval */}
        <div className="flex flex-col gap-3 ps-4 pe-4 py-4">
          <Button
            variant="secondary"
            shape="sharp"
            isLoading={leaving}
            onClick={() => setLeaveConfirmOpen(true)}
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
      <ConfirmDialog
        isOpen={leaveConfirmOpen}
        variant="warning"
        title="לחזור לחשבון מתאמן?"
        description="מסך הבית והניווט יחזרו לחווית המתאמן. אי אפשר לצאת ממצב מאמן כשיש מתאמנים פעילים — סיימו אותם קודם במסך המתאמנים."
        confirmLabel="חזרה למתאמן"
        cancelLabel="ביטול"
        onConfirm={() => void handleLeave()}
        onCancel={() => setLeaveConfirmOpen(false)}
      />
    </div>
  );
}

export default CoachSection;
