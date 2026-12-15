// ============================================================================
// PUBLIC PROFILE PAGE — פרופיל ציבורי · route /u/:userId
//
// Read-only public view of another user's profile: display name, avatar
// (initials fallback), bio, and earned achievement badges. Consumes the
// existing profile service (getPublicProfile + getUserAchievements +
// listAchievements) — never re-implements data access.
//
// FAIL-SAFE: the service returns null / [] for unconfigured Supabase, an
// unapplied migration, a private profile, or RLS denial. This page maps those
// to a composed "לא נמצא" empty state and never throws. All four UI states
// (loading / empty / error / success) are present.
//
// Design system: Fresh Steel / Obsidian (see DESIGN.md + src/styles/tokens.css)
// ============================================================================

import {
  Activity,
  Award,
  BarChart3,
  Bike,
  Calendar,
  Dumbbell,
  Flame,
  Footprints,
  Heart,
  type LucideIcon,
  Medal,
  Star,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  UserRound,
  Waves,
  Weight,
  Zap,
} from 'lucide-react';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import PageHeader from '../../components/ui/PageHeader';
import { SkeletonBox } from '../../components/ui/SkeletonLoader';
import DataContext from '../../contexts/DataContext';
import {
  getPublicProfile,
  getUserAchievements,
  listAchievements,
} from '../../services/profile/profileService';
import type { Achievement, ProfilePublic } from '../../services/profile/types';
import { getInitials } from '../../utils/getInitials';
import './publicProfile.css';

// ── Badge icon resolver ───────────────────────────────────────────────────
// Achievement.icon is a free-form string from the catalog; the service defaults
// it to 'award'. Resolve to a Lucide component, defaulting to Award (badge
// semantics) rather than the workout IconMap's Dumbbell default.
const BADGE_ICONS: Record<string, LucideIcon> = {
  award: Award,
  medal: Medal,
  trophy: Trophy,
  star: Star,
  flame: Flame,
  zap: Zap,
  target: Target,
  timer: Timer,
  heart: Heart,
  activity: Activity,
  dumbbell: Dumbbell,
  weight: Weight,
  footprints: Footprints,
  bike: Bike,
  waves: Waves,
  calendar: Calendar,
  'bar-chart': BarChart3,
  'trending-up': TrendingUp,
};

const getBadgeIcon = (name: string): LucideIcon => BADGE_ICONS[name] ?? Award;

type LoadState = 'loading' | 'error' | 'ready';

function PageShell({ title, children }: { title: string; children: React.ReactNode }) {
  const navigate = useNavigate();
  const insideAppShell = use(DataContext) !== undefined;
  // Mirror the app's back convention (MyCoach / WorkoutDetail / CoachPage): pop
  // in-app history when there is somewhere to pop to, else fall back to the
  // community feed — the list this profile is a detail of — so a cold deep-link
  // to /u/:id is never a dead-end.
  const goBack = () => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (idx && idx > 0) navigate(-1);
    else navigate('/community');
  };
  return (
    // The wash stays FULL-BLEED: capping the element that paints the
    // background/ambient mesh would shrink it to a 480px strip down the middle
    // of a wide screen. The cap belongs on the column below.
    <div
      className="public-profile-root min-h-screen min-h-[100dvh] ambient-mesh ambient-mesh-soft"
      dir="rtl"
      lang="he"
    >
      <PageHeader title={title} eyebrow="SparkOS Fitness" onBack={goBack} />
      {/* `.page-shell` (components.css) is the house content container: 480px
          max-width + margin-inline auto + 20px padding-inline + the fixed-nav
          bottom clearance. Render <div> inside AppShell to avoid nested <main>. */}
      {insideAppShell ? (
        <div className="page-shell pt-6">{children}</div>
      ) : (
        <main className="page-shell pt-6">{children}</main>
      )}
    </div>
  );
}

// ── State views ─────────────────────────────────────────────────────────────
function LoadingView() {
  return (
    <PageShell title="פרופיל ציבורי">
      <output className="block" aria-busy="true" aria-label="טוען פרופיל">
        {/* Avatar + name skeleton — matches the success layout shape */}
        <div className="public-profile-card public-profile-card--spaced">
          <div className="flex flex-col items-center">
            <SkeletonBox width={96} height={96} borderRadius="full" className="mb-3.5" />
            <SkeletonBox width={160} height={22} borderRadius="6px" />
            <SkeletonBox width={220} height={14} borderRadius="6px" className="mt-3" />
          </div>
        </div>
        <div className="public-profile-card">
          <SkeletonBox width={120} height={16} borderRadius="6px" />
          <div className="mt-4 grid grid-cols-3 gap-3">
            {['s1', 's2', 's3'].map((k) => (
              <SkeletonBox key={k} height={96} borderRadius="14px" />
            ))}
          </div>
        </div>
      </output>
    </PageShell>
  );
}

