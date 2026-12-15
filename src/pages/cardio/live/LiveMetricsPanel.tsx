import { Flag, Mountain } from 'lucide-react';
import { SettingsToggle } from '../../../components/ui/SettingsToggle';
import type { CardioSplit } from '../../../types';
import type { CardioActivityConfig } from '../../../utils/cardio/activities';
import {
  UNIT_KM,
  UNIT_PACE_KM,
  type ValueWithUnit,
  formatClock,
  formatKm,
  formatPace,
} from '../../../utils/cardio/format';
import type { ManualLap } from './liveSessionState';
import type { GpsStatus, LivePhase } from './useLiveTracker';

interface LiveMetricsPanelProps {
  config: CardioActivityConfig;
  phase: LivePhase;
  gps: GpsStatus;
  usesGps: boolean;
  autoPause: boolean;
  autoPaused: boolean;
  restored: boolean;
  backgroundGps: boolean;
  locked: boolean;
  voice: boolean;
  movingSec: number;
  distanceKm: number;
  elevationGainM: number;
  avgPace: ValueWithUnit | null;
  currentPace: string | null;
  paceLabel: string;
  paceUnit: string;
  laps: readonly ManualLap[];
  splits: readonly CardioSplit[];
  onToggleAutoPause: () => void;
  onToggleVoice: () => void;
}

