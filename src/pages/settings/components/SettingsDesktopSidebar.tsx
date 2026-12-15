import { Bell, CloudCheck, Database, Eye, ShieldCheck, User, UserCircle } from 'lucide-react';
import { useActiveSettingsCategory } from '../hooks/useActiveSettingsCategory';
import '../settings.css';

const SETTINGS_NAV_GROUPS = [
  { title: 'חשבון', icon: UserCircle },
  { title: 'הפרופיל שלי', icon: User },
  { title: 'אימון והתראות', icon: Bell },
  { title: 'תצוגה ונגישות', icon: Eye },
  { title: 'נתונים ופרטיות', icon: Database },
] as const;

const SETTINGS_NAV_TITLES = SETTINGS_NAV_GROUPS.map((g) => g.title);

interface SettingsDesktopSidebarProps {
  cloudConnected: boolean;
  pendingSyncCount: number;
}

/**
 * Desktop sticky category outline + sync status card (hidden on mobile;
 * deliberately emits no extra h2 or aria-expanded controls).
 */
export function SettingsDesktopSidebar({
  cloudConnected,
  pendingSyncCount,
}: SettingsDesktopSidebarProps) {
  const { activeCategory, selectCategory } = useActiveSettingsCategory(SETTINGS_NAV_TITLES);

  return (
    <aside
      aria-label="ניווט בקטגוריות ההגדרות"
      className="hidden lg:block lg:col-span-4 xl:col-span-3 lg:sticky lg:top-24 space-y-4"
    >
      <div className="settings-sidebar-card p-3">
        <p
          className="px-3 pt-1 pb-2 text-xs font-bold"
          style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-hebrew)' }}
        >
          קטגוריות
        </p>
        <nav className="flex flex-col gap-0.5">
          {SETTINGS_NAV_GROUPS.map(({ title, icon: Icon }) => {
            const isActive = activeCategory === title;
            return (
              <a
                key={title}
                href={`#settings-group-${encodeURIComponent(title)}`}
                onClick={() => selectCategory(title)}
                aria-current={isActive ? 'location' : undefined}
                className="settings-nav-link focus-ring"
              >
                {isActive && <span aria-hidden="true" className="settings-nav-link-indicator" />}
                <Icon
                  size={16}
                  aria-hidden="true"
                  style={{
                    color: isActive ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
                    flexShrink: 0,
                  }}
                />
                <span>{title}</span>
              </a>
            );
          })}
        </nav>
      </div>

      <div className="settings-sidebar-card p-4 space-y-2">
        <div className="flex items-center gap-2">
          {cloudConnected ? (
            <CloudCheck
              size={16}
              aria-hidden="true"
              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
            />
          ) : (
            <ShieldCheck
              size={16}
              aria-hidden="true"
              style={{ color: 'var(--fs-muted)', flexShrink: 0 }}
            />
          )}
          <span
            className="text-sm font-semibold"
            style={{ color: 'var(--fs-ink)', fontFamily: 'var(--font-hebrew)' }}
          >
            {cloudConnected ? 'הסנכרון לענן פעיל' : 'מצב מקומי במכשיר'}
          </span>
        </div>
        <p
          className="text-xs leading-relaxed"
          style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-hebrew)' }}
        >
          {cloudConnected ? (
            pendingSyncCount > 0 ? (
              <>
                ממתינים לסנכרון:{' '}
                <span dir="ltr" className="kinetic-number">
                  {pendingSyncCount}
                </span>{' '}
                שינויים.
              </>
            ) : (
              'כל האימונים וההגדרות מגובים בחשבון שלכם.'
            )
          ) : (
            'הנתונים נשמרים מקומית. אפשר להתחבר או לייצא גיבוי JSON בכל עת.'
          )}
        </p>
      </div>
    </aside>
  );
}
