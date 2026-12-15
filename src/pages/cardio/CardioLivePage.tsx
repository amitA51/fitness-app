// ============================================================================
// CardioLivePage (/cardio/live?activity=run) — track an effort as it happens.
// ============================================================================
// Clock for every activity; GPS distance, live pace, km splits and a spoken
// update each kilometre for the outdoor ones. Finishing opens the same form as
// manual logging, pre-filled with what was measured, so the user can correct a
// treadmill distance or add heart rate before saving.

import { Lock, MapPin, X } from 'lucide-react';
import { useCallback, useReducer } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useData } from '../../contexts/DataContext';
import { useBackHandler } from '../../platform/useDismissible';
import { requestReminderPermission } from '../../services/localRemindersSync';
import { readLastActivity, rememberLastActivity } from '../../services/running/cardioPrefs';
import { saveWorkoutSession } from '../../services/sessionDb';
import type { CardioActivity, CardioSplit } from '../../types';
import { cardioActivityConfig, isCardioActivity } from '../../utils/cardio/activities';
import { cardioPace, formatPace, paceByStyle } from '../../utils/cardio/format';
import { buildCardioSession } from '../../utils/cardio/session';
import { logger } from '../../utils/logger';
import type { CardioFormValues } from './components/CardioEntryForm';
import { LiveControlsBar } from './live/LiveControlsBar';
import { LiveFinishView } from './live/LiveFinishView';
import { LiveMetricsPanel } from './live/LiveMetricsPanel';
import { simplifyRoute } from './live/geo';
import { hasBackgroundGps } from './live/geoSource';
import { announce, splitAnnouncement, useScreenAwake, writeVoicePref } from './live/liveFeedback';
import { GPS_TEXT, createInitialLiveUiState, liveUiReducer } from './live/liveSessionState';
import { useLiveTracker } from './live/useLiveTracker';
import { useBodyWeightKg } from './useBodyWeightKg';
import './cardio.css';

