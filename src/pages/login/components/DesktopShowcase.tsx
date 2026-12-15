import { Dumbbell, Sparkles, TrendingUp, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { getPendingInviteCode, getPendingInviteRedirect } from '../../../services/authContinuation';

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
            className="w-12 h-12 flex items-center justify-center shrink-0"
            style={{
              background: 'var(--fs-accent)',
              borderRadius: 14,
              boxShadow: 'var(--shadow-glow-accent)',
            }}
          >
            <span
              style={{
                fontFamily: '"Bricolage Grotesque", var(--font-display)',
                fontWeight: 700,
                fontSize: 22,
                color: 'var(--color-ink-on-accent)',
                lineHeight: 1,
              }}
            >
              FS
            </span>
          </div>
          <div>
            <p
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 18,
                color: 'var(--fs-heading)',
                margin: 0,
                lineHeight: 1.15,
              }}
            >
              SparkOS Fitness
            </p>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              יומן כוח והתקדמות בעברית
            </p>
          </div>
        </div>

        {/* Editorial Headline */}
        <div className="space-y-3">
          <h1
            style={{
              fontFamily: '"Bricolage Grotesque", var(--font-display)',
              fontWeight: 700,
              fontSize: 40,
              lineHeight: 1.14,
              letterSpacing: '-0.02em',
              color: 'var(--fs-heading)',
              textWrap: 'balance',
              margin: 0,
            }}
          >
            {inviteCode ? (
              <>
                קוד ההזמנה <span style={{ color: 'var(--fs-accent-text)' }}>מהמאמן</span> מחכה לכם.
              </>
            ) : (
              <>
                כתבו סטים.
                <br />
                ראו <span style={{ color: 'var(--fs-accent-text)' }}>התקדמות אמיתית</span>.
              </>
            )}
          </h1>
          <p
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 16,
              lineHeight: 1.6,
              color: 'var(--fs-muted)',
              margin: 0,
              maxWidth: 440,
            }}
          >
            {inviteCode
              ? 'אחרי הכניסה או ההרשמה תחוברו אוטומטית למאמן שלכם ולתוכנית האימונים — בלי להקליד שום קוד.'
              : 'מערכת אימונים מדויקת למחשב ולמובייל — בנויה למהירות בחדר הכושר ולניתוח חד בבית.'}
          </p>
          {inviteCode && (
            <div
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl"
              style={{
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
              }}
            >
              <Sparkles size={15} style={{ color: 'var(--fs-accent-text)' }} aria-hidden="true" />
              <span style={{ fontSize: 13, color: 'var(--fs-muted)' }}>קוד הזמנה:</span>
              <bdi
                dir="ltr"
                style={{
                  fontFamily: 'var(--font-mono)',
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                }}
              >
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
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                style={{
                  background: 'color-mix(in srgb, var(--fs-accent) 14%, var(--fs-surface))',
                  color: 'var(--fs-accent-text)',
                  border: '1px solid color-mix(in srgb, var(--fs-accent) 26%, transparent)',
                }}
                aria-hidden="true"
              >
                <Icon size={18} />
              </span>
              <div className="min-w-0">
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 15,
                    fontWeight: 600,
                    color: 'var(--fs-heading)',
                    margin: 0,
                  }}
                >
                  {title}
                </p>
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    lineHeight: 1.5,
                    color: 'var(--fs-muted)',
                    margin: '2px 0 0',
                  }}
                >
                  {body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* Tactile live-preview specimen card */}
      <div
        className="p-4 rounded-2xl"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-card), inset 0 0.5px 0 var(--fs-surface-shine-strong)',
        }}
        aria-hidden="true"
      >
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <span
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 13.5,
              fontWeight: 700,
              color: 'var(--fs-heading)',
            }}
          >
            לחיצת חזה במוט · סט 3 מתוך 4
          </span>
          <span
            className="px-2.5 py-0.5 rounded-full text-xs font-semibold shrink-0"
            style={{
              background: 'color-mix(in srgb, var(--fs-accent) 16%, transparent)',
              border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
              color: 'var(--fs-accent-text)',
            }}
          >
            <bdi dir="ltr" className="kinetic-number">
              +2.5
            </bdi>{' '}
            ק״ג מהשבוע שעבר
          </span>
        </div>

        {/* RTL-safe progress bar */}
        <div
          className="w-full h-1.5 rounded-full overflow-hidden mb-3.5"
          style={{ background: 'var(--fs-surface-2)' }}
        >
          <div
            className="h-full w-full rounded-full"
            style={{
              background: 'linear-gradient(270deg, var(--fs-accent), var(--fs-accent-2))',
              transform: 'scaleX(0.75)',
              transformOrigin: 'var(--progress-fill-origin-inline-start, 100% center)',
            }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div
            className="rounded-xl px-3 py-2.5"
            style={{
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>משקל</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span
                dir="ltr"
                className="kinetic-number"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 19,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                }}
              >
                90
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>ק״ג</span>
            </div>
          </div>
          <div
            className="rounded-xl px-3 py-2.5"
            style={{
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>חזרות</div>
            <div
              dir="ltr"
              className="kinetic-number mt-0.5"
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 19,
                fontWeight: 700,
                color: 'var(--fs-heading)',
              }}
            >
              8
            </div>
          </div>
          <div
            className="rounded-xl px-3 py-2.5"
            style={{
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fs-muted)' }}>1RM משוער</div>
            <div className="mt-0.5 flex items-baseline gap-1">
              <span
                dir="ltr"
                className="kinetic-number"
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 19,
                  fontWeight: 700,
                  color: 'var(--fs-accent-text)',
                }}
              >
                114
              </span>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--fs-muted)' }}>ק״ג</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
