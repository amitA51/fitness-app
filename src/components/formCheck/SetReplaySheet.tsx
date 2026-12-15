// SetReplaySheet — dark-stage bottom sheet for instant local replay of a
// freshly recorded set clip. Pairs the <video playsInline> player with the
// deterministic Form Score summary strip, interactive RepTimeline seeking,
// 1-tap local download, and AI Coach handoff.
import { Bot, Download, ShieldCheck, X } from 'lucide-react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { computeSetFormScore } from '../../services/formCheck/formScore';
import { RULE, type RuleId } from '../../services/formCheck/rules';
import type { RecordedRep } from '../../services/formCheck/session';
import { ModalOverlay } from '../ui/ModalOverlay';
import { RepTimeline } from './RepTimeline';
import { INK, PillButton, STAGE_BG } from './formCheckUi';

export interface RecordedClip {
  readonly url: string;
  readonly mimeType: string;
  readonly durationMs: number;
  /** Optional local download callback supplied by the recorder. */
  readonly download?: (filename?: string) => void;
  /** Optional cleanup hook for revoking object URLs. */
  readonly revoke?: () => void;
}

export interface SetReplaySheetProps {
  isOpen: boolean;
  clip: RecordedClip | null;
  exerciseName: string;
  reps: readonly RecordedRep[];
  /** Optional counted movement trace for the RepTimeline graph. */
  trace?: readonly { t: number; v: number }[];
  onClose: () => void;
  /** 1-tap handoff to AI Coach with a measured summary of this set. */
  onAskCoach?: (summaryText: string) => void;
}

const SEEK_LEAD_S = 0.25;

const hebrewOf = (name: string): string => name.split('|')[0]?.trim() || name;

function formatDurationMs(durationMs: number): string {
  const totalS = Math.max(0, Math.round(durationMs / 1000));
  const m = Math.floor(totalS / 60);
  const s = totalS % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fileExtensionFor(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'mp4';
  if (mimeType.includes('quicktime')) return 'mov';
  return 'webm';
}

function triggerLocalDownload(url: string, filename: string): void {
  if (typeof document === 'undefined') return;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function buildCoachSummary(
  title: string,
  reps: readonly RecordedRep[],
  scoreData: ReturnType<typeof computeSetFormScore>
): string {
  const judged = reps.filter((r) => r.judged !== false && !r.unclear);
  const clean = judged.filter((r) => r.faults.length === 0).length;
  const repRatioText =
    judged.length === 1 && clean === 1
      ? 'חזרה נקייה אחת'
      : `${clean} מתוך ${judged.length} חזרות נקיות`;
  const lines: string[] = [
    `ניתוח סט — ${title}`,
    scoreData.score !== null
      ? `ציון טכניקה: ${scoreData.score}% (${repRatioText})`
      : `נספרו ${reps.length === 1 ? 'חזרה אחת' : `${reps.length} חזרות`} (ספירה בלבד)`,
  ];
  if (scoreData.tempoAvgS !== null) {
    lines.push(`קצב ממוצע לחזרה: ${scoreData.tempoAvgS.toFixed(1)} שניות`);
  }
  const faultCounts = new Map<RuleId, number>();
  for (const r of judged) {
    for (const id of new Set(r.faults)) {
      faultCounts.set(id, (faultCounts.get(id) ?? 0) + 1);
    }
  }
  if (faultCounts.size > 0) {
    const items = [...faultCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, count]) => `${RULE[id].name} (${count === 1 ? 'חזרה אחת' : `${count} חזרות`})`);
    lines.push(`הערות שזוהו: ${items.join(', ')}`);
  }
  lines.push(`סיכום: ${scoreData.summaryHe}`);
  return lines.join('\n');
}

