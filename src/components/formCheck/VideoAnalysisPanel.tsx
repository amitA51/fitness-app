// VideoAnalysisPanel — pick a clip of one set from the gallery; the same rules
// as the live camera walk it frame by frame on the device. The result: a rep
// timeline you can tap to jump to each rep, a movement trace, the tempo
// read-out, and a report you can hand to the AI coach. IronM's video check
// (Apache-2.0) for the flow; KineticAI's per-rep replay for the timeline idea.
import { Bot, Film, ListChecks, RotateCcw, Square } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { faultsOf, saveFormCheck } from '../../services/formCheck/history';
import { KIND_SETUP } from '../../services/formCheck/moves';
import { formCheckReport, resultLine } from '../../services/formCheck/report';
import type { MoveKind } from '../../services/formCheck/rules';
import {
  FormCheckError,
  type RecordedRep,
  VIDEO_MAX_S,
  type VideoResult,
  type VideoRun,
  analyseVideo,
} from '../../services/formCheck/session';
import { RepTimeline } from './RepTimeline';
import { BigCount, INK, PillButton, Stage, accentColor } from './formCheckUi';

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
            onStatus: setStatus,
            onProgress: setProgress,
            onEvent: (e) => {
              if (e.type === 'rep') setCount(e.n);
              else if (e.type === 'tick') setCount(e.seconds);
            },
            isCancelled: () => generation.current !== gen,
          });
          if (generation.current !== gen) {
            run.release(); // the screen was closed while the model loaded
            return;
          }
          runRef.current = run;
          const r = await run.done;
          if (runRef.current !== run || generation.current !== gen) return;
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
            });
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
      void video.play().catch(() => undefined);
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
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                gap: 10,
                padding: 20,
                color: INK,
                textAlign: 'center',
              }}
            >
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
              <p style={{ margin: 0, fontSize: 13, opacity: 0.7 }}>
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
            <div
              aria-hidden
              style={{
                height: 6,
                borderRadius: 3,
                background: 'rgba(255,255,255,0.12)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${progress * 100}%`,
                  height: '100%',
                  background: 'var(--fs-accent)',
                }}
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
          <>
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
            {!hold && (
              <RepTimeline
                reps={result.reps}
                selected={selected}
                onSelect={jumpTo}
                trace={result.trace}
                duration={result.seconds}
              />
            )}
          </>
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
