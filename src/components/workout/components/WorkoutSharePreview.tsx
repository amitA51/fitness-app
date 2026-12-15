// WorkoutSharePreview — optional inline expandable live preview of the
// 1080x1350 (4:5) Obsidian athletic workout flex card before sharing/downloading.
// Renders lazily via renderWorkoutShareCardDataUrl only when expanded.

import { AnimatePresence, m } from 'framer-motion';
import {
  ChevronDown,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Share2,
} from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import {
  type WorkoutShareStats,
  canNativeShareCard,
  downloadWorkoutCard,
  renderWorkoutShareCardDataUrl,
} from '../../../utils/workoutShareCard';

export interface WorkoutSharePreviewProps {
  shareStats: WorkoutShareStats;
  isSharing: boolean;
  onShareOrDownload: () => void;
  onDownloaded?: () => void;
}

interface PreviewRenderOutcome {
  requestId: number;
  url: string | null;
  failed: boolean;
}

const SharePreviewActions = memo<{
  isSharing: boolean;
  isDownloading: boolean;
  nativeShareSupported: boolean;
  onShareOrDownload: () => void;
  onDownloadDirect: () => void;
}>(({ isSharing, isDownloading, nativeShareSupported, onShareOrDownload, onDownloadDirect }) => (
  <div className="flex items-center gap-2 w-full max-w-[288px]">
    <button
      type="button"
      onClick={onShareOrDownload}
      disabled={isSharing}
      className="focus-ring flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 rounded-full font-bold whitespace-nowrap border-0 transition-[transform,filter,opacity] duration-150 hover:brightness-[0.97] active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-50"
      style={{
        minHeight: 44,
        background: 'var(--fs-accent)',
        color: 'var(--color-ink-on-accent)',
        fontFamily: 'var(--font-body)',
        fontSize: 13.5,
        cursor: isSharing ? 'wait' : 'pointer',
      }}
    >
      {nativeShareSupported ? (
        <Share2 size={15} strokeWidth={2.4} aria-hidden="true" />
      ) : (
        <Download size={15} strokeWidth={2.4} aria-hidden="true" />
      )}
      <span>{isSharing ? 'מכין…' : nativeShareSupported ? 'שיתוף כרטיס' : 'הורדה כתמונה'}</span>
    </button>

    {nativeShareSupported && (
      <button
        type="button"
        onClick={onDownloadDirect}
        disabled={isDownloading}
        aria-label="הורדת הכרטיס כתמונה"
        className="focus-ring inline-flex items-center justify-center px-3.5 rounded-full font-semibold whitespace-nowrap transition-transform active:scale-[0.97] motion-reduce:active:scale-100 disabled:opacity-50"
        style={{
          minWidth: 44,
          minHeight: 44,
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          color: 'var(--fs-heading)',
          fontFamily: 'var(--font-body)',
          fontSize: 13,
          cursor: isDownloading ? 'wait' : 'pointer',
        }}
      >
        <Download size={15} strokeWidth={2.3} aria-hidden="true" />
      </button>
    )}
  </div>
));
SharePreviewActions.displayName = 'SharePreviewActions';

