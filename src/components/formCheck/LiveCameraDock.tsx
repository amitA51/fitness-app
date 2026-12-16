// LiveCameraDock — studio-grade bottom control dock:
// Setup state: single-row quick toolbar (camera flip, 1-tap voice cycle, settings drawer)
// directly above the primary CTA. Live state: status/auto-save/rep timeline + crisp action bar
// with a compact 1-tap voice cycle icon-pill so the live video gets maximum vertical room.
import {
  ArrowLeft,
  Camera,
  Check,
  Crosshair,
  Play,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  SwitchCamera,
  Timer,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { memo, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { POSE_DOWNLOAD_MB_BY_QUALITY } from '../../services/formCheck/poseModel';
import type { FormCheckPrefs } from '../../services/formCheck/prefs';
import type { RecordedClip } from '../../services/formCheck/recorder';
import type { RecordedRep } from '../../services/formCheck/session';
import type { VoiceMode } from '../../services/formCheck/voice';
import { RepTimeline } from './RepTimeline';
import { PillButton, Segmented } from './formCheckUi';
import { AUTO_SAVE_MS, type LivePhase, VOICE_OPTIONS } from './liveCameraUtils';
import './formCheck.css';

const VOICE_CYCLE_ORDER: readonly VoiceMode[] = ['cue', 'count', 'mute'];

const VOICE_LABEL_BY_MODE: Readonly<Record<VoiceMode, string>> = {
  cue: 'ספירה והערות',
  count: 'רק ספירה',
  mute: 'בלי קול',
};

const STUDIO_CAMERA_OPTIONS: readonly { id: 'front' | 'rear'; label: string }[] = [
  { id: 'front', label: 'קדמית' },
  { id: 'rear', label: 'אחורית' },
];

const STUDIO_FINISH_OPTIONS: readonly { id: 'auto' | 'tap'; label: string }[] = [
  { id: 'auto', label: 'אוטומטי' },
  { id: 'tap', label: 'בלחיצה' },
];

function nextVoiceMode(current: VoiceMode): VoiceMode {
  const idx = VOICE_CYCLE_ORDER.indexOf(current);
  return VOICE_CYCLE_ORDER[(idx + 1) % VOICE_CYCLE_ORDER.length] ?? 'cue';
}

function VoiceGlyph({ mode, size = 16 }: { mode: VoiceMode; size?: number }) {
  if (mode === 'mute') return <VolumeX size={size} strokeWidth={2.1} aria-hidden />;
  if (mode === 'count') return <Volume1 size={size} strokeWidth={2.1} aria-hidden />;
  return <Volume2 size={size} strokeWidth={2.1} aria-hidden />;
}

/** "8 חזרות — שומר את הסט" with a draining bar and a way to say "not yet". */
function AutoSaveStrip({ text, onKeepGoing }: { text: string; onKeepGoing: () => void }) {
  const bar = useRef<HTMLDivElement | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced || !bar.current?.animate) return;
    const anim = bar.current.animate([{ transform: 'scaleX(1)' }, { transform: 'scaleX(0)' }], {
      duration: AUTO_SAVE_MS,
      easing: 'linear',
      fill: 'forwards',
    });
    return () => anim.cancel();
  }, [reduced]);

  return (
    <div className="fc-autosave-strip">
      <div className="fc-autosave-row">
        <p className="fc-autosave-text">{text}. שומר ומתחיל מנוחה…</p>
        <button type="button" onClick={onKeepGoing} className="fc-btn-press fc-autosave-btn">
          עוד לא סיימתי
        </button>
      </div>
      <div aria-hidden className="fc-autosave-track">
        <div ref={bar} className="fc-autosave-fill" />
      </div>
    </div>
  );
}

interface StudioSettingsDrawerProps {
  sheetId: string;
  prefs: FormCheckPrefs;
  handsFree: boolean;
  onUpdatePrefs: (next: FormCheckPrefs) => void;
  onToggleHandsFree: () => void;
  onTogglePoseQuality: () => void;
  onClose: () => void;
}

