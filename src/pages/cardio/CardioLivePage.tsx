// ============================================================================
// CardioLivePage (/cardio/live?activity=run) — track an effort as it happens.
// ============================================================================
// Clock for every activity; GPS distance, live pace, km splits and a spoken
// update each kilometre for the outdoor ones. Finishing opens the same form as
// manual logging, pre-filled with what was measured, so the user can correct a
// treadmill distance or add heart rate before saving.

import { Flag, Lock, MapPin, Mountain, Pause, Play, Square, Unlock, X } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ActivityIcon } from '../../components/cardio/ActivityIcon';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { SettingsToggle } from '../../components/ui/SettingsToggle';
import { useData } from '../../contexts/DataContext';
import { useBackHandler } from '../../platform/useDismissible';
import { requestReminderPermission } from '../../services/localRemindersSync';
import { readLastActivity, rememberLastActivity } from '../../services/running/cardioPrefs';
import { saveWorkoutSession } from '../../services/sessionDb';
import type { CardioActivity, CardioSplit } from '../../types';
import {
  UNIT_KM,
  buildCardioSession,
  cardioActivityConfig,
  cardioPace,
  formatClock,
  formatKm,
  formatPace,
  isCardioActivity,
  paceByStyle,
} from '../../utils/cardio';
import { logger } from '../../utils/logger';
import { CardioEntryForm, type CardioFormValues } from './components/CardioEntryForm';
import { secToDurationParts } from './components/DurationField';
import { simplifyRoute } from './live/geo';
import { hasBackgroundGps } from './live/geoSource';
import {
  announce,
  readVoicePref,
  splitAnnouncement,
  useScreenAwake,
  writeVoicePref,
} from './live/liveFeedback';
import { type GpsStatus, useLiveTracker } from './live/useLiveTracker';
import { useBodyWeightKg } from './useBodyWeightKg';
import './cardio.css';

interface ManualLap {
  index: number;
  elapsedSec: number;
  lapSec: number;
  distanceKm: number | null;
}

const GPS_TEXT: Record<GpsStatus, { text: string; tone: 'good' | 'warn' | 'neutral' }> = {
  off: { text: 'GPS כבוי', tone: 'neutral' },
  searching: { text: 'מחפשים GPS…', tone: 'neutral' },
  good: { text: 'GPS תקין', tone: 'good' },
  weak: { text: 'קליטה חלשה', tone: 'warn' },
  denied: { text: 'אין הרשאה למיקום', tone: 'warn' },
  unavailable: { text: 'GPS לא זמין', tone: 'warn' },
};

const TACTILE_CLS =
  'transition-transform duration-150 active:scale-[0.97] motion-reduce:active:scale-100';