export function LiveMetricsPanel({
  config,
  phase,
  gps,
  usesGps,
  autoPause,
  autoPaused,
  restored,
  backgroundGps,
  locked,
  voice,
  movingSec,
  distanceKm,
  elevationGainM,
  avgPace,
  currentPace,
  paceLabel,
  paceUnit,
  laps,
  splits,
  onToggleAutoPause,
  onToggleVoice,
}: LiveMetricsPanelProps) {
  const isActivelyRunning = phase === 'running' && !autoPaused;
  const phasePillText =
    phase === 'ready'
      ? 'מוכנים ליציאה'
      : autoPaused
        ? 'עצירה אוטומטית'
        : phase === 'paused'
          ? 'בהשהיה'
          : 'במדידה';

  const trayCount = [avgPace, elevationGainM > 0, laps.length > 0].filter(Boolean).length;

  return (
    <div className="cardio-live-body cardio-live-body--narrow">
      {restored && phase !== 'ready' && (
        <output className="cardio-note block">המשכנו מהנקודה שבה עצרתם.</output>
      )}

      <section
        data-atmo="cardio"
        aria-label="שעון ונתוני אימון חיים"
        className="atmo-hero-card flex flex-col items-center gap-3 text-center pt-5 px-[18px] pb-[18px]"
      >
        <div className="flex items-center justify-center gap-2 flex-wrap">
          <span className="atmo-pill">
            <span
              aria-hidden="true"
              className={
                isActivelyRunning
                  ? 'inline-block size-2 rounded-full animate-pulse motion-reduce:animate-none'
                  : 'inline-block size-2 rounded-full'
              }
              style={{
                background: isActivelyRunning
                  ? 'var(--fs-accent)'
                  : phase === 'paused' || autoPaused
                    ? 'var(--fs-warn)'
                    : 'var(--fs-muted)',
              }}
            />
            {phasePillText}
          </span>
        </div>

        <div className="cardio-live-hero pt-2 pb-1">
          <span
            dir="ltr"
            className="cardio-live-hero-value kinetic-number tabular-nums"
            aria-live="off"
          >
            {formatClock(movingSec)}
          </span>
          <span className="cardio-live-label">
            {autoPaused
              ? 'עצירה אוטומטית, ממשיכים כשתזוזו'
              : phase === 'paused'
                ? 'השעון מושהה'
                : 'זמן פעיל'}
          </span>
        </div>

        {trayCount > 0 && (
          <ul
            className="atmo-kpi-tray list-none m-0 p-0 w-full"
            aria-label="מדדים משניים"
            style={{ gridTemplateColumns: `repeat(${trayCount}, minmax(0, 1fr))` }}
          >
            {avgPace && (
              <li className="atmo-kpi-cell items-center text-center">
                <span className="cardio-live-label">{paceLabel} ממוצע</span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-lg font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                >
                  {avgPace.value}
                </span>
                <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                  {avgPace.unit}
                </span>
              </li>
            )}
            {elevationGainM > 0 && (
              <li className="atmo-kpi-cell items-center text-center">
                <span className="cardio-live-label inline-flex items-center gap-1">
                  <Mountain size={12} aria-hidden="true" />
                  עלייה
                </span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-lg font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                >
                  {Math.round(elevationGainM)}
                </span>
                <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                  מ׳
                </span>
              </li>
            )}
            {laps.length > 0 && (
              <li className="atmo-kpi-cell items-center text-center">
                <span className="cardio-live-label inline-flex items-center gap-1">
                  <Flag size={12} aria-hidden="true" />
                  הקפות
                </span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-lg font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                >
                  {laps.length}
                </span>
                <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                  אחרונה{' '}
                  <span className="kinetic-number tabular-nums" dir="ltr">
                    {formatClock(laps[laps.length - 1]?.lapSec ?? 0)}
                  </span>
                </span>
              </li>
            )}
          </ul>
        )}
      </section>

      {usesGps ? (
        <section className="cardio-live-stats" aria-label="מרחק וקצב נוכחי">
          <div className="cardio-live-stat">
            <span className="cardio-live-label">מרחק</span>
            <span
              dir="ltr"
              className="cardio-live-stat-value cardio-live-stat-value--lg kinetic-number tabular-nums"
            >
              {formatKm(distanceKm)}
            </span>
            <span className="cardio-live-stat-unit">{UNIT_KM}</span>
          </div>
          <div className="cardio-live-stat">
            <span className="cardio-live-label">{paceLabel} עכשיו</span>
            <span
              dir="ltr"
              className="cardio-live-stat-value cardio-live-stat-value--lg kinetic-number tabular-nums"
            >
              {currentPace ?? '—'}
            </span>
            <span className="cardio-live-stat-unit">{paceUnit}</span>
          </div>
        </section>
      ) : (
        <p className="cardio-note">
          {config.distanceMatters
            ? 'אפשר להזין את המרחק מהמכשיר בסיום.'
            : 'בסיום תוכלו להוסיף דופק וקלוריות מהשעון.'}
        </p>
      )}

      {usesGps && !backgroundGps && (
        <p className="cardio-note">
          בדפדפן המדידה נעצרת כשהמסך כבוי, ולכן המסך נשאר דלוק. באפליקציה לאנדרואיד המדידה ממשיכה גם
          עם מסך כבוי.
        </p>
      )}

      {(gps === 'denied' || gps === 'unavailable') && (
        <p className="cardio-note cardio-note--warn" role="alert">
          {gps === 'denied'
            ? 'כדי למדוד מרחק צריך לאשר גישה למיקום בהגדרות הטלפון. השעון ממשיך לרוץ, ואת המרחק אפשר להזין בסיום.'
            : 'לא נמצאה קליטת GPS. השעון ממשיך לרוץ, ואת המרחק אפשר להזין בסיום.'}
        </p>
      )}

      {laps.length > 0 && (
        <section aria-label="הקפות ידניות" className="space-y-2">
          <h2 className="cardio-live-label m-0">הקפות</h2>
          <ul className="cardio-splits">
            {[...laps]
              .reverse()
              .slice(0, 5)
              .map((lap) => (
                <li key={lap.index}>
                  <span className="font-semibold">
                    הקפה{' '}
                    <span dir="ltr" className="kinetic-number tabular-nums">
                      {lap.index}
                    </span>
                  </span>
                  <span className="inline-flex items-center gap-3">
                    {lap.distanceKm !== null && lap.distanceKm > 0 && (
                      <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                        <span dir="ltr" className="kinetic-number tabular-nums">
                          {formatKm(lap.distanceKm)}
                        </span>{' '}
                        {UNIT_KM}
                      </span>
                    )}
                    <span
                      dir="ltr"
                      className="kinetic-number tabular-nums font-bold"
                      style={{ color: 'var(--fs-ink)' }}
                    >
                      {formatClock(lap.lapSec)}
                    </span>
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {splits.length > 0 && (
        <section aria-label="קילומטרים" className="space-y-2">
          <h2 className="cardio-live-label m-0">קילומטרים</h2>
          <ul className="cardio-splits">
            {[...splits]
              .reverse()
              .slice(0, 5)
              .map((s) => (
                <li key={s.index}>
                  <span className="font-semibold">
                    ק״מ{' '}
                    <span dir="ltr" className="kinetic-number tabular-nums">
                      {s.index}
                    </span>
                  </span>
                  <span>
                    <span dir="ltr" className="kinetic-number tabular-nums font-bold">
                      {formatPace(s.seconds / s.distanceKm)}
                    </span>{' '}
                    <span style={{ color: 'var(--fs-muted)' }}>{UNIT_PACE_KM}</span>
                  </span>
                </li>
              ))}
          </ul>
        </section>
      )}

      {usesGps && phase !== 'running' && !locked && (
        <div className="cardio-toggles cardio-toggles--card">
          <div className="cardio-toggle-row">
            <span>עצירה אוטומטית כשעומדים</span>
            <SettingsToggle
              checked={autoPause}
              onChange={onToggleAutoPause}
              label="עצירה אוטומטית כשעומדים"
            />
          </div>
          <div className="cardio-toggle-row">
            <span>עדכון קולי בכל קילומטר</span>
            <SettingsToggle
              checked={voice}
              onChange={onToggleVoice}
              label="עדכון קולי בכל קילומטר"
            />
          </div>
        </div>
      )}
    </div>
  );
}
