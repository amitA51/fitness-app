// VideoAnalysisPanel — pick a clip of one set from the gallery; the same rules
// as the live camera walk it frame by frame on the device.
import { Bot, Film, ListChecks, RotateCcw, Square } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeSetFormScore } from '../../services/formCheck/formScore';
import { faultsOf, saveFormCheck } from '../../services/formCheck/history';
import { KIND_SETUP } from '../../services/formCheck/moves';
import { readFormCheckPrefs } from '../../services/formCheck/prefs';
import {
  computeVelocityFatigue,
  formCheckReport,
  resultLine,
} from '../../services/formCheck/report';
import type { MoveKind } from '../../services/formCheck/rules';
import {
  FormCheckError,
  type RecordedRep,
  VIDEO_MAX_S,
  type VideoResult,
  type VideoRun,
  analyseVideo,
} from '../../services/formCheck/session';
import { BarPathPlot } from './BarPathPlot';
import { RepTimeline } from './RepTimeline';
import { INK, accentColor } from './formCheckHelpers';
import { BigCount, PillButton, Stage } from './formCheckUi';
import './formCheck.css';

const VideoDebriefMetrics = memo<{ reps: readonly RecordedRep[] }>(({ reps }) => {
  const scoreData = useMemo(() => computeSetFormScore(reps), [reps]);
  const fatigue = useMemo(() => (reps.length >= 4 ? computeVelocityFatigue(reps) : null), [reps]);
  const { judgedCount, cleanCount } = useMemo(() => {
    let judged = 0;
    let clean = 0;
    for (const r of reps) {
      if (r.judged !== false && !r.unclear) {
        judged += 1;
        if (r.faults.length === 0) clean += 1;
      }
    }
    return { judgedCount: judged, cleanCount: clean };
  }, [reps]);

  const tempoValue =
    scoreData.avgEccentricS !== null && scoreData.avgConcentricS !== null
      ? `${scoreData.avgEccentricS.toFixed(1)}↓ · ${scoreData.avgConcentricS.toFixed(1)}↑`
      : scoreData.tempoAvgS !== null
        ? `${scoreData.tempoAvgS.toFixed(1)}″`
        : null;

  const scoreToneCls =
    scoreData.grade === 'work'
      ? 'fc-debrief-chip--warn'
      : scoreData.score !== null
        ? 'fc-debrief-chip--accent'
        : '';

  const fatigueToneCls =
    fatigue?.zone === 'near-failure'
      ? 'fc-debrief-chip--amber'
      : fatigue?.zone === 'reserve'
        ? 'fc-debrief-chip--accent'
        : '';

  const fatigueShortValue = fatigue
    ? fatigue.zone === 'near-failure'
      ? `−${fatigue.velocityLossPct}% · 0–1 RIR`
      : fatigue.zone === 'moderate'
        ? `−${fatigue.velocityLossPct}% · 1–2 RIR`
        : fatigue.velocityLossPct > 0
          ? `−${fatigue.velocityLossPct}% · 3+ RIR`
          : 'קצב יציב'
    : null;

  return (
    <div dir="rtl" aria-label="מדדי ניתוח הסט" className="fc-debrief-strip">
      <div className={`fc-debrief-chip ${scoreToneCls}`.trim()}>
        <span className="fc-debrief-chip-label">ציון טכניקה</span>
        <span dir="ltr" className="kinetic-number fc-debrief-chip-value">
          {scoreData.score !== null ? `${scoreData.score}%` : '—'}
        </span>
      </div>

      {judgedCount > 0 && (
        <div className="fc-debrief-chip">
          <span className="fc-debrief-chip-label">חזרות נקיות</span>
          <span dir="ltr" className="kinetic-number fc-debrief-chip-value">
            {`${cleanCount}/${judgedCount}`}
          </span>
        </div>
      )}

      {tempoValue && (
        <div className="fc-debrief-chip">
          <span className="fc-debrief-chip-label">קצב ממוצע</span>
          <span dir="ltr" className="kinetic-number fc-debrief-chip-value">
            {tempoValue}
          </span>
        </div>
      )}

      {fatigue && fatigueShortValue && (
        <div className={`fc-debrief-chip ${fatigueToneCls}`.trim()}>
          <span className="fc-debrief-chip-label">אובדן מהירות / RIR</span>
          {fatigueShortValue === 'קצב יציב' ? (
            <span className="fc-debrief-chip-value">{fatigueShortValue}</span>
          ) : (
            <span dir="ltr" className="kinetic-number fc-debrief-chip-value">
              {fatigueShortValue}
            </span>
          )}
        </div>
      )}
    </div>
  );
});

