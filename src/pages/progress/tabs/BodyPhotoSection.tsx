import { Camera } from 'lucide-react';
import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import {
  getPhotoUrls,
  listCheckIns,
  submitCheckIn,
  updateCheckInPhotos,
  uploadCheckInPhotos,
} from '../../../services/coach/checkInService';
import { todayStr } from '../../../utils/dateUtils';
import { logger } from '../../../utils/logger';
import { Lightbox, PhotoCard } from '../../coach/client/PhotoTimeline';
import { type TimelinePhoto, flattenPhotos } from '../../coach/client/photoTimelineUtils';
import { SectionCard } from '../components/SectionCard';
import '../progress.css';

const SKELETON_SLOTS = ['sk-1', 'sk-2', 'sk-3', 'sk-4', 'sk-5', 'sk-6'] as const;

/** "אז והיום" two-up compare — earliest vs latest, dir=rtl (earlier on the right). */
function ThenAndNow({
  first,
  last,
  urls,
}: {
  first: TimelinePhoto;
  last: TimelinePhoto;
  urls: Map<string, string>;
}) {
  return (
    <SectionCard rail={false} style={{ padding: 16, marginTop: 12 }}>
      <h3 className="pg-kicker mb-2.5">אז והיום</h3>
      <div dir="rtl" className="grid grid-cols-2 gap-3">
        {[first, last].map((p, i) => (
          <figure key={p.key} className="m-0 min-w-0">
            <div className="aspect-square bg-[var(--fs-surface-2)] overflow-hidden rounded-lg">
              {urls.get(p.ref.path) ? (
                <img
                  src={urls.get(p.ref.path)}
                  alt={`תמונת התקדמות מתאריך ${p.date}`}
                  loading="lazy"
                  className="w-full h-full object-cover block"
                />
              ) : (
                <span className="pg-kicker flex items-center justify-center w-full h-full text-xs">
                  -
                </span>
              )}
            </div>
            <figcaption dir="rtl" className="text-xs font-semibold text-[var(--fs-muted)] mt-1.5">
              {i === 0 ? 'אז' : 'היום'} ·{' '}
              <span dir="ltr" className="kinetic-number">
                {p.date}
              </span>
            </figcaption>
          </figure>
        ))}
      </div>
    </SectionCard>
  );
}