const StudioSettingsDrawer = memo<StudioSettingsDrawerProps>(
  ({
    sheetId,
    prefs,
    handsFree,
    onUpdatePrefs,
    onToggleHandsFree,
    onTogglePoseQuality,
    onClose,
  }) => {
    const isAccurate = prefs.poseQuality === 'accurate';
    const downloadMb = POSE_DOWNLOAD_MB_BY_QUALITY[prefs.poseQuality];

    useEffect(() => {
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopImmediatePropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [onClose]);

    return (
      <section id={sheetId} aria-label="הגדרות מצלמה" className="fc-studio-settings-sheet">
        <div className="fc-studio-sheet-header">
          <span className="fc-studio-sheet-title">הגדרות מצלמה</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="סגירת הגדרות מצלמה"
            className="fc-btn-press fc-studio-sheet-close"
          >
            <X size={17} strokeWidth={2.2} aria-hidden />
          </button>
        </div>

        <div className="fc-studio-sheet-body">
          <div className="fc-studio-setting-group">
            <span className="fc-studio-setting-label">משוב קולי</span>
            <Segmented
              label="משוב קולי"
              value={prefs.voice}
              options={VOICE_OPTIONS}
              onChange={(voice) => onUpdatePrefs({ ...prefs, voice })}
            />
          </div>

          <div className="fc-studio-setting-pair">
            <div className="fc-studio-setting-group">
              <span className="fc-studio-setting-label">מצלמה</span>
              <Segmented
                label="מצלמה"
                value={prefs.rear ? 'rear' : 'front'}
                options={STUDIO_CAMERA_OPTIONS}
                onChange={(id) => onUpdatePrefs({ ...prefs, rear: id === 'rear' })}
              />
            </div>

            <div className="fc-studio-setting-group">
              <span className="fc-studio-setting-label">סיום סט</span>
              <Segmented
                label="סיום סט"
                value={prefs.autoFinish ? 'auto' : 'tap'}
                options={STUDIO_FINISH_OPTIONS}
                onChange={(id) => onUpdatePrefs({ ...prefs, autoFinish: id === 'auto' })}
              />
            </div>
          </div>

          <div className="fc-studio-toggles">
            <button
              type="button"
              aria-pressed={handsFree}
              onClick={onToggleHandsFree}
              className={`fc-btn-press fc-studio-toggle-row ${handsFree ? 'fc-studio-toggle-row--on' : ''}`.trim()}
            >
              <Timer
                size={16}
                strokeWidth={2.1}
                aria-hidden
                className={handsFree ? 'fc-studio-accent-icon' : 'fc-studio-muted-icon'}
              />
              <span className="fc-studio-toggle-label">
                התחלה אוטומטית (ספירה לאחור{' '}
                <span dir="ltr" className="kinetic-number">
                  3–2–1
                </span>
                )
              </span>
              <span
                aria-hidden
                className={`fc-studio-toggle-badge ${handsFree ? 'fc-studio-toggle-badge--on' : ''}`.trim()}
              >
                {handsFree && <Check size={13} strokeWidth={2.8} />}
              </span>
            </button>

            <button
              type="button"
              aria-pressed={isAccurate}
              onClick={onTogglePoseQuality}
              className={`fc-btn-press fc-studio-toggle-row ${isAccurate ? 'fc-studio-toggle-row--on' : ''}`.trim()}
            >
              <Crosshair
                size={16}
                strokeWidth={2.1}
                aria-hidden
                className={isAccurate ? 'fc-studio-accent-icon' : 'fc-studio-muted-icon'}
              />
              <span className="fc-studio-toggle-label">דיוק גבוה (זיהוי משופר עם משקולות)</span>
              <span
                aria-hidden
                className={`fc-studio-toggle-badge ${isAccurate ? 'fc-studio-toggle-badge--on' : ''}`.trim()}
              >
                {isAccurate && <Check size={13} strokeWidth={2.8} />}
              </span>
            </button>
          </div>

          <p className="fc-live-privacy fc-studio-sheet-privacy">
            <ShieldCheck size={14} aria-hidden className="fc-studio-accent-icon" />
            <span>
              הווידאו נשאר בטלפון, לא נשמר ולא נשלח. בפעם הראשונה נטענים בערך{' '}
              <span dir="ltr" className="kinetic-number">
                {downloadMb}
              </span>{' '}
              מגה.
            </span>
          </p>
        </div>
      </section>
    );
  }
);

StudioSettingsDrawer.displayName = 'StudioSettingsDrawer';

interface LiveCameraDockProps {
  phase: LivePhase;
  running: boolean;
  status: string;
  autoSave: { readonly value: number; readonly text: string } | null;
  reps: readonly RecordedRep[];
  lastSummary: string;
  prefs: FormCheckPrefs;
  handsFree?: boolean;
  canLog: boolean;
  recordedClip: RecordedClip | null;
  isRecording: boolean;
  onUpdatePrefs: (next: FormCheckPrefs) => void;
  onToggleHandsFree?: () => void;
  onTogglePoseQuality?: () => void;
  onKeepGoing: () => void;
  onFinishSet: () => void;
  onNext?: () => void;
  onOpenReplay: () => void;
  onCloseCamera: () => void;
  onStart: () => void;
}

export const LiveCameraDock = memo<LiveCameraDockProps>(
  ({
    phase,
    running,
    status,
    autoSave,
    reps,
    lastSummary,
    prefs,
    handsFree,
    canLog,
    recordedClip,
    isRecording,
    onUpdatePrefs,
    onToggleHandsFree,
    onTogglePoseQuality,
    onKeepGoing,
    onFinishSet,
    onNext,
    onOpenReplay,
    onCloseCamera,
    onStart,
  }) => {
    const [settingsOpen, setSettingsOpen] = useState(false);
    const settingsSheetId = useId();
    const showSettings = !running && settingsOpen;
    const resolvedHandsFree = handsFree ?? Boolean(prefs.handsFree);
    const voiceLabel = VOICE_LABEL_BY_MODE[prefs.voice];
    const hasCustomOptions =
      resolvedHandsFree || !prefs.autoFinish || prefs.poseQuality !== 'accurate';

    const handleCycleVoice = useCallback(() => {
      onUpdatePrefs({ ...prefs, voice: nextVoiceMode(prefs.voice) });
    }, [onUpdatePrefs, prefs]);

    const handleToggleCamera = useCallback(() => {
      onUpdatePrefs({ ...prefs, rear: !prefs.rear });
    }, [onUpdatePrefs, prefs]);

    const handleToggleSettings = useCallback(() => {
      setSettingsOpen((open) => !open);
    }, []);

    const handleCloseSettings = useCallback(() => {
      setSettingsOpen(false);
    }, []);

    const handleStart = useCallback(() => {
      setSettingsOpen(false);
      onStart();
    }, [onStart]);

    const handleHandsFree = useCallback(() => {
      if (onToggleHandsFree) {
        onToggleHandsFree();
      } else {
        onUpdatePrefs({ ...prefs, handsFree: !resolvedHandsFree });
      }
    }, [onToggleHandsFree, onUpdatePrefs, prefs, resolvedHandsFree]);

    const handlePoseQuality = useCallback(() => {
      if (onTogglePoseQuality) {
        onTogglePoseQuality();
      } else {
        onUpdatePrefs({
          ...prefs,
          poseQuality: prefs.poseQuality === 'accurate' ? 'fast' : 'accurate',
        });
      }
    }, [onTogglePoseQuality, onUpdatePrefs, prefs]);

    if (running) {
      return (
        <div className="fc-studio-dock">
          <p role="status" aria-live="polite" className="fc-studio-live-status">
            {status}
          </p>
          {autoSave && <AutoSaveStrip text={autoSave.text} onKeepGoing={onKeepGoing} />}
          {reps.length > 0 && <RepTimeline reps={reps} />}
          {!reps.length && lastSummary && (
            <p className="fc-studio-prev-summary">הסט הקודם: {lastSummary}</p>
          )}

          <div className="fc-studio-live-actions">
            {canLog || !onNext ? (
              <PillButton primary onClick={onFinishSet}>
                <Check size={18} strokeWidth={2.6} aria-hidden />
                סיום סט
              </PillButton>
            ) : (
              <PillButton primary onClick={onNext}>
                לתרגיל הבא
                <ArrowLeft size={18} strokeWidth={2.4} aria-hidden />
              </PillButton>
            )}

            {recordedClip && !isRecording && (
              <PillButton onClick={onOpenReplay} className="fc-pill-btn--replay">
                <Play size={17} aria-hidden className="fc-studio-accent-icon" />
                צפייה ב־Replay
              </PillButton>
            )}

            <button
              type="button"
              onClick={handleCycleVoice}
              aria-label={`משוב קולי: ${voiceLabel}`}
              title={voiceLabel}
              className={`fc-btn-press fc-live-voice-pill ${prefs.voice === 'mute' ? 'fc-live-voice-pill--muted' : ''}`.trim()}
            >
              <VoiceGlyph mode={prefs.voice} size={18} />
            </button>

            <PillButton
              onClick={onCloseCamera}
              ariaLabel="סגירת המצלמה"
              className="fc-pill-btn--compact"
            >
              סגירה
            </PillButton>
          </div>
        </div>
      );
    }

    return (
      <div className="fc-studio-dock fc-studio-dock--setup">
        {showSettings && (
          <StudioSettingsDrawer
            sheetId={settingsSheetId}
            prefs={prefs}
            handsFree={resolvedHandsFree}
            onUpdatePrefs={onUpdatePrefs}
            onToggleHandsFree={handleHandsFree}
            onTogglePoseQuality={handlePoseQuality}
            onClose={handleCloseSettings}
          />
        )}

        <div role="toolbar" aria-label="קיצורי מצלמה" className="fc-studio-toolbar">
          <button
            type="button"
            onClick={handleToggleCamera}
            aria-pressed={prefs.rear}
            aria-label={prefs.rear ? 'מצלמה: אחורית — מעבר לקדמית' : 'מצלמה: קדמית — מעבר לאחורית'}
            className="fc-btn-press fc-studio-toolbar-btn"
          >
            <SwitchCamera
              size={15}
              strokeWidth={2.1}
              aria-hidden
              className="fc-studio-muted-icon"
            />
            <span className="fc-studio-toolbar-text">{prefs.rear ? 'אחורית' : 'קדמית'}</span>
          </button>

          <button
            type="button"
            onClick={handleCycleVoice}
            aria-label={`משוב קולי: ${voiceLabel}`}
            className={`fc-btn-press fc-studio-toolbar-btn fc-studio-toolbar-btn--voice ${
              prefs.voice === 'mute' ? 'fc-studio-toolbar-btn--muted' : ''
            }`.trim()}
          >
            <VoiceGlyph mode={prefs.voice} size={15} />
            <span className="fc-studio-toolbar-text">{voiceLabel}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleSettings}
            aria-expanded={showSettings}
            aria-controls={settingsSheetId}
            aria-label={showSettings ? 'סגירת הגדרות מצלמה' : 'הגדרות מצלמה'}
            className={`fc-btn-press fc-studio-toolbar-btn ${
              showSettings ? 'fc-studio-toolbar-btn--open' : ''
            }`.trim()}
          >
            <SlidersHorizontal
              size={15}
              strokeWidth={2.1}
              aria-hidden
              className={showSettings ? 'fc-studio-accent-icon' : 'fc-studio-muted-icon'}
            />
            <span className="fc-studio-toolbar-text">הגדרות</span>
            {hasCustomOptions && !showSettings && (
              <span aria-hidden className="fc-studio-active-dot" />
            )}
          </button>
        </div>

        <div className="fc-studio-cta-row">
          <PillButton primary onClick={handleStart} disabled={phase === 'loading'}>
            {phase === 'error' ? (
              <RefreshCw size={18} aria-hidden />
            ) : (
              <Camera size={18} aria-hidden />
            )}
            {phase === 'error' ? 'לנסות שוב' : 'להפעיל מצלמה'}
          </PillButton>
        </div>
      </div>
    );
  }
);

LiveCameraDock.displayName = 'LiveCameraDock';