export default function CardioLivePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { refreshData } = useData();
  const weightKg = useBodyWeightKg();
  const fromQuery = params.get('activity');
  const requested: CardioActivity = isCardioActivity(fromQuery) ? fromQuery : readLastActivity();

  const [ui, dispatch] = useReducer(liveUiReducer, undefined, createInitialLiveUiState);

  const onSplit = useCallback(
    (split: CardioSplit) => {
      if (ui.voice) announce(splitAnnouncement(split));
    },
    [ui.voice]
  );
  const t = useLiveTracker(requested, onSplit);
  const config = cardioActivityConfig(t.activity);

  useScreenAwake(t.phase === 'running');

  // Android 13+: request notification permission when tapping Start on an outdoor activity.
  const start = async () => {
    if (ui.starting) return;
    dispatch({ type: 'SET_STARTING', value: true });
    try {
      if (t.usesGps && hasBackgroundGps()) {
        await requestReminderPermission().catch(() => undefined);
      }
      t.start();
    } finally {
      dispatch({ type: 'SET_STARTING', value: false });
    }
  };

  const leave = useCallback(() => navigate('/cardio', { replace: true }), [navigate]);

  const onClose = () => {
    if (ui.locked) return;
    if (t.phase === 'ready') leave();
    else dispatch({ type: 'SET_CONFIRM_EXIT', value: true });
  };

  const discardAndLeave = () => {
    t.discard();
    dispatch({ type: 'RESET_SESSION_UI' });
    leave();
  };

  const handleLap = () => {
    if (ui.locked || t.phase !== 'running') return;
    dispatch({
      type: 'RECORD_LAP',
      movingSec: t.movingSec,
      distanceKm: t.distanceKm,
      usesGps: t.usesGps,
    });
  };

  const toggleLock = () => dispatch({ type: 'TOGGLE_LOCK' });

  const handleFinish = () => {
    dispatch({ type: 'UNLOCK' });
    t.finish();
  };

  const backAction =
    t.phase === 'ready' ? leave : t.phase === 'finished' && !ui.saving ? t.reopen : undefined;
  useBackHandler(backAction);

  const toggleVoice = () => {
    const next = !ui.voice;
    writeVoicePref(next);
    dispatch({ type: 'TOGGLE_VOICE', next });
  };

  const save = async (values: CardioFormValues) => {
    dispatch({ type: 'SAVE_START' });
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
      dispatch({ type: 'RESET_SESSION_UI' });
      rememberLastActivity(t.activity);
      await refreshData().catch((err: unknown) =>
        logger.workout.warn('cardio live: refresh after save failed (saved anyway)', err)
      );
      navigate(`/detail/${session.id}`, { replace: true, state: { justSaved: true } });
    } catch (err: unknown) {
      logger.workout.error('cardio live: save failed', err);
      dispatch({ type: 'SAVE_ERROR', message: 'השמירה נכשלה. האימון לא נמחק, נסו שוב.' });
    }
  };

  if (t.phase === 'finished') {
    return (
      <LiveFinishView
        activity={t.activity}
        activityLabel={config.label}
        usesGps={t.usesGps}
        movingSec={t.movingSec}
        distanceKm={t.distanceKm}
        elevationGainM={t.elevationGainM}
        lapsCount={ui.laps.length}
        weightKg={weightKg}
        saving={ui.saving}
        saveError={ui.saveError}
        confirmExit={ui.confirmExit}
        onSave={save}
        onReopen={t.reopen}
        onRequestDelete={() => dispatch({ type: 'SET_CONFIRM_EXIT', value: true })}
        onCancelDelete={() => dispatch({ type: 'SET_CONFIRM_EXIT', value: false })}
        onConfirmDelete={discardAndLeave}
      />
    );
  }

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

  return (
    <div className="cardio-live min-h-screen min-h-[100dvh]" dir="rtl" lang="he">
      <output className="sr-only" aria-live="polite" aria-atomic="true">
        {ui.liveStatusMsg}
      </output>

      <div className="cardio-live-top">
        <button
          type="button"
          className="cardio-icon-btn cardio-live-close-btn focus-ring"
          aria-label={ui.locked ? 'המסך נעול, שחררו נעילה כדי לסגור' : 'סגירה'}
          disabled={ui.locked}
          onClick={onClose}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <h1 className="cardio-live-title">{config.label}</h1>
        {ui.locked && (
          <span className="cardio-status cardio-status--locked">
            <Lock size={14} aria-hidden="true" />
            נעול
          </span>
        )}
        {t.usesGps && t.phase !== 'ready' && (
          <output className="cardio-status cardio-status--bordered" data-tone={gpsInfo.tone}>
            <MapPin size={14} aria-hidden="true" />
            {gpsInfo.text}
          </output>
        )}
      </div>

      <LiveMetricsPanel
        config={config}
        phase={t.phase}
        gps={t.gps}
        usesGps={t.usesGps}
        autoPause={t.autoPause}
        autoPaused={t.autoPaused}
        restored={t.restored}
        backgroundGps={hasBackgroundGps()}
        locked={ui.locked}
        voice={ui.voice}
        movingSec={t.movingSec}
        distanceKm={t.distanceKm}
        elevationGainM={t.elevationGainM}
        avgPace={avgPace}
        currentPace={currentPace}
        paceLabel={paceLabel}
        paceUnit={paceUnit}
        laps={ui.laps}
        splits={t.splits}
        onToggleAutoPause={() => t.setAutoPause(!t.autoPause)}
        onToggleVoice={toggleVoice}
      />

      <LiveControlsBar
        phase={t.phase}
        locked={ui.locked}
        starting={ui.starting}
        lapsCount={ui.laps.length}
        onStart={start}
        onPause={t.pause}
        onResume={t.resume}
        onFinish={handleFinish}
        onLap={handleLap}
        onToggleLock={toggleLock}
      />

      <ConfirmDialog
        isOpen={ui.confirmExit}
        variant="danger"
        title="לעצור ולמחוק את האימון?"
        description="כדי לשמור, לחצו על ״סיום״. מחיקה תמחק את מה שנמדד עד עכשיו."
        confirmLabel="מחיקה"
        cancelLabel="חזרה לאימון"
        onConfirm={discardAndLeave}
        onCancel={() => dispatch({ type: 'SET_CONFIRM_EXIT', value: false })}
      />
    </div>
  );
}