VideoDebriefMetrics.displayName = 'VideoDebriefMetrics';

interface VideoAnalysisPanelProps {
  exerciseName: string;
  kind: MoveKind;
  /** False once every set of the exercise is done: no "write into the set". */
  canLog: boolean;
  onCount: (value: number) => void;
  onAskCoach?: (report: string) => void;
}

type Phase = 'pick' | 'running' | 'done' | 'error';

export const VideoAnalysisPanel = memo<VideoAnalysisPanelProps>(
  ({ exerciseName, kind, canLog, onCount, onAskCoach }) => {
    const hold = KIND_SETUP[kind].hold;
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);
    const runRef = useRef<VideoRun | null>(null);
    // Bumped on unmount / a new clip, so a run that finishes loading late is dropped.
    const generation = useRef(0);
    const [phase, setPhase] = useState<Phase>('pick');
    const [status, setStatus] = useState('');
    const [progress, setProgress] = useState(0);
    const [count, setCount] = useState(0);
    const [result, setResult] = useState<VideoResult | null>(null);
    const [selected, setSelected] = useState<number | null>(null);
    const [filled, setFilled] = useState(false);

    const release = useCallback(() => {
      generation.current += 1;
      runRef.current?.release();
      runRef.current = null;
    }, []);
    useEffect(() => release, [release]);

    const analyse = useCallback(
      async (file: File) => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas) return;
        release();
        const gen = generation.current;
        setPhase('running');
        setResult(null);
        setSelected(null);
        setFilled(false);
        setCount(0);
        setProgress(0);
        try {
          const run = await analyseVideo({
            file,
            kind,
            video,
            canvas,
            color: accentColor(),
            poseQuality: readFormCheckPrefs().poseQuality,
            onStatus: setStatus,
            onProgress: setProgress,
            onEvent: (e) => {
              if (e.type === 'rep') setCount(e.n);
              else if (e.type === 'tick') setCount(e.seconds);
            },
            isCancelled: () => generation.current !== gen,
          });
          if (generation.current !== gen) {
            run.release();
            return;
          }
          runRef.current = run;
          const r = await run.done;
          if (!r || runRef.current !== run || generation.current !== gen) return;
          setResult(r);
          if (!r.started) {
            setStatus(
              `לא הצלחנו לנתח: ${r.lastStatus || 'לא זוהה אדם בסרטון'}. כדאי לצלם שוב מזווית אחרת.`
            );
            setPhase('error');
            return;
          }
          const total = hold
            ? r.sets.reduce((n, s) => n + (s.mode === 'hold' ? s.seconds : 0), 0)
            : r.reps.length;
          if (total > 0) {
            saveFormCheck({
              at: new Date().toISOString(),
              exercise: exerciseName,
              source: 'video',
              reps: hold ? 0 : r.reps.length,
              seconds: hold ? total : undefined,
              result: resultLine(r),
              faults: faultsOf(hold ? [r.cues.map((c) => c.id)] : r.reps.map((x) => x.faults)),
              ...(!hold && r.barPath ? { barPath: r.barPath } : {}),
            });
          }
          if (!hold && r.reps.length > 0) {
            const firstAttention = r.reps.find((rep) => rep.faults.length > 0) ?? r.reps[0];
            if (firstAttention) setSelected(firstAttention.n);
          }
          setPhase('done');
        } catch (err) {
          if (generation.current !== gen) return;
          setStatus(
            err instanceof FormCheckError ? err.message : 'הניתוח נעצר. אפשר לנסות סרטון אחר.'
          );
          setPhase('error');
        }
      },
      [exerciseName, hold, kind, release]
    );

    const jumpTo = (rep: RecordedRep) => {
      const video = videoRef.current;
      setSelected(rep.n);
      if (!video) return;
      video.currentTime = Math.max(0, rep.startAt - 0.3);
      const playRes = video.play?.();
      if (playRes && typeof playRes.catch === 'function') {
        void playRes.catch(() => undefined);
      }
    };

    const total = result
      ? hold
        ? result.sets.reduce((n, s) => n + (s.mode === 'hold' ? s.seconds : 0), 0)
        : result.reps.length
      : 0;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, flex: 1, minHeight: 0 }}>
        <input
          ref={fileRef}
          type="file"
          accept="video/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(ev) => {
            const f = ev.target.files?.[0];
            ev.target.value = '';
            if (f) void analyse(f);
          }}
        />
        <Stage videoRef={videoRef} canvasRef={canvasRef} mirror={false} controls={phase === 'done'}>
          {phase === 'running' && <BigCount value={count} unit={hold ? 'שניות' : 'חזרות'} />}
          {phase === 'pick' && (
            <div className="fc-video-pick">
              <Film
                size={40}
                strokeWidth={1.6}
                aria-hidden
                style={{ alignSelf: 'center', opacity: 0.9 }}
              />
              <p
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  fontSize: 18,
                }}
              >
                סרטון של סט אחד
              </p>
              <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, opacity: 0.9 }}>
                {KIND_SETUP[kind].tip} עד <span dir="ltr">{VIDEO_MAX_S / 60}</span> דקות.
              </p>
              <p style={{ margin: 0, fontSize: 13, opacity: 0.74 }}>
                הסרטון נבדק בטלפון ולא עולה לשום מקום.
              </p>
            </div>
          )}
        </Stage>

        {phase === 'running' && (
          <>
            <progress
              className="sr-only"
              aria-label="התקדמות הניתוח"
              max={100}
              value={Math.round(progress * 100)}
            />
            <div aria-hidden className="fc-rest-bar-track">
              <div
                className="fc-rest-bar-fill"
                style={{ transform: `scaleX(${Math.min(1, Math.max(0, progress))})` }}
              />
            </div>
            <p
              role="status"
              aria-live="polite"
              style={{ margin: 0, fontSize: 15, color: INK, textAlign: 'center' }}
            >
              {status}
            </p>
          </>
        )}

        {phase === 'error' && (
          <p
            role="alert"
            style={{
              margin: 0,
              fontSize: 15,
              fontWeight: 700,
              color: 'var(--fs-warn)',
              textAlign: 'center',
            }}
          >
            {status}
          </p>
        )}

        {phase === 'done' && result && (
          <div className="fc-video-debrief">
            <p
              role="status"
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 17,
                color: INK,
              }}
            >
              {resultLine(result)}
            </p>
            {!hold && result.reps.length > 0 && <VideoDebriefMetrics reps={result.reps} />}
            {!hold && (
              <RepTimeline
                reps={result.reps}
                selected={selected}
                onSelect={jumpTo}
                trace={result.trace}
                duration={result.seconds}
                showSelectedDetail
              />
            )}
            {!hold && result.barPath && <BarPathPlot summary={result.barPath} variant="stage" />}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {phase === 'running' && (
            <PillButton onClick={() => runRef.current?.stop()}>
              <Square size={16} aria-hidden />
              לעצור ולראות תוצאה
            </PillButton>
          )}
          {phase === 'done' && total > 0 && canLog && (
            <PillButton
              primary={!filled}
              disabled={filled}
              onClick={() => {
                onCount(total);
                setFilled(true);
              }}
            >
              <ListChecks size={18} aria-hidden />
              {filled ? 'נרשם בסט' : `לרשום ${total} ${hold ? 'שניות' : 'חזרות'} בסט`}
            </PillButton>
          )}
          {phase === 'done' && result && onAskCoach && (
            <PillButton onClick={() => onAskCoach(formCheckReport(result, exerciseName))}>
              <Bot size={18} aria-hidden />
              לשאול את המאמן
            </PillButton>
          )}
          {phase !== 'running' && (
            <PillButton primary={phase === 'pick'} onClick={() => fileRef.current?.click()}>
              {phase === 'pick' ? (
                <Film size={18} aria-hidden />
              ) : (
                <RotateCcw size={18} aria-hidden />
              )}
              {phase === 'pick' ? 'בחירת סרטון' : 'סרטון אחר'}
            </PillButton>
          )}
        </div>
      </div>
    );
  }
);

VideoAnalysisPanel.displayName = 'VideoAnalysisPanel';
