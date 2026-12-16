import { Dumbbell, Sparkles, TrendingUp, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { getPendingInviteCode, getPendingInviteRedirect } from '../../../services/authContinuation';
import '../login.css';

function pendingInvite(): string | null {
  return getPendingInviteRedirect() ? getPendingInviteCode() : null;
}

const HIGHLIGHTS = [
  {
    icon: Dumbbell,
    title: 'רישום סטים מהיר במחשב ובנייד',
    body: 'טבלת סטים חיה, קיצורי מקלדת והעתקת משקלים מהאימון הקודם בלחיצה.',
  },
  {
    icon: TrendingUp,
    title: 'גרפי כוח, 1RM ושיאים אישיים',
    body: 'מעקב אוטומטי אחר התקדמות משקלים, נפח שבועי ומוכנות שרירים.',
  },
  {
    icon: WifiOff,
    title: 'אופליין מלא + התקנה למחשב',
    body: 'הנתונים נשמרים מקומית מיד, ומסתנכרנים בענן כשמחוברים.',
  },
] as const;

export function DesktopShowcase() {
  const [inviteCode] = useState(pendingInvite);

  return (
    <aside
      aria-label="סקירת SparkOS"
      className="hidden lg:flex lg:flex-col lg:justify-between gap-8 pe-6"
    >
      <div className="space-y-6">
        {/* Brand lockup */}
        <div className="flex items-center gap-3.5">
          <div
            className="login-showcase-mark size-12 flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <Dumbbell size={24} strokeWidth={2.2} className="login-showcase-mark-icon" />
          </div>
          <div>
            <p className="login-showcase-brand-title">
              <bdi dir="ltr">SparkOS Fitness</bdi>
            </p>
            <p className="login-showcase-brand-sub">יומן כוח והתקדמות בעברית</p>
          </div>
        </div>

        {/* Editorial Headline */}
        <div className="space-y-3">
          <h1 className="login-showcase-headline">
            {inviteCode ? (
              <>
                קוד ההזמנה <span className="login-accent-text">מהמאמן</span> מחכה לכם.
              </>
            ) : (
              <>
                כתבו סטים.
                <br />
                ראו <span className="login-accent-text">התקדמות אמיתית</span>.
              </>
            )}
          </h1>
          <p className="login-showcase-lead">
            {inviteCode
              ? 'אחרי הכניסה או ההרשמה תחוברו אוטומטית למאמן שלכם ולתוכנית האימונים, בלי להקליד שום קוד.'
              : 'מערכת אימונים מדויקת למחשב ולמובייל, בנויה למהירות בחדר הכושר ולניתוח חד בבית.'}
          </p>
          {inviteCode && (
            <div className="login-showcase-invite-pill inline-flex items-center gap-2 px-3.5 py-2 rounded-xl">
              <Sparkles size={15} className="login-accent-text" aria-hidden="true" />
              <span className="login-showcase-brand-sub">קוד הזמנה:</span>
              <bdi dir="ltr" className="login-invite-code text-[13px]">
                {inviteCode}
              </bdi>
            </div>
          )}
        </div>

        {/* Capability list */}
        <ul className="space-y-3.5 list-none p-0 m-0">
          {HIGHLIGHTS.map(({ icon: Icon, title, body }) => (
            <li key={title} className="flex items-start gap-3.5">
              <span
                className="login-showcase-feature-icon size-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                aria-hidden="true"
              >
                <Icon size={18} />
              </span>
              <div className="min-w-0">
                <p className="login-showcase-feature-title">{title}</p>
                <p className="login-showcase-feature-body">{body}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Tactile live-preview specimen card */}
      <div className="login-specimen-card p-4 rounded-2xl" aria-hidden="true">
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <span className="login-specimen-title">לחיצת חזה במוט · סט 3 מתוך 4</span>
          <span className="login-specimen-badge px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0">
            <bdi dir="ltr" className="kinetic-number">
              +2.5
            </bdi>{' '}
            ק״ג מהשבוע שעבר
          </span>
        </div>

        {/* RTL-safe progress bar */}
        <div className="login-specimen-track w-full h-1.5 rounded-full overflow-hidden mb-3.5">
          <div className="login-specimen-fill h-full w-full rounded-full" />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="login-specimen-metric rounded-xl px-3 py-2.5">
            <div className="login-specimen-metric-label">משקל</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span dir="ltr" className="login-specimen-metric-value kinetic-number">
                90
              </span>
              <span className="login-specimen-metric-unit">ק״ג</span>
            </div>
          </div>
          <div className="login-specimen-metric rounded-xl px-3 py-2.5">
            <div className="login-specimen-metric-label">חזרות</div>
            <div dir="ltr" className="login-specimen-metric-value kinetic-number mt-0.5">
              8
            </div>
          </div>
          <div className="login-specimen-metric rounded-xl px-3 py-2.5">
            <div className="login-specimen-metric-label">
              <bdi dir="ltr">1RM</bdi> משוער
            </div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span
                dir="ltr"
                className="login-specimen-metric-value login-specimen-metric-value--accent kinetic-number"
              >
                114
              </span>
              <span className="login-specimen-metric-unit">ק״ג</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