export const SetReplaySheet = memo<SetReplaySheetProps>(
  ({ isOpen, clip, exerciseName, reps, trace, onClose, onAskCoach }) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [selectedRep, setSelectedRep] = useState<number | null>(null);
    const [playbackRate, setPlaybackRate] = useState<0.5 | 1>(1);

    // Reset rep selection and playback speed when a new clip arrives.
    const clipUrl = clip?.url ?? null;
    useEffect(() => {
      if (clipUrl !== undefined) {
        setSelectedRep(null);
        setPlaybackRate(1);
        if (videoRef.current) videoRef.current.playbackRate = 1;
      }
    }, [clipUrl]);

    useEffect(() => {
      if (videoRef.current) {
        videoRef.current.playbackRate = playbackRate;
      }
    }, [playbackRate]);

    const title = hebrewOf(exerciseName);
    const scoreData = useMemo(() => computeSetFormScore(reps), [reps]);
    const judgedCount = useMemo(
      () => reps.filter((r) => r.judged !== false && !r.unclear).length,
      [reps]
    );
    const cleanCount = useMemo(
      () => reps.filter((r) => r.judged !== false && !r.unclear && r.faults.length === 0).length,
      [reps]
    );

    const handleSelectRep = useCallback(
      (rep: RecordedRep) => {
        setSelectedRep(rep.n);
        const video = videoRef.current;
        if (!video) return;
        video.playbackRate = playbackRate;
        video.currentTime = Math.max(0, rep.startAt - SEEK_LEAD_S);
        const playRes = video.play?.();
        if (playRes && typeof playRes.catch === 'function') {
          void playRes.catch(() => undefined);
        }
      },
      [playbackRate]
    );

    const handleDownload = useCallback(() => {
      if (!clip) return;
      const ext = fileExtensionFor(clip.mimeType);
      const safeName = title.replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-|-$/g, '') || 'set';
      const filename = `sparkos-${safeName}.${ext}`;
      if (clip.download) {
        clip.download(filename);
      } else {
        triggerLocalDownload(clip.url, filename);
      }
    }, [clip, title]);

    const handleAskCoach = useCallback(() => {
      if (!onAskCoach) return;
      onAskCoach(buildCoachSummary(title, reps, scoreData));
    }, [onAskCoach, title, reps, scoreData]);

    const scoreColor =
      scoreData.grade === 'work'
        ? 'var(--fs-warn)'
        : scoreData.score !== null
          ? 'var(--fs-accent)'
          : INK;

    const durationS = clip ? clip.durationMs / 1000 : 0;

    return (
      <ModalOverlay
        isOpen={isOpen && Boolean(clip)}
        onClose={onClose}
        variant="bottomSheet"
        zLevel="extreme"
        closeOnBackdropClick={false}
        ariaLabel={`צפייה חוזרת בסט: ${title}`}
      >
        {clip && (
          <div
            dir="rtl"
            style={{
              background: STAGE_BG,
              color: INK,
              borderTop: '1px solid rgba(255, 255, 255, 0.14)',
              borderRadius: 'var(--radius-2xl) var(--radius-2xl) 0 0',
              padding: '10px 16px calc(env(safe-area-inset-bottom, 0px) + 16px)',
              maxHeight: '92dvh',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              textAlign: 'start',
            }}
          >
            {/* Sheet grabber + header */}
            <div
              data-sheet-drag-handle
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div
                aria-hidden
                style={{
                  width: 38,
                  height: 4,
                  borderRadius: 'var(--radius-full)',
                  background: 'rgba(255, 255, 255, 0.34)',
                  alignSelf: 'center',
                }}
              />
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
                  <span style={{ fontSize: 12, opacity: 0.72, fontWeight: 600 }}>
                    צפייה חוזרת בסט
                  </span>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <h3
                      style={{
                        margin: 0,
                        fontFamily: 'var(--font-display)',
                        fontWeight: 700,
                        fontSize: 18,
                        color: INK,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {title}
                    </h3>
                    <span
                      dir="ltr"
                      className="kinetic-number"
                      style={{ fontSize: 12.5, opacity: 0.72, flexShrink: 0 }}
                    >
                      {formatDurationMs(clip.durationMs)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="סגירת הצפייה החוזרת"
                  className="active:scale-[0.98] transition-ui focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                  style={{
                    width: 44,
                    height: 44,
                    flexShrink: 0,
                    borderRadius: 'var(--radius-full)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'rgba(255, 255, 255, 0.1)',
                    border: '1px solid rgba(255, 255, 255, 0.16)',
                    color: INK,
                  }}
                >
                  <X size={20} aria-hidden />
                </button>
              </div>
            </div>

            {/* Video viewport (playsInline required for iOS Safari) + 0.5x / 1x speed control */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                style={{
                  borderRadius: 'var(--radius-xl)',
                  overflow: 'hidden',
                  background: '#000',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                }}
              >
                <video
                  ref={videoRef}
                  src={clip.url}
                  controls
                  playsInline
                  aria-label={`הקלטת הסט: ${title}`}
                  style={{
                    display: 'block',
                    width: '100%',
                    maxHeight: '38dvh',
                    objectFit: 'contain',
                    background: '#000',
                  }}
                >
                  <track kind="captions" srcLang="he" label="כתוביות" />
                </video>
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                }}
              >
                <span style={{ fontSize: 12, opacity: 0.74, fontWeight: 600 }}>
                  מהירות צפייה לניתוח עומק ומסלול ברך
                </span>
                <div
                  role="group"
                  aria-label="מהירות ניגון הסרטון"
                  style={{
                    display: 'inline-flex',
                    gap: 4,
                    padding: 3,
                    borderRadius: 'var(--radius-full)',
                    background: 'rgba(255, 255, 255, 0.08)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    flexShrink: 0,
                  }}
                >
                  {([0.5, 1] as const).map((rate) => {
                    const active = playbackRate === rate;
                    return (
                      <button
                        key={rate}
                        type="button"
                        aria-pressed={active}
                        aria-label={rate === 0.5 ? 'הילוך איטי 0.5x' : 'מהירות רגילה 1x'}
                        onClick={() => setPlaybackRate(rate)}
                        className="active:scale-[0.97] motion-reduce:active:scale-100 transition-transform duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                        style={{
                          minWidth: 52,
                          minHeight: 44,
                          padding: '0 14px',
                          borderRadius: 'var(--radius-full)',
                          border: 'none',
                          background: active ? 'var(--fs-accent)' : 'transparent',
                          color: active ? 'var(--color-ink-on-accent)' : INK,
                          fontSize: 13,
                          fontWeight: 700,
                        }}
                      >
                        <span dir="ltr" className="kinetic-number">
                          {rate === 0.5 ? '0.5×' : '1×'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Form Score Summary Strip */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                padding: '12px 14px',
                borderRadius: 'var(--radius-xl)',
                background: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 74,
                  paddingInlineEnd: 12,
                  borderInlineEnd: '1px solid rgba(255, 255, 255, 0.12)',
                }}
              >
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 34,
                    fontWeight: 800,
                    lineHeight: 1,
                    color: scoreColor,
                  }}
                >
                  {scoreData.score !== null ? `${scoreData.score}%` : '—'}
                </span>
                <span style={{ fontSize: 11, opacity: 0.72, marginTop: 4, whiteSpace: 'nowrap' }}>
                  ציון טכניקה
                </span>
              </div>

              <div
                style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}
              >
                <p
                  style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK, lineHeight: 1.35 }}
                >
                  {scoreData.summaryHe}
                </p>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 10,
                    fontSize: 12.5,
                    opacity: 0.82,
                  }}
                >
                  {judgedCount > 0 ? (
                    <span>
                      <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                        {cleanCount}/{judgedCount}
                      </span>{' '}
                      חזרות נקיות
                    </span>
                  ) : (
                    <span>
                      <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                        {reps.length}
                      </span>{' '}
                      חזרות
                    </span>
                  )}
                  {scoreData.tempoAvgS !== null && (
                    <span>
                      קצב ממוצע:{' '}
                      <span dir="ltr" className="kinetic-number" style={{ fontWeight: 700 }}>
                        {scoreData.avgEccentricS !== null && scoreData.avgConcentricS !== null
                          ? `${scoreData.avgEccentricS.toFixed(1)}↓ · ${scoreData.avgConcentricS.toFixed(1)}↑`
                          : `${scoreData.tempoAvgS.toFixed(1)}″`}
                      </span>
                    </span>
                  )}
                  {scoreData.rirEstimateHe && (
                    <span
                      style={{
                        color:
                          scoreData.rirZone === 'near-failure'
                            ? 'var(--fs-warn)'
                            : scoreData.rirZone === 'reserve'
                              ? 'var(--fs-accent)'
                              : INK,
                        fontWeight: 700,
                      }}
                    >
                      {scoreData.rirEstimateHe}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Interactive RepTimeline for instant rep seeking */}
            {reps.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 12, opacity: 0.72 }}>
                  לחיצה על חזרה קופצת ישירות אליה בסרטון
                </span>
                <RepTimeline
                  reps={reps}
                  selected={selectedRep}
                  onSelect={handleSelectRep}
                  trace={trace}
                  duration={durationS > 0 ? durationS : undefined}
                />
              </div>
            )}

            {/* Primary actions: Download, Ask Coach, Close */}
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <PillButton primary onClick={handleDownload}>
                <Download size={17} aria-hidden />
                הורדת סרטון
              </PillButton>
              {onAskCoach && (
                <PillButton onClick={handleAskCoach}>
                  <Bot size={17} aria-hidden />
                  שאלו את המאמן
                </PillButton>
              )}
              <PillButton onClick={onClose}>
                <X size={17} aria-hidden />
                סגירה
              </PillButton>
            </div>

            {/* Privacy guarantee */}
            <p
              style={{
                margin: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                fontSize: 12,
                opacity: 0.72,
                textAlign: 'center',
              }}
            >
              <ShieldCheck
                size={14}
                aria-hidden
                style={{ color: 'var(--fs-accent)', flexShrink: 0 }}
              />
              <span>הסרטון נשמר זמנית במכשיר בלבד ויימחק בסגירה</span>
            </p>
          </div>
        )}
      </ModalOverlay>
    );
  }
);

SetReplaySheet.displayName = 'SetReplaySheet';