const SharePreviewStage = memo<{
  shareStats: WorkoutShareStats;
  reduced: boolean;
  isSharing: boolean;
  isDownloading: boolean;
  nativeShareSupported: boolean;
  onShareOrDownload: () => void;
  onDownloadDirect: () => void;
  onReady: () => void;
}>(
  ({
    shareStats,
    reduced,
    isSharing,
    isDownloading,
    nativeShareSupported,
    onShareOrDownload,
    onDownloadDirect,
    onReady,
  }) => {
    const [requestId, setRequestId] = useState(1);
    const [outcome, setOutcome] = useState<PreviewRenderOutcome | null>(null);

    const isPending = outcome?.requestId !== requestId;
    const previewUrl = !isPending && !outcome?.failed ? (outcome?.url ?? null) : null;
    const isError = !isPending && !previewUrl;

    useEffect(() => {
      let cancelled = false;

      renderWorkoutShareCardDataUrl(shareStats)
        .then((url) => {
          if (cancelled) return;
          setOutcome({ requestId, url, failed: !url });
          if (url) onReady();
        })
        .catch(() => {
          if (cancelled) return;
          setOutcome({ requestId, url: null, failed: true });
        });

      return () => {
        cancelled = true;
      };
    }, [shareStats, requestId, onReady]);

    const handleRetry = useCallback(() => {
      setRequestId((id) => id + 1);
    }, []);

    return (
      <m.div
        key="share-preview-body"
        data-testid="share-card-preview-panel"
        initial={reduced ? { opacity: 1 } : { opacity: 0, transform: 'translateY(-6px)' }}
        animate={{ opacity: 1, transform: 'translateY(0px)' }}
        exit={reduced ? { opacity: 0 } : { opacity: 0, transform: 'translateY(-4px)' }}
        transition={{ duration: reduced ? 0 : 0.2, ease: [0.16, 1, 0.3, 1] }}
        className="px-4 pb-4 pt-3 flex flex-col items-center gap-3"
        style={{
          borderTop: '1px solid var(--color-separator)',
          background: 'var(--fs-bg)',
        }}
      >
        {isPending && (
          <output
            aria-live="polite"
            data-testid="share-card-preview-loading"
            className="w-full max-w-[248px] aspect-[4/5] rounded-2xl flex flex-col items-center justify-center gap-2"
            style={{
              background: 'var(--fs-surface-2)',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 12.5,
              fontWeight: 600,
            }}
          >
            <Loader2
              size={24}
              strokeWidth={1.8}
              aria-hidden="true"
              className="animate-spin motion-reduce:animate-none"
            />
            <span>מכין תצוגה מקדימה…</span>
          </output>
        )}

        {previewUrl && (
          <>
            <m.div
              initial={reduced ? { opacity: 1 } : { opacity: 0, transform: 'scale(0.96)' }}
              animate={{ opacity: 1, transform: 'scale(1)' }}
              transition={{ duration: reduced ? 0 : 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-[288px] aspect-[4/5] rounded-2xl overflow-hidden"
              style={{
                border: '1px solid var(--fs-edge)',
                boxShadow: 'var(--shadow-deep)',
                background: 'var(--fs-panel)',
              }}
            >
              <img
                src={previewUrl}
                alt="תצוגה מקדימה של כרטיס סיכום האימון"
                data-testid="share-card-preview-image"
                className="w-full h-full object-cover block"
              />
            </m.div>

            <SharePreviewActions
              isSharing={isSharing}
              isDownloading={isDownloading}
              nativeShareSupported={nativeShareSupported}
              onShareOrDownload={onShareOrDownload}
              onDownloadDirect={onDownloadDirect}
            />
          </>
        )}

        {isError && (
          <output
            data-testid="share-card-preview-error"
            className="w-full rounded-xl p-4 flex flex-col items-center gap-2.5 text-center"
            style={{
              background: 'var(--fs-surface)',
              border: '1px solid var(--color-border)',
              color: 'var(--fs-muted)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
            }}
          >
            <span>לא ניתן להציג תצוגה מקדימה כרגע.</span>
            <button
              type="button"
              onClick={handleRetry}
              className="focus-ring inline-flex items-center gap-1.5 px-4 rounded-full font-semibold cursor-pointer transition-transform active:scale-95 motion-reduce:active:scale-100"
              style={{
                minHeight: 44,
                background: 'var(--fs-surface-2)',
                border: '1px solid var(--color-border)',
                color: 'var(--fs-heading)',
                fontSize: 13,
              }}
            >
              <RefreshCw size={14} aria-hidden="true" />
              <span>נסו שוב</span>
            </button>
          </output>
        )}
      </m.div>
    );
  }
);
SharePreviewStage.displayName = 'SharePreviewStage';

export const WorkoutSharePreview = memo<WorkoutSharePreviewProps>(
  ({ shareStats, isSharing, onShareOrDownload, onDownloaded }) => {
    const reduced = useReducedMotion();
    const [expanded, setExpanded] = useState(false);
    const [openEpoch, setOpenEpoch] = useState(0);
    const [isDownloading, setIsDownloading] = useState(false);
    const cardContainerRef = useRef<HTMLDivElement>(null);

    const handlePreviewReady = useCallback(() => {
      cardContainerRef.current?.scrollIntoView?.({
        behavior: reduced ? 'auto' : 'smooth',
        block: 'nearest',
      });
    }, [reduced]);

    const handleDownloadDirect = useCallback(async () => {
      if (isDownloading) return;
      setIsDownloading(true);
      try {
        const ok = await downloadWorkoutCard(shareStats);
        if (ok) onDownloaded?.();
      } finally {
        setIsDownloading(false);
      }
    }, [isDownloading, shareStats, onDownloaded]);

    const nativeShareSupported = canNativeShareCard();

    return (
      <div
        ref={cardContainerRef}
        className="overflow-hidden"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-card)',
          boxShadow: 'var(--elevation-1)',
        }}
      >
        <button
          type="button"
          onClick={() => {
            setExpanded((prev) => {
              if (!prev) setOpenEpoch((n) => n + 1);
              return !prev;
            });
          }}
          data-testid="share-card-preview-toggle"
          aria-expanded={expanded}
          aria-label="תצוגה מקדימה לכרטיס השיתוף"
          className="w-full flex items-center justify-between gap-3 px-4 py-3 text-start bg-transparent border-0 cursor-pointer focus-ring transition-colors hover:bg-[var(--fs-overlay-hover)] active:scale-[0.99] motion-reduce:active:scale-100"
          style={{ minHeight: 54 }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              aria-hidden="true"
              className="inline-flex items-center justify-center rounded-xl shrink-0"
              style={{
                width: 36,
                height: 36,
                background: 'var(--fs-panel)',
                color: 'var(--fs-accent)',
                border: '1px solid color-mix(in srgb, var(--fs-accent) 34%, transparent)',
              }}
            >
              <ImageIcon size={17} strokeWidth={2.2} />
            </span>
            <div className="min-w-0">
              <div
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: 14.5,
                  fontWeight: 700,
                  color: 'var(--fs-heading)',
                  lineHeight: 1.2,
                }}
              >
                כרטיס שיתוף לאימון
              </div>
              <div
                className="mt-0.5 text-xs font-medium"
                style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
              >
                {expanded ? 'הסתרת התצוגה המקדימה' : 'תצוגה מקדימה לפני שיתוף או שמירה'}
              </div>
            </div>
          </div>

          <ChevronDown
            size={18}
            strokeWidth={2.3}
            aria-hidden="true"
            className="shrink-0"
            style={{
              color: 'var(--fs-muted)',
              transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)',
              transition: reduced ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
            }}
          />
        </button>

        <AnimatePresence initial={false}>
          {expanded && (
            <SharePreviewStage
              key={openEpoch}
              shareStats={shareStats}
              reduced={reduced}
              isSharing={isSharing}
              isDownloading={isDownloading}
              nativeShareSupported={nativeShareSupported}
              onShareOrDownload={onShareOrDownload}
              onDownloadDirect={handleDownloadDirect}
              onReady={handlePreviewReady}
            />
          )}
        </AnimatePresence>
      </div>
    );
  }
);

WorkoutSharePreview.displayName = 'WorkoutSharePreview';

export default WorkoutSharePreview;
