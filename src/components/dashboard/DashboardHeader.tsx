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

const HE_LONG_DATE_FMT = new Intl.DateTimeFormat('he-IL', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

interface DashboardHeaderProps {
  hasSessionToday?: boolean;
  /**
   * Factual one-line status for a trainee WITH history (last workout + this
   * week's count). When omitted (first run), the onboarding instruction stays.
   */
  subtitle?: string | null;
}

export const DashboardHeader = memo(function DashboardHeader({
  hasSessionToday = false,
  subtitle = null,
}: DashboardHeaderProps) {
  const userName = useMemo(() => {
    try {
      const raw = safeJsonParse(localStorage.getItem('user_profile'));
      return parseUserProfile(raw).name ?? null;
    } catch {
      return null;
    }
  }, []);

  const todayFull = useMemo(() => HE_LONG_DATE_FMT.format(new Date()), []);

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
      className="glass-bar page-header-edge db-header flex items-start justify-center"
      aria-label="כותרת לוח הבקרה"
    >
      {/* Hairline bottom edge — Apple nav separator */}
      <m.span
        aria-hidden="true"
        initial={reduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="db-header-hairline"
      />
      <div className="page-header-inner items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="db-header-date flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>{todayFull}</span>
            {hasSessionToday && (
              <>
                <span aria-hidden="true">·</span>
                <span className="db-header-active inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="db-header-active-dot" />
                  פעיל היום
                </span>
              </>
            )}
          </p>

          <h1 className="db-header-title">
            {currentGreeting}
            {userName ? (
              <>
                {', '}
                <bdi>{userName}</bdi>
              </>
            ) : null}
          </h1>
          <p className="db-header-subtitle">
            {subtitle
              ? subtitle
              : hasSessionToday
                ? 'יפה, אפשר להוסיף אימון נוסף אם בא לכם'
                : 'היום: התחילו אימון מהכפתור למטה'}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          {settingsCtx && (
            <div className="lg:hidden">
              <EmberTideThemeSwitch
                isDark={settingsCtx.settings.darkMode}
                onToggle={() =>
                  settingsCtx.updateSettings({ darkMode: !settingsCtx.settings.darkMode })
                }
                size="md"
                label="מעבר בין מצב בהיר למצב כהה"
              />
            </div>
          )}
          {/* Level chip — quiet ambient presence for the XP ladder (hidden until
            the first session awards XP). Links to Progress, where the full
            level card lives. */}
          {level !== null && (
            <Link
              to="/progress"
              aria-label={`רמה ${level} · עוד ${intoNext} XP לרמה ${level + 1}`}
              className={`focus-ring ${TACTILE_PRESS} db-header-pill-btn inline-flex items-center justify-center gap-0.5 size-11 min-w-[44px] min-h-[44px] rounded-full shrink-0 [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
            >
              <Zap
                size={13}
                strokeWidth={2.4}
                aria-hidden="true"
                className="shrink-0"
                style={{ color: 'var(--fs-accent-text)' }}
              />
              <span dir="ltr" className="kinetic-number db-header-level-num">
                {level}
              </span>
            </Link>
          )}
          <Link
            to="/settings"
            aria-label="הגדרות"
            className={`focus-ring ${TACTILE_PRESS} db-header-pill-btn shrink-0 flex lg:hidden items-center justify-center size-11 min-w-[44px] min-h-[44px] rounded-full [@media(hover:hover)]:hover:border-[var(--color-border-strong)]`}
          >
            <Settings size={18} style={{ color: 'var(--fs-ink)' }} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
});

export default DashboardHeader;
