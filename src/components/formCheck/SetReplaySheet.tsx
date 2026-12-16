// SetReplaySheet — dark-stage bottom sheet for instant local replay of a
// freshly recorded set clip. Keyed on clip.url so rep selection and playback
// speed reset declaratively without effect cascades.
import { Bot, Download, Lightbulb, ShieldCheck, X } from 'lucide-react';
import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { computeSetFormScore } from '../../services/formCheck/formScore';
import { RULE, type RuleId } from '../../services/formCheck/rules';
import type { RecordedRep } from '../../services/formCheck/session';
import { ModalOverlay } from '../ui/ModalOverlay';
import { BarPathPlot } from './BarPathPlot';
import { RepTimeline } from './RepTimeline';
import { INK, hebrewOf } from './formCheckHelpers';
import { PillButton } from './formCheckUi';
import './formCheck.css';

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
const RATES = [0.5, 1] as const;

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

function sortFaultEntriesDesc(entries: Iterable<[RuleId, number]>): [RuleId, number][] {
  const result: [RuleId, number][] = [];
  for (const entry of entries) {
    let idx = result.length;
    while (idx > 0 && (result[idx - 1]?.[1] ?? 0) < entry[1]) {
      idx -= 1;
    }
    result.splice(idx, 0, entry);
  }
  return result;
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
    const items = sortFaultEntriesDesc(faultCounts.entries()).map(
      ([id, count]) => `${RULE[id].name} (${count === 1 ? 'חזרה אחת' : `${count} חזרות`})`
    );
    lines.push(`הערות שזוהו: ${items.join(', ')}`);
  }
  lines.push(`סיכום: ${scoreData.summaryHe}`);
  return lines.join('\n');
}

interface SheetBodyProps {
  clip: RecordedClip;
  title: string;
  reps: readonly RecordedRep[];
  trace?: readonly { t: number; v: number }[];
  onClose: () => void;
  onAskCoach?: (summaryText: string) => void;
}

const SetReplaySheetBody = memo<SheetBodyProps>(
  ({ clip, title, reps, trace, onClose, onAskCoach }) => {
    const videoRef = useRef<HTMLVideoElement | null>(null);
    const [selectedRep, setSelectedRep] = useState<number | null>(null);
    const [playbackRate, setPlaybackRate] = useState<0.5 | 1>(1);

    const scoreData = useMemo(() => computeSetFormScore(reps), [reps]);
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

    const handleSetRate = useCallback((rate: 0.5 | 1) => {
      setPlaybackRate(rate);
      if (videoRef.current) videoRef.current.playbackRate = rate;
    }, []);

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

    const activeRep = useMemo(() => {
      if (selectedRep !== null) {
        return reps.find((r) => r.n === selectedRep) ?? null;
      }
      return reps.find((r) => r.faults.length > 0) ?? null;
    }, [reps, selectedRep]);
    const activeTopFault = activeRep?.faults[0] ?? null;
    const activeFaultRule = activeTopFault ? RULE[activeTopFault] : null;

    const durationS = clip.durationMs / 1000;

    return (
      <div dir="rtl" className="fc-replay-sheet">
        <div data-sheet-drag-handle style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div aria-hidden className="fc-replay-grabber" />
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 12, opacity: 0.74, fontWeight: 600 }}>צפייה חוזרת בסט</span>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                <h3 className="fc-replay-heading">{title}</h3>
                <span
                  dir="ltr"
                  className="kinetic-number"
                  style={{ fontSize: 12.5, opacity: 0.74, flexShrink: 0 }}
                >
                  {formatDurationMs(clip.durationMs)}
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="סגירת הצפייה החוזרת"
              className="fc-btn-press fc-icon-circle-btn"
            >
              <X size={20} aria-hidden />
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="fc-replay-video-box">
            <video
              ref={videoRef}
              src={clip.url}
              controls
              playsInline
              aria-label={`הקלטת הסט: ${title}`}
              className="fc-replay-video"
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
            <span style={{ fontSize: 12, opacity: 0.78, fontWeight: 600 }}>
              מהירות צפייה לניתוח עומק ומסלול ברך
            </span>
            <fieldset aria-label="מהירות ניגון הסרטון" className="fc-replay-speed-group">
              {RATES.map((rate) => {
                const active = playbackRate === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={active}
                    aria-label={rate === 0.5 ? 'הילוך איטי 0.5x' : 'מהירות רגילה 1x'}
                    onClick={() => handleSetRate(rate)}
                    className={`fc-btn-press fc-replay-speed-btn ${active ? 'fc-replay-speed-btn--active' : ''}`.trim()}
                  >
                    <span dir="ltr" className="kinetic-number">
                      {rate === 0.5 ? '0.5×' : '1×'}
                    </span>
                  </button>
                );
              })}
            </fieldset>
          </div>
        </div>

        <div className="fc-replay-score-strip">
          <div className="fc-replay-score-col">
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
            <span className="fc-replay-score-caption">ציון טכניקה</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: 14, fontWeight: 700, color: INK, lineHeight: 1.35 }}>
              {scoreData.summaryHe}
            </p>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 10,
                fontSize: 12.5,
                opacity: 0.84,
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

        <BarPathPlot reps={reps} variant="stage" />

        {reps.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ fontSize: 12, opacity: 0.74 }}>
              לחיצה על חזרה קופצת ישירות אליה בסרטון
            </span>
            <RepTimeline
              reps={reps}
              selected={selectedRep}
              onSelect={handleSelectRep}
              trace={trace}
              duration={durationS > 0 ? durationS : undefined}
            />
            {activeRep && activeFaultRule?.fix && (
              <div className="fc-fix-drill fc-fix-drill--stage">
                <Lightbulb size={14} strokeWidth={2.2} aria-hidden className="fc-fix-drill-icon" />
                <div className="fc-fix-drill-body">
                  <span className="fc-fix-drill-meta">
                    חזרה{' '}
                    <span dir="ltr" className="kinetic-number">
                      {activeRep.n}
                    </span>{' '}
                    · {activeFaultRule.name}
                  </span>
                  <span>
                    <strong className="fc-fix-drill-label">איך לתקן בסט הבא:</strong>{' '}
                    {activeFaultRule.fix}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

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

        <p className="fc-replay-privacy">
          <ShieldCheck size={14} aria-hidden style={{ color: 'var(--fs-accent)', flexShrink: 0 }} />
          <span>הסרטון נשמר זמנית במכשיר בלבד ויימחק בסגירה</span>
        </p>
      </div>
    );
  }
);

SetReplaySheetBody.displayName = 'SetReplaySheetBody';

export const SetReplaySheet = memo<SetReplaySheetProps>(
  ({ isOpen, clip, exerciseName, reps, trace, onClose, onAskCoach }) => {
    const title = hebrewOf(exerciseName);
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
          <SetReplaySheetBody
            key={clip.url}
            clip={clip}
            title={title}
            reps={reps}
            trace={trace}
            onClose={onClose}
            onAskCoach={onAskCoach}
          />
        )}
      </ModalOverlay>
    );
  }
);

SetReplaySheet.displayName = 'SetReplaySheet';