export const BodyPhotoSection = memo(function BodyPhotoSection() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [photos, setPhotos] = useState<TimelinePhoto[]>([]);
  const [urls, setUrls] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [lightboxKey, setLightboxKey] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);

  const load = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }
    if (!mountedRef.current) return;
    setLoading(true);
    setError(null);
    try {
      const checkIns = await listCheckIns(userId);
      const flat = flattenPhotos(checkIns);
      const signed =
        flat.length > 0 ? await getPhotoUrls(flat.map((p) => p.ref)) : new Map<string, string>();
      if (mountedRef.current) {
        setPhotos(flat);
        setUrls(signed);
      }
    } catch (err) {
      if (mountedRef.current) setError(err instanceof Error ? err.message : 'error');
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    mountedRef.current = true;
    void load();
    return () => {
      mountedRef.current = false;
    };
  }, [load]);

  const handleFiles = useCallback(
    async (files: FileList | null) => {
      if (!files || files.length === 0) return;
      setUploading(true);
      setError(null);
      try {
        const created = await submitCheckIn({ date: todayStr() });
        if (created.error || !created.id) {
          throw new Error(created.error ?? 'create_failed');
        }
        const { refs, errors } = await uploadCheckInPhotos(created.id, Array.from(files));
        if (refs.length === 0) {
          throw new Error(errors[0] ?? 'upload_failed');
        }
        const patched = await updateCheckInPhotos(created.id, refs);
        if (patched.error) throw new Error(patched.error);
        await load();
      } catch (err) {
        logger.db?.error?.('BodyPhotoSection: upload failed', err);
        if (mountedRef.current) setError('העלאת התמונה נכשלה. נסו שוב.');
      } finally {
        if (mountedRef.current) setUploading(false);
      }
    },
    [load]
  );

  const lightboxPhoto = lightboxKey ? photos.find((p) => p.key === lightboxKey) : undefined;
  const oldest = photos.length > 0 ? photos[photos.length - 1]! : null;
  const newest = photos.length > 0 ? photos[0]! : null;
  const canCompare = oldest && newest && oldest.key !== newest.key;

  const addButton = (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="העלאת תמונת התקדמות"
        className="sr-only"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        disabled={uploading || !userId}
        className="btn-primary focus-ring w-full min-h-[44px] flex items-center justify-center gap-2 active:scale-[0.98] motion-reduce:active:scale-100 disabled:opacity-60"
      >
        <Camera size={18} aria-hidden="true" />
        {uploading ? 'מעלה…' : 'הוסיפו תמונה'}
      </button>
    </>
  );

  if (!userId) {
    return (
      <SectionCard rail={false} style={{ padding: 20 }}>
        <div className="flex flex-col items-center py-8 text-center gap-3">
          <Camera size={32} className="text-[var(--fs-muted)]" aria-hidden="true" />
          <p className="text-[13px] text-[var(--fs-muted)] leading-relaxed m-0">
            תמונות ההתקדמות נשמרות לחשבון. התחברו כדי לתעד אותן.
          </p>
        </div>
      </SectionCard>
    );
  }

  if (loading) {
    return (
      <SectionCard rail={false} style={{ padding: 16 }}>
        <h3 className="pg-kicker mb-3">תמונות התקדמות</h3>
        <output className="grid grid-cols-3 gap-2" aria-busy="true" aria-label="טוען">
          {SKELETON_SLOTS.map((slot) => (
            <div key={slot} className="aspect-square bg-[var(--fs-surface-2)] rounded-lg" />
          ))}
        </output>
      </SectionCard>
    );
  }

  if (error && photos.length === 0) {
    return (
      <SectionCard rail={false} style={{ padding: 20 }}>
        <div className="flex flex-col items-center gap-3 text-center" role="alert">
          <p className="text-sm text-[var(--fs-muted)] leading-relaxed m-0">
            לא ניתן לטעון את התמונות. בדקו את החיבור לאינטרנט ונסו שוב.
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="btn-secondary focus-ring min-h-[44px] active:scale-[0.98] motion-reduce:active:scale-100"
          >
            נסו שוב
          </button>
        </div>
      </SectionCard>
    );
  }

  if (photos.length === 0) {
    return (
      <SectionCard rail={false} style={{ padding: 20 }}>
        <div className="flex flex-col items-center py-6 text-center gap-3">
          <Camera size={32} className="text-[var(--fs-muted)]" aria-hidden="true" />
          <p className="text-[13px] text-[var(--fs-muted)] leading-relaxed m-0">
            עדיין אין תמונות התקדמות. צלמו את הראשונה כדי לראות את השינוי לאורך זמן.
          </p>
          {error && (
            <p className="text-xs text-[var(--color-error-fg)] m-0" role="alert">
              {error}
            </p>
          )}
          {addButton}
        </div>
      </SectionCard>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <SectionCard rail={false} style={{ padding: 16 }}>
        <div className="flex items-baseline justify-between gap-2 mb-3">
          <h3 className="pg-kicker">תמונות התקדמות</h3>
          <span className="pg-kicker text-xs kinetic-number" dir="ltr">
            {photos.length}
          </span>
        </div>
        <div
          className="flex gap-2 overflow-x-auto pb-1 lg:grid lg:grid-cols-4 xl:grid-cols-5 lg:gap-3 lg:overflow-visible"
          style={{ scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch' }}
        >
          {photos.map((p) => (
            <div key={p.key} className="shrink-0 w-[104px] lg:w-auto">
              <PhotoCard
                photo={p}
                url={urls.get(p.ref.path)}
                selectable={false}
                selected={false}
                onActivate={() => setLightboxKey(p.key)}
              />
            </div>
          ))}
        </div>
        {error && (
          <div className="flex items-center justify-between gap-3 flex-wrap mt-2" role="alert">
            <p className="text-xs text-[var(--color-error-fg)] m-0">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="pg-text-link-btn focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            >
              רענון
            </button>
          </div>
        )}
      </SectionCard>

      {canCompare && oldest && newest && <ThenAndNow first={oldest} last={newest} urls={urls} />}

      {addButton}

      {lightboxPhoto && (
        <Lightbox
          photo={lightboxPhoto}
          url={urls.get(lightboxPhoto.ref.path)}
          onClose={() => setLightboxKey(null)}
        />
      )}
    </div>
  );
});
