// Fresh Steel / Obsidian design system — coach progress-photo timeline.
// Reads a client's check-ins, flattens every attached photo newest-first, signs
// the storage paths in one batch, and renders a chronological grid. Tapping a
// photo opens a lightbox; a compare toggle lets the coach pick two photos and
// view them side by side. Read-only — the coach never uploads or deletes here.

import { GitCompareArrows, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ModalOverlay } from '../../../components/ui/ModalOverlay';
import { getPhotoUrls, listCheckIns } from '../../../services/coach/checkInService';
import { InlineEmpty, Section, SectionError } from '../_shared';
import { EMPTY_DASH, formatDate } from '../_sharedUtils';
import { useAsyncData } from '../useAsyncData';
import { type TimelinePhoto, flattenPhotos } from './photoTimelineUtils';

interface PhotoCardProps {
  photo: TimelinePhoto;
  url: string | undefined;
  selectable: boolean;
  selected: boolean;
  onActivate: () => void;
}

export function PhotoCard({ photo, url, selectable, selected, onActivate }: PhotoCardProps) {
  return (
    <button
      type="button"
      onClick={onActivate}
      aria-pressed={selectable ? selected : undefined}
      className={`focus-ring relative aspect-square p-0 bg-[var(--fs-surface-2)] rounded-[var(--radius-md)] cursor-pointer overflow-hidden active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150 ${
        selected ? 'border-2 border-[var(--fs-accent)]' : 'border border-[var(--color-border)]'
      }`}
    >
      {url ? (
        <img
          src={url}
          loading="lazy"
          alt={`תמונת התקדמות מתאריך ${formatDate(photo.date)}`}
          className="w-full h-full object-cover block"
        />
      ) : (
        // Signed URL missing (sign failed / expired) — labelled placeholder.
        <span className="flex items-center justify-center w-full h-full font-mono text-xs text-[var(--fs-muted)]">
          {EMPTY_DASH}
        </span>
      )}
      <span
        dir="ltr"
        className="absolute bottom-0 start-0 px-1.5 py-0.5 font-mono text-xs text-white bg-[var(--color-scrim)] rounded-se-[var(--radius-sm)]"
      >
        {formatDate(photo.date)}
      </span>
    </button>
  );
}

interface LightboxProps {
  photo: TimelinePhoto;
  url: string | undefined;
  onClose: () => void;
}

export function Lightbox({ photo, url, onClose }: LightboxProps) {
  return (
    <ModalOverlay
      isOpen
      onClose={onClose}
      variant="fullscreen"
      backdropOpacity={90}
      ariaLabel={`תמונת התקדמות מתאריך ${formatDate(photo.date)}`}
    >
      <div dir="rtl" className="relative w-full h-full flex items-center justify-center p-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירה"
          className="focus-ring absolute end-4 size-11 flex items-center justify-center rounded-full bg-[var(--fs-surface)] text-[var(--fs-ink)] border border-[var(--color-border)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
        >
          <X size={20} aria-hidden="true" />
        </button>
        {url && (
          <figure className="flex flex-col items-center gap-3 m-0">
            <img
              src={url}
              alt={`תמונת התקדמות מתאריך ${formatDate(photo.date)}`}
              className="max-w-[92vw] max-h-[78vh] object-contain"
            />
            <figcaption dir="ltr" className="font-mono text-xs text-[var(--color-ink-on-dark)]">
              {formatDate(photo.date)}
            </figcaption>
          </figure>
        )}
      </div>
    </ModalOverlay>
  );
}

interface CompareViewProps {
  pair: [TimelinePhoto, TimelinePhoto];
  urls: Map<string, string>;
  onClose: () => void;
}

