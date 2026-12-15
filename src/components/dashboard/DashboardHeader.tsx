import { m } from 'framer-motion';
import { Settings, Zap } from 'lucide-react';
import { memo, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useOptionalSettings } from '../../contexts/SettingsContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { greeting } from '../../utils/dateUtils';
import { safeJsonParse } from '../../utils/safeJson';
import { parseUserProfile } from '../../utils/validation';
import { levelFromXp } from '../../utils/workoutLevels';
import { getTotalXp } from '../../utils/xpStore';
import { EmberTideThemeSwitch } from '../ui/EmberTideThemeSwitch';
import { TACTILE_PRESS } from './surfaceStyles';

interface DashboardHeaderProps {
  hasSessionToday?: boolean;
  /**
   * Factual one-line status for a trainee WITH history (last workout + this
   * week's count). When omitted — first run — the onboarding instruction stays.
   */
  subtitle?: string | null;
}

export const DashboardHeader = memo(function DashboardHeader({
  hasSessionToday = false,
  subtitle = null,
}: DashboardHeaderProps) {
  const userName = useMemo(() => {
    const raw = safeJsonParse(localStorage.getItem('user_profile'));
    return parseUserProfile(raw).name ?? null;
  }, []);

  const todayFull = useMemo(
    () =>
      new Date().toLocaleDateString('he-IL', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
    []
  );

  const currentGreeting = useMemo(() => greeting(), []);
  const reduced = useReducedMotion();
  const settingsCtx = useOptionalSettings();

  // Ambient XP presence: null until the lifter has earned their first XP
  // (fresh installs show no dead chrome), otherwise the current ladder level.
  const levelInfo = useMemo(() => {
    const xpTotal = getTotalXp();
    if (xpTotal <= 0) return null;
    return levelFromXp(xpTotal);
  }, []);
  const level = levelInfo?.level ?? null;
  const intoNext = levelInfo ? levelInfo.levelSpan - levelInfo.intoLevel : 0;

  return (
    <header
      className="glass-bar page-header-edge flex items-start justify-center"
      style={{
        paddingTop: 'max(16px, var(--safe-block-start))',
        paddingInlineStart: 'max(var(--content-padding), var(--safe-inline-start))',
        paddingInlineEnd: 'max(var(--content-padding), var(--safe-inline-end))',
        paddingBottom: 14,
        position: 'sticky',
        top: 0,
        zIndex: 20,
      }}
      aria-label="כותרת לוח הבקרה"
    >
      {/* Hairline bottom edge — Apple nav separator */}
      <m.span
        aria-hidden="true"
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        style={{
          position: 'absolute',
          insetInlineStart: 0,
          insetInlineEnd: 0,
          bottom: 0,
          height: '0.5px',
          background: 'var(--color-separator)',
        }}
      />
      <div className="page-header-inner items-start gap-3">
        <div className="flex-1 min-w-0">
          <p
            className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 500,
              color: 'var(--fs-muted)',
              margin: 0,
              lineHeight: 1.35,
            }}
          >
            <span>{todayFull}</span>
            {hasSessionToday && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className="inline-flex items-center gap-1.5"
                  style={{
                    color: 'var(--fs-accent-text)',
                    fontWeight: 600,
                  }}
                >
                  <span
                    aria-hidden="true"
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: 9999,
                      background: 'var(--fs-accent)',
                      flexShrink: 0,
                    }}
                  />
                  פעיל היום
                </span>
              </>
            )}
          </p>

          <h1
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 'clamp(24px, 6vw, 30px)',
              lineHeight: 1.15,
              letterSpacing: '-0.02em',
              color: 'var(--fs-ink)',
              margin: '3px 0 0',
            }}
          >
            {currentGreeting}
            {userName ? (
              <>
                {', '}
                <bdi>{userName}</bdi>
              </>
            ) : null}
          </h1>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              color: 'var(--fs-muted)',
              fontWeight: 500,
              lineHeight: 1.4,
              margin: '4px 0 0',
            }}
          >
            {subtitle
              ? subtitle
              : hasSessionToday
                ? 'יפה — אפשר להוסיף אימון נוסף אם בא לכם'
                : 'היום: התחילו אימון מהכפתור למטה'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          {settingsCtx && (
            <EmberTideThemeSwitch
              isDark={settingsCtx.settings.darkMode}
              onToggle={() =>
                settingsCtx.updateSettings({ darkMode: !settingsCtx.settings.darkMode })
              }
              size="md"
              label="מעבר בין מצב בהיר למצב כהה"
            />
          )}
          {/* Level chip — quiet ambient presence for the XP ladder (hidden until
            the first session awards XP). Links to Progress, where the full
            level card lives. */}
          {level !== null && (
            <Link
              to="/progress"
              aria-label={`רמה ${level} · עוד ${intoNext} XP לרמה ${level + 1}`}
              className={`focus-ring ${TACTILE_PRESS} inline-flex items-center justify-center gap-0.5 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full shrink-0 [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
              style={{
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                textDecoration: 'none',
              }}
            >
              <Zap
                size={13}
                strokeWidth={2.4}
                aria-hidden="true"
                style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
              />
              <span
                dir="ltr"
                className="kinetic-number"
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 12.5,
                  fontWeight: 700,
                  lineHeight: 1,
                  color: 'var(--fs-ink)',
                }}
              >
                {level}
              </span>
            </Link>
          )}
          <Link
            to="/settings"
            aria-label="הגדרות"
            className={`focus-ring ${TACTILE_PRESS} shrink-0 flex lg:hidden items-center justify-center w-11 h-11 min-w-[44px] min-h-[44px] rounded-full [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
            style={{
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
            }}
          >
            <Settings size={18} style={{ color: 'var(--fs-ink)' }} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
});

export default DashboardHeader;