export default function CardioLivePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refreshData } = useData();
  const weightKg = useBodyWeightKg();
  const fromQuery = params.get('activity');
  const requested: CardioActivity = isCardioActivity(fromQuery) ? fromQuery : readLastActivity();

  const [voice, setVoice] = useState(readVoicePref);
  const onSplit = useCallback(
    (split: CardioSplit) => {
      if (voice) announce(splitAnnouncement(split));
    },
    [voice]
  );
  const t = useLiveTracker(requested, onSplit);
  const config = cardioActivityConfig(t.activity);

  const [confirmExit, setConfirmExit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [laps, setLaps] = useState<ManualLap[]>([]);
  const [liveStatusMsg, setLiveStatusMsg] = useState('');

  useScreenAwake(t.phase === 'running');

  // Android 13+: the tracking notification (which keeps GPS alive with the
  // screen off) needs the notification permission. Ask at the moment it is
  // needed — tapping "התחלה" on an outdoor activity — never on screen open.
  // Awaited: Android runs one permission dialog at a time, and the location
  // request the GPS watcher makes would otherwise be cancelled by this one.
  const [starting, setStarting] = useState(false);
  const start = async () => {
    if (starting) return;
    setStarting(true);
    try {
      if (t.usesGps && hasBackgroundGps()) {
        await requestReminderPermission().catch(() => undefined);
      }
      t.start();
    } finally {
      setStarting(false);
    }
  };

  const leave = useCallback(() => navigate('/cardio', { replace: true }), [navigate]);

  const onClose = () => {
    if (locked) return;
    if (t.phase === 'ready') leave();
    else setConfirmExit(true);
  };

  const discardAndLeave = () => {
    t.discard();
    setLaps([]);
    setLocked(false);
    setConfirmExit(false);
    leave();
  };

  const handleLap = () => {
    if (locked || t.phase !== 'running') return;
    setLaps((prev) => {
      const last = prev[prev.length - 1];
      const lapSec = Math.max(0, t.movingSec - (last?.elapsedSec ?? 0));
      const prevTotalDist = prev.reduce((sum, l) => sum + (l.distanceKm ?? 0), 0);
      const lapDist = t.usesGps ? Math.max(0, t.distanceKm - prevTotalDist) : null;
      const nextIndex = prev.length + 1;
      setLiveStatusMsg(`הקפה ${nextIndex} נרשמה — ${formatClock(lapSec)}`);
      return [
        ...prev,
        {
          index: nextIndex,
          elapsedSec: t.movingSec,
          lapSec,
          distanceKm: lapDist,
        },
      ];
    });
  };

  const toggleLock = () => {
    setLocked((prev) => {
      const next = !prev;
      setLiveStatusMsg(next ? 'המסך נעול למניעת לחיצות מקריות' : 'נעילת המסך שוחררה');
      return next;
    });
  };

  const handleFinish = () => {
    setLocked(false);
    t.finish();
  };

  // Android back: before the start it leaves like the X; on the summary it
  // steps back to the session, like "חזרה לאימון". While running or paused no
  // handler is registered, so back minimizes and tracking keeps going.
  const backAction =
    t.phase === 'ready' ? leave : t.phase === 'finished' && !saving ? t.reopen : undefined;
  useBackHandler(backAction);

  const toggleVoice = () => {
    setVoice((v) => {
      writeVoicePref(!v);
      return !v;
    });
  };

  const save = async (values: CardioFormValues) => {
    setSaving(true);
    setSaveError(null);
    try {
      const { splits, points } = t.result();
      const startTimeMs = t.startedAt ?? Date.now() - values.durationSec * 1000;
      const endTimeMs = t.finishedAt ?? Date.now();
      // Splits only describe the GPS distance; a hand-corrected distance drops them.
      const gpsKm = t.distanceKm;
      const keepSplits =
        t.usesGps && values.distanceKm !== null && Math.abs(values.distanceKm - gpsKm) < 0.05;
      const session = buildCardioSession({
        activity: t.activity,
        startTime: new Date(startTimeMs).toISOString(),
        endTime: new Date(endTimeMs).toISOString(),
        durationSec: values.durationSec,
        distanceKm: values.distanceKm,
        avgHr: values.avgHr,
        maxHr: values.maxHr,
        inclinePct: values.inclinePct,
        elevationGainM: values.elevationGainM,
        calories: values.calories,
        effort: values.effort,
        runType: values.runType,
        notes: values.notes,
        splits: keepSplits ? splits : undefined,
        route:
          t.usesGps && points.length >= 2
            ? { points: simplifyRoute(points), source: 'gps' }
            : undefined,
        weightKg,
      });
      await saveWorkoutSession(session);
      t.complete();
      setLaps([]);
      setLocked(false);
      rememberLastActivity(t.activity);
      await refreshData().catch((err: unknown) =>
        logger.workout.warn('cardio live: refresh after save failed (saved anyway)', err)
      );
      navigate(`/detail/${session.id}`, { replace: true, state: { justSaved: true } });
    } catch (err: unknown) {
      logger.workout.error('cardio live: save failed', err);
      setSaveError('השמירה נכשלה. האימון לא נמחק, נסו שוב.');
      setSaving(false);
    }
  };

  // ---- finish step: the same form as manual logging, pre-filled -------------
  if (t.phase === 'finished') {
    const finishAvgPace = t.usesGps ? cardioPace(t.activity, t.distanceKm, t.movingSec) : null;
    return (
      <div className="cardio-live min-h-screen min-h-[100dvh]" dir="rtl" lang="he">
        <div className="cardio-live-top">
          <h1 className="cardio-live-title">סיכום {config.label}</h1>
        </div>
        <div className="cardio-live-body" style={{ maxWidth: 560 }}>
          <section data-atmo="cardio" aria-label="סיכום מדידה" className="atmo-hero-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="atmo-pill">
                <ActivityIcon activity={t.activity} size={14} />
                {config.label}
              </span>
              {laps.length > 0 && (
                <span
                  className="text-xs font-semibold"
                  style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
                >
                  <span className="kinetic-number tabular-nums" dir="ltr">
                    {laps.length}
                  </span>{' '}
                  {laps.length === 1 ? 'הקפה' : 'הקפות'}
                </span>
              )}
            </div>
            <div
              className="atmo-kpi-tray"
              style={{
                gridTemplateColumns:
                  t.usesGps && t.distanceKm > 0
                    ? finishAvgPace
                      ? 'repeat(3, minmax(0, 1fr))'
                      : 'repeat(2, minmax(0, 1fr))'
                    : '1fr',
              }}
            >
              <div className="atmo-kpi-cell">
                <span className="cardio-live-label">זמן פעיל</span>
                <span
                  dir="ltr"
                  className="kinetic-number tabular-nums text-xl font-bold"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                >
                  {formatClock(t.movingSec)}
                </span>
              </div>
              {t.usesGps && t.distanceKm > 0 && (
                <div className="atmo-kpi-cell">
                  <span className="cardio-live-label">מרחק</span>
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--atmo-text)' }}
                  >
                    {formatKm(t.distanceKm)}
                  </span>
                </div>
              )}
              {finishAvgPace && (
                <div className="atmo-kpi-cell">
                  <span className="cardio-live-label">ממוצע</span>
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-xl font-bold"
                    style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                  >
                    {finishAvgPace.value}
                  </span>
                </div>
              )}
            </div>
          </section>

          <CardioEntryForm
            activity={t.activity}
            showWhen={false}
            initial={{
              durationParts: secToDurationParts(t.movingSec),
              distanceKm: t.usesGps && t.distanceKm > 0 ? t.distanceKm : null,
              elevationGainM: t.elevationGainM > 0 ? t.elevationGainM : null,
            }}
            weightKg={weightKg}
            submitLabel="שמירה"
            saving={saving}
            saveError={saveError}
            onSubmit={save}
            secondary={{ label: 'חזרה לאימון', onClick: t.reopen }}
          />
          <button
            type="button"
            className={`cta-ghost focus-ring min-h-[48px] ${TACTILE_CLS}`}
            style={{ color: 'var(--color-error-fg)', marginBlockEnd: 24 }}
            onClick={() => setConfirmExit(true)}
          >
            מחיקת האימון
          </button>
        </div>
        <ConfirmDialog
          isOpen={confirmExit}
          variant="danger"
          title="למחוק את האימון?"
          description="מה שנמדד לא יישמר."
          confirmLabel="מחיקה"
          cancelLabel="ביטול"
          onConfirm={discardAndLeave}
          onCancel={() => setConfirmExit(false)}
        />
      </div>
    );
  }

  // ---- live screen ------------------------------------------------------------
  const avgPace = t.usesGps ? cardioPace(t.activity, t.distanceKm, t.movingSec) : null;
  const currentPace =
    config.paceStyle === 'per_km'
      ? formatPace(t.currentPaceSecPerKm)
      : t.currentPaceSecPerKm
        ? (paceByStyle(config.paceStyle, 1, t.currentPaceSecPerKm)?.value ?? null)
        : null;
  const paceLabel = config.paceStyle === 'speed' ? 'מהירות' : 'קצב';
  const paceUnit = avgPace?.unit ?? cardioPace(t.activity, 1, 300)?.unit ?? '';
  const gpsInfo = GPS_TEXT[t.gps];
  const background = hasBackgroundGps();
  const isActivePhase = t.phase === 'running' || t.phase === 'paused';
  const isActivelyRunning = t.phase === 'running' && !t.autoPaused;

  const phasePillText =
    t.phase === 'ready'
      ? 'מוכנים ליציאה'
      : t.autoPaused
        ? 'עצירה אוטומטית'
        : t.phase === 'paused'
          ? 'בהשהיה'
          : 'במדידה';

  return (
    <div className="cardio-live min-h-screen min-h-[100dvh]" dir="rtl" lang="he">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveStatusMsg}
      </div>

      <div className="cardio-live-top">
        <button
          type="button"
          className={`cardio-icon-btn focus-ring min-w-[48px] min-h-[48px] ${TACTILE_CLS}`}
          aria-label={locked ? 'המסך נעול — שחררו נעילה כדי לסגור' : 'סגירה'}
          disabled={locked}
          onClick={onClose}
          style={{
            width: 48,
            height: 48,
            borderColor: 'var(--color-border-strong)',
            opacity: locked ? 0.4 : 1,
          }}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <h1 className="cardio-live-title">{config.label}</h1>
        {locked && (
          <span
            className="cardio-status"
            style={{
              border: '1px solid var(--fs-edge)',
              background: 'var(--fs-surface)',
              color: 'var(--fs-ink)',
            }}
          >
            <Lock size={14} aria-hidden="true" />
            נעול
          </span>
        )}
        {t.usesGps && t.phase !== 'ready' && (
          <span
            className="cardio-status"
            data-tone={gpsInfo.tone}
            role="status"
            style={{ border: '1px solid var(--color-border)' }}
          >
            <MapPin size={14} aria-hidden="true" />
            {gpsInfo.text}
          </span>
        )}
      </div>

      <div className="cardio-live-body" style={{ maxWidth: 560 }}>
        {t.restored && t.phase !== 'ready' && (
          <p className="cardio-note" role="status">
            המשכנו מהנקודה שבה עצרתם.
          </p>
        )}

        <section
          data-atmo="cardio"
          aria-label="שעון ונתוני אימון חיים"
          className="atmo-hero-card flex flex-col items-center gap-3 text-center"
          style={{ padding: '20px 18px 18px' }}
        >
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span className="atmo-pill">
              <span
                aria-hidden="true"
                className={
                  isActivelyRunning
                    ? 'inline-block w-2 h-2 rounded-full animate-pulse motion-reduce:animate-none'
                    : 'inline-block w-2 h-2 rounded-full'
                }
                style={{
                  background: isActivelyRunning
                    ? 'var(--fs-accent)'
                    : t.phase === 'paused' || t.autoPaused
                      ? 'var(--fs-warn)'
                      : 'var(--fs-muted)',
                }}
              />
              {phasePillText}
            </span>
          </div>

          <div className="cardio-live-hero" style={{ padding: '8px 0 4px' }}>
            <span
              dir="ltr"
              className="cardio-live-hero-value kinetic-number tabular-nums"
              style={{ fontVariantNumeric: 'tabular-nums' }}
              aria-live="off"
            >
              {formatClock(t.movingSec)}
            </span>
            <span className="cardio-live-label">
              {t.autoPaused
                ? 'עצירה אוטומטית — ממשיכים כשתזוזו'
                : t.phase === 'paused'
                  ? 'השעון מושהה'
                  : 'זמן פעיל'}
            </span>
          </div>

          {(avgPace || t.elevationGainM > 0 || laps.length > 0) && (
            <div
              className="atmo-kpi-tray w-full"
              style={{
                gridTemplateColumns: `repeat(${
                  [avgPace, t.elevationGainM > 0, laps.length > 0].filter(Boolean).length
                }, minmax(0, 1fr))`,
              }}
            >
              {avgPace && (
                <div className="atmo-kpi-cell items-center text-center">
                  <span className="cardio-live-label">{paceLabel} ממוצע</span>
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-lg font-bold"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {avgPace.value}
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--fs-muted)' }}>
                    {avgPace.unit}
                  </span>
                </div>
              )}
              {t.elevationGainM > 0 && (
                <div className="atmo-kpi-cell items-center text-center">
                  <span className="cardio-live-label inline-flex items-center gap-1">
                    <Mountain size={12} aria-hidden="true" />
                    עלייה
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-lg font-bold"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {Math.round(t.elevationGainM)}
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--fs-muted)' }}>
                    מ׳
                  </span>
                </div>
              )}
              {laps.length > 0 && (
                <div className="atmo-kpi-cell items-center text-center">
                  <span className="cardio-live-label inline-flex items-center gap-1">
                    <Flag size={12} aria-hidden="true" />
                    הקפות
                  </span>
                  <span
                    dir="ltr"
                    className="kinetic-number tabular-nums text-lg font-bold"
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontVariantNumeric: 'tabular-nums',
                      color: 'var(--atmo-text)',
                    }}
                  >
                    {laps.length}
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--fs-muted)' }}>
                    אחרונה{' '}
                    <span className="kinetic-number tabular-nums" dir="ltr">
                      {formatClock(laps[laps.length - 1]?.lapSec ?? 0)}
                    </span>
                  </span>
                </div>
              )}
            </div>
          )}
        </section>

        {t.usesGps ? (
          <div className="cardio-live-stats" role="group" aria-label="מרחק וקצב נוכחי">
            <div className="cardio-live-stat" style={{ boxShadow: 'var(--shadow-card)' }}>
              <span className="cardio-live-label">מרחק</span>
              <span
                dir="ltr"
                className="cardio-live-stat-value kinetic-number tabular-nums"
                style={{ fontSize: 'clamp(34px, 9vw, 44px)', fontVariantNumeric: 'tabular-nums' }}
              >
                {formatKm(t.distanceKm)}
              </span>
              <span className="cardio-live-stat-unit">{UNIT_KM}</span>
            </div>
            <div className="cardio-live-stat" style={{ boxShadow: 'var(--shadow-card)' }}>
              <span className="cardio-live-label">{paceLabel} עכשיו</span>
              <span
                dir="ltr"
                className="cardio-live-stat-value kinetic-number tabular-nums"
                style={{ fontSize: 'clamp(34px, 9vw, 44px)', fontVariantNumeric: 'tabular-nums' }}
              >
                {currentPace ?? '—'}
              </span>
              <span className="cardio-live-stat-unit">{paceUnit}</span>
            </div>
          </div>
        ) : (
          <p className="cardio-note">
            {config.distanceMatters
              ? 'אפשר להזין את המרחק מהמכשיר בסיום.'
              : 'בסיום תוכלו להוסיף דופק וקלוריות מהשעון.'}
          </p>
        )}

        {t.usesGps && !background && (
          <p className="cardio-note">
            בדפדפן המדידה נעצרת כשהמסך כבוי, ולכן המסך נשאר דלוק. באפליקציה לאנדרואיד המדידה ממשיכה
            גם עם מסך כבוי.
          </p>
        )}

        {(t.gps === 'denied' || t.gps === 'unavailable') && (
          <p
            className="cardio-note"
            role="alert"
            style={{
              border: '1px solid color-mix(in srgb, var(--fs-warn) 45%, var(--color-border))',
              background: 'color-mix(in srgb, var(--fs-warn) 12%, var(--fs-surface))',
            }}
          >
            {t.gps === 'denied'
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
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {lap.index}
                      </span>
                    </span>
                    <span className="inline-flex items-center gap-3">
                      {lap.distanceKm !== null && lap.distanceKm > 0 && (
                        <span className="text-xs" style={{ color: 'var(--fs-muted)' }}>
                          <span
                            dir="ltr"
                            className="kinetic-number tabular-nums"
                            style={{ fontVariantNumeric: 'tabular-nums' }}
                          >
                            {formatKm(lap.distanceKm)}
                          </span>{' '}
                          {UNIT_KM}
                        </span>
                      )}
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums font-bold"
                        style={{ fontVariantNumeric: 'tabular-nums', color: 'var(--fs-ink)' }}
                      >
                        {formatClock(lap.lapSec)}
                      </span>
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {t.splits.length > 0 && (
          <section aria-label="קילומטרים" className="space-y-2">
            <h2 className="cardio-live-label m-0">קילומטרים</h2>
            <ul className="cardio-splits">
              {[...t.splits]
                .reverse()
                .slice(0, 5)
                .map((s) => (
                  <li key={s.index}>
                    <span className="font-semibold">
                      ק״מ{' '}
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {s.index}
                      </span>
                    </span>
                    <span>
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums font-bold"
                        style={{ fontVariantNumeric: 'tabular-nums' }}
                      >
                        {formatPace(s.seconds / s.distanceKm)}
                      </span>{' '}
                      <span style={{ color: 'var(--fs-muted)' }}>דק׳/ק״מ</span>
                    </span>
                  </li>
                ))}
            </ul>
          </section>
        )}

        {t.usesGps && t.phase !== 'running' && !locked && (
          <div
            className="cardio-toggles rounded-[var(--radius-xl)] px-4 py-2"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
            }}
          >
            <div className="cardio-toggle-row">
              <span>עצירה אוטומטית כשעומדים</span>
              <SettingsToggle
                checked={t.autoPause}
                onChange={() => t.setAutoPause(!t.autoPause)}
                label="עצירה אוטומטית כשעומדים"
              />
            </div>
            <div className="cardio-toggle-row">
              <span>עדכון קולי בכל קילומטר</span>
              <SettingsToggle
                checked={voice}
                onChange={toggleVoice}
                label="עדכון קולי בכל קילומטר"
              />
            </div>
          </div>
        )}
      </div>

      <div
        className="cardio-live-controls flex-col items-center gap-3"
        role="region"
        aria-label="בקרות אימון"
      >
        {isActivePhase && locked ? (
          <div className="flex flex-col items-center gap-2 w-full max-w-[340px]">
            <span
              className="text-xs font-semibold"
              style={{ color: 'var(--fs-muted)', fontFamily: 'var(--font-body)' }}
            >
              המסך נעול למניעת לחיצות מקריות
            </span>
            <button
              type="button"
              className={`focus-ring w-full min-h-[56px] px-6 rounded-full inline-flex items-center justify-center gap-2.5 text-base font-bold cursor-pointer ${TACTILE_CLS}`}
              aria-label="שחרור נעילת המסך"
              onClick={toggleLock}
              style={{
                background: 'var(--atmo-cta-bg)',
                color: 'var(--atmo-cta-text)',
                border: '2px solid var(--fs-edge)',
                boxShadow: 'var(--atmo-cta-shadow)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <Unlock size={20} aria-hidden="true" />
              שחרור נעילה
            </button>
          </div>
        ) : (
          <>
            {isActivePhase && (
              <div className="flex items-center justify-center gap-3 flex-wrap">
                {t.phase === 'running' && (
                  <button
                    type="button"
                    className={`focus-ring min-h-[48px] min-w-[116px] px-5 rounded-full inline-flex items-center justify-center gap-2 text-sm font-bold cursor-pointer whitespace-nowrap ${TACTILE_CLS}`}
                    aria-label="סימון הקפה"
                    onClick={handleLap}
                    style={{
                      background: 'var(--fs-surface)',
                      color: 'var(--fs-ink)',
                      border: '1.5px solid var(--fs-edge)',
                      boxShadow: 'var(--shadow-card)',
                      fontFamily: 'var(--font-body)',
                    }}
                  >
                    <Flag size={16} aria-hidden="true" />
                    <span>הקפה</span>
                    {laps.length > 0 && (
                      <span
                        dir="ltr"
                        className="kinetic-number tabular-nums text-xs px-1.5 py-0.5 rounded-full"
                        style={{
                          background: 'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))',
                          color: 'var(--fs-accent-text)',
                          lineHeight: 1,
                        }}
                      >
                        {laps.length}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className={`focus-ring min-h-[48px] min-w-[116px] px-5 rounded-full inline-flex items-center justify-center gap-2 text-sm font-bold cursor-pointer whitespace-nowrap ${TACTILE_CLS}`}
                  aria-label="נעילת מסך"
                  aria-pressed={locked}
                  onClick={toggleLock}
                  style={{
                    background: 'var(--fs-surface)',
                    color: 'var(--fs-ink)',
                    border: '1.5px solid var(--fs-edge)',
                    boxShadow: 'var(--shadow-card)',
                    fontFamily: 'var(--font-body)',
                  }}
                >
                  <Lock size={16} aria-hidden="true" />
                  נעילת מסך
                </button>
              </div>
            )}

            <div className="flex items-center justify-center gap-5">
              {t.phase === 'ready' && (
                <button
                  type="button"
                  className={`cardio-round-btn focus-ring min-w-[88px] min-h-[88px] ${TACTILE_CLS}`}
                  data-kind="go"
                  disabled={starting}
                  aria-busy={starting || undefined}
                  onClick={start}
                  style={{
                    boxShadow: 'var(--shadow-glow-accent)',
                  }}
                >
                  <Play size={28} aria-hidden="true" />
                  התחלה
                </button>
              )}
              {t.phase === 'running' && (
                <button
                  type="button"
                  className={`cardio-round-btn focus-ring min-w-[88px] min-h-[88px] ${TACTILE_CLS}`}
                  data-kind="pause"
                  onClick={t.pause}
                  style={{
                    borderColor: 'var(--fs-edge)',
                    borderWidth: 2,
                  }}
                >
                  <Pause size={28} aria-hidden="true" />
                  השהיה
                </button>
              )}
              {t.phase === 'paused' && (
                <button
                  type="button"
                  className={`cardio-round-btn focus-ring min-w-[88px] min-h-[88px] ${TACTILE_CLS}`}
                  data-kind="go"
                  onClick={t.resume}
                  style={{
                    boxShadow: 'var(--shadow-glow-accent)',
                  }}
                >
                  <Play size={28} aria-hidden="true" />
                  המשך
                </button>
              )}
              {isActivePhase && (
                <button
                  type="button"
                  className={`cardio-round-btn focus-ring min-w-[88px] min-h-[88px] ${TACTILE_CLS}`}
                  data-kind="stop"
                  onClick={handleFinish}
                  style={{
                    background: 'var(--color-error)',
                    color: 'var(--color-ink-on-error)',
                    border: '2px solid transparent',
                  }}
                >
                  <Square size={24} aria-hidden="true" />
                  סיום
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmExit}
        variant="danger"
        title="לעצור ולמחוק את האימון?"
        description="כדי לשמור, לחצו על ״סיום״. מחיקה תמחק את מה שנמדד עד עכשיו."
        confirmLabel="מחיקה"
        cancelLabel="חזרה לאימון"
        onConfirm={discardAndLeave}
        onCancel={() => setConfirmExit(false)}
      />
    </div>
  );
}