function NotFoundView({ onRetry }: { onRetry?: () => void }) {
  return (
    <PageShell title="פרופיל ציבורי">
      <div className="public-profile-card public-profile-card--empty">
        <div className="public-profile-empty-icon flex items-center justify-center">
          <UserRound size={32} aria-hidden="true" />
        </div>
        <h2 className="public-profile-empty-heading">הפרופיל לא נמצא</h2>
        <p className="public-profile-empty-copy">ייתכן שהפרופיל פרטי, הוסר, או שהקישור שגוי.</p>
        {onRetry && (
          <button type="button" onClick={onRetry} className="public-profile-retry-btn focus-ring">
            נסו שוב
          </button>
        )}
      </div>
    </PageShell>
  );
}

// ── Achievement badge ────────────────────────────────────────────────────────
function BadgeTile({ achievement }: { achievement: Achievement }) {
  const Icon = getBadgeIcon(achievement.icon);
  return (
    <li className="public-profile-badge-tile flex flex-col items-center text-center">
      <span className="public-profile-badge-icon flex items-center justify-center">
        <Icon size={22} aria-hidden="true" strokeWidth={2.2} />
      </span>
      <span className="public-profile-badge-title">{achievement.title}</span>
      {achievement.description && (
        <span className="public-profile-badge-desc">{achievement.description}</span>
      )}
    </li>
  );
}

// ── Main component ───────────────────────────────────────────────────────────
export default function PublicProfilePage() {
  const { userId } = useParams<{ userId: string }>();
  const [state, setState] = useState<LoadState>(() => (userId ? 'loading' : 'error'));
  const [profile, setProfile] = useState<ProfilePublic | null>(null);
  const [badges, setBadges] = useState<Achievement[]>([]);
  const activeTokenRef = useRef<{ active: boolean }>({ active: false });

  const startLoadProfile = useCallback((targetUserId: string | undefined): (() => void) => {
    activeTokenRef.current.active = false;
    const token = { active: true };
    activeTokenRef.current = token;

    if (!targetUserId) {
      setState('error');
      return () => {
        token.active = false;
      };
    }

    setState('loading');

    // Launch all three reads together — each is fail-safe (returns
    // null/[] rather than throwing), so the badge reads are harmless even
    // when the profile turns out to be missing/private.
    void Promise.all([
      getPublicProfile(targetUserId),
      getUserAchievements(targetUserId),
      listAchievements(),
    ])
      .then(([p, earned, catalog]) => {
        if (!token.active) return;
        if (!p) {
          setProfile(null);
          setState('ready');
          return;
        }
        setProfile(p);
        // Resolve earned badges against the catalog for titles/icons.
        const byId = new Map(catalog.map((a) => [a.id, a]));
        const resolved = earned
          .map((e) => byId.get(e.achievementId))
          .filter((a): a is Achievement => a != null);
        setBadges(resolved);
        setState('ready');
      })
      .catch(() => {
        if (token.active) setState('error');
      });

    return () => {
      token.active = false;
    };
  }, []);

  useEffect(() => startLoadProfile(userId), [userId, startLoadProfile]);

  const handleRetry = useCallback(() => {
    startLoadProfile(userId);
  }, [userId, startLoadProfile]);

  if (state === 'loading') return <LoadingView />;
  if (state === 'error' || !profile) return <NotFoundView onRetry={handleRetry} />;

  const name = profile.displayName?.trim() ?? '';
  const initials = getInitials(name);

  return (
    <PageShell title="פרופיל ציבורי">
      {/* Identity card */}
      <section className="public-profile-card public-profile-card--spaced" aria-label="פרטי פרופיל">
        <div className="flex flex-col items-center text-center">
          {profile.avatarUrl ? (
            <img
              src={profile.avatarUrl}
              alt={name ? `תמונת הפרופיל של ${name}` : 'תמונת פרופיל'}
              width={96}
              height={96}
              loading="lazy"
              className="public-profile-avatar-img"
            />
          ) : (
            <div
              aria-hidden="true"
              className="public-profile-avatar-fallback flex items-center justify-center"
            >
              {initials ? (
                <span className="public-profile-initials">{initials}</span>
              ) : (
                <UserRound size={40} />
              )}
            </div>
          )}

          <h2 className="public-profile-name">
            <bdi>{name || 'משתמש'}</bdi>
          </h2>

          {profile.bio?.trim() && (
            <p dir="auto" className="public-profile-bio">
              {profile.bio.trim()}
            </p>
          )}
        </div>
      </section>

      {/* Achievements */}
      <section className="public-profile-card" aria-label="הישגים">
        <h2 className="public-profile-heading">הישגים</h2>
        {badges.length === 0 ? (
          <div className="public-profile-empty-badges flex flex-col items-center text-center">
            <Medal size={28} aria-hidden="true" className="mb-2" />
            <p className="public-profile-empty-badges-text">עדיין אין הישגים להצגה.</p>
          </div>
        ) : (
          <ul className="grid grid-cols-3 gap-3 list-none p-0 m-0">
            {badges.map((b) => (
              <BadgeTile key={b.id} achievement={b} />
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}