function CompareView({ pair, urls, onClose }: CompareViewProps) {
  const [first, second] = pair;
  return (
    <ModalOverlay
      isOpen
      onClose={onClose}
      variant="fullscreen"
      backdropOpacity={90}
      ariaLabel="השוואת תמונות התקדמות"
    >
      {/* dir=rtl: the earlier-date photo sits on the inline-start (right). */}
      <div dir="rtl" className="relative w-full h-full flex flex-col p-4">
        <button
          type="button"
          onClick={onClose}
          aria-label="סגירה"
          className="focus-ring absolute end-4 z-[1] size-11 flex items-center justify-center rounded-full bg-[var(--fs-surface)] text-[var(--fs-ink)] border border-[var(--color-border)] cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]"
          style={{ top: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}
        >
          <X size={20} aria-hidden="true" />
        </button>
        <div className="flex-1 grid grid-cols-2 gap-3 items-center mt-14">
          {[first, second].map((p) => (
            <figure key={p.key} className="flex flex-col items-center gap-2 m-0 min-w-0">
              <img
                src={urls.get(p.ref.path)}
                alt={`תמונת התקדמות מתאריך ${formatDate(p.date)}`}
                className="max-w-full max-h-[74vh] object-contain"
              />
              <figcaption dir="ltr" className="font-mono text-xs text-[var(--color-ink-on-dark)]">
                {formatDate(p.date)}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </ModalOverlay>
  );
}

/** Number of items a coach selects before the compare view opens. */
const COMPARE_PICK_COUNT = 2;

const SKELETON_SLOTS = ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'] as const;

interface PhotoTimelineData {
  photos: TimelinePhoto[];
  urls: Map<string, string>;
}

const EMPTY_PHOTO_DATA: PhotoTimelineData = {
  photos: [],
  urls: new Map(),
};

async function loadTimelinePhotos(clientId: string): Promise<PhotoTimelineData> {
  const checkIns = await listCheckIns(clientId);
  const flat = flattenPhotos(checkIns);
  if (flat.length === 0) return { photos: flat, urls: new Map() };
  const signed = await getPhotoUrls(flat.map((p) => p.ref));
  return { photos: flat, urls: signed };
}

export function PhotoTimeline({ clientId }: { clientId: string }) {
  const { data, loading, error, reload } = useAsyncData<PhotoTimelineData>(
    () => loadTimelinePhotos(clientId),
    EMPTY_PHOTO_DATA,
    [clientId]
  );
  const { photos, urls } = data;
  const [compareMode, setCompareMode] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [lightboxKey, setLightboxKey] = useState<string | null>(null);

  const comparePair = useMemo((): [TimelinePhoto, TimelinePhoto] | null => {
    if (picked.length < COMPARE_PICK_COUNT) return null;
    const a = photos.find((p) => p.key === picked[0]);
    const b = photos.find((p) => p.key === picked[1]);
    return a && b ? [a, b] : null;
  }, [picked, photos]);

  const lightboxPhoto = useMemo(
    () => (lightboxKey ? (photos.find((p) => p.key === lightboxKey) ?? null) : null),
    [lightboxKey, photos]
  );

  const toggleCompare = () => {
    setCompareMode((on) => !on);
    setPicked([]);
  };

  const handleActivate = (key: string) => {
    if (!compareMode) {
      setLightboxKey(key);
      return;
    }
    setPicked((prev) => {
      if (prev.includes(key)) return prev.filter((k) => k !== key);
      if (prev.length >= COMPARE_PICK_COUNT) return prev;
      return [...prev, key];
    });
  };

  return (
    <Section title="תמונות התקדמות">
      {photos.length > 0 && !loading && !error && (
        <div className="flex items-center justify-between mb-3 gap-2">
          <button
            type="button"
            onClick={toggleCompare}
            aria-pressed={compareMode}
            className={`focus-ring inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-full font-body text-[13px] font-semibold cursor-pointer active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 ${
              compareMode
                ? 'bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] border-2 border-[var(--fs-accent)]'
                : 'bg-[var(--fs-surface)] text-[var(--fs-ink)] border border-[var(--color-border-strong)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
            }`}
          >
            <GitCompareArrows size={15} aria-hidden="true" />
            השוואה
          </button>
          {compareMode && (
            <span className="font-body text-xs text-[var(--fs-muted)]">
              בחרו <span dir="ltr">{COMPARE_PICK_COUNT}</span> תמונות
            </span>
          )}
        </div>
      )}

      {loading ? (
        <output aria-busy="true" aria-label="טוען" className="grid grid-cols-3 gap-2">
          {SKELETON_SLOTS.map((slot) => (
            <div
              key={slot}
              className="aspect-square bg-[var(--fs-surface-2)] border border-[var(--color-border)] rounded-[var(--radius-md)] animate-pulse motion-reduce:animate-none"
            />
          ))}
        </output>
      ) : error ? (
        <SectionError onRetry={reload} />
      ) : photos.length === 0 ? (
        <InlineEmpty>עדיין אין תמונות התקדמות. אפשר לצרף תמונות בצ׳ק-אין השבועי.</InlineEmpty>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {photos.map((p) => (
            <PhotoCard
              key={p.key}
              photo={p}
              url={urls.get(p.ref.path)}
              selectable={compareMode}
              selected={picked.includes(p.key)}
              onActivate={() => handleActivate(p.key)}
            />
          ))}
        </div>
      )}

      {lightboxPhoto && (
        <Lightbox
          photo={lightboxPhoto}
          url={urls.get(lightboxPhoto.ref.path)}
          onClose={() => setLightboxKey(null)}
        />
      )}

      {comparePair && <CompareView pair={comparePair} urls={urls} onClose={() => setPicked([])} />}
    </Section>
  );
}

export default PhotoTimeline;
