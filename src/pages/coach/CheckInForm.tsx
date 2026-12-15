// ============================================================================
// Trainee Weekly Check-In Form & Status Lead (extracted from MyCoach.tsx)
// ============================================================================

import { ImagePlus, X } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { VerdictLine, VerdictNumber } from '../../components/insights/VerdictLine';
import { Button } from '../../components/ui/Button';
import { showToast } from '../../components/ui/GlobalToast';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import {
  listCheckIns,
  submitCheckIn,
  updateCheckInPhotos,
  uploadCheckInPhotos,
} from '../../services/coach';
import { getWeekStart, toLocalDateStr } from '../../utils/dateUtils';
import { Section, useAsyncData } from './_shared';

export interface CheckInStatusLeadProps {
  userId: string;
  coachName: string;
  /** Changes when a check-in was just saved below: re-read without a flash. */
  refreshKey: number;
}

export function CheckInStatusLead({ userId, coachName, refreshKey }: CheckInStatusLeadProps) {
  const {
    data: checkIns,
    loading,
    error,
    refreshSilent,
  } = useAsyncData(() => listCheckIns(userId), []);

  const seenKey = useRef(refreshKey);
  useEffect(() => {
    if (seenKey.current === refreshKey) return;
    seenKey.current = refreshKey;
    refreshSilent();
  }, [refreshKey, refreshSilent]);

  // Silent until we have real data — additive, never a false status above the page.
  if (loading || error) return null;

  const weekStartStr = toLocalDateStr(getWeekStart(new Date()));
  const submittedThisWeek = checkIns.filter((c) => c.date >= weekStartStr).length;

  if (submittedThisWeek > 0) {
    return (
      <VerdictLine kicker="צ׳ק-אין שבועי" className="mb-6">
        שלחתם השבוע <VerdictNumber value={submittedThisWeek} zone="good" />{' '}
        {submittedThisWeek === 1 ? 'צ׳ק-אין' : 'צ׳ק-אינים'} אל <bdi>{coachName}</bdi>. אפשר להוסיף
        עוד עדכון בכל רגע.
      </VerdictLine>
    );
  }

  if (checkIns.length > 0) {
    return (
      <VerdictLine kicker="צ׳ק-אין שבועי" className="mb-6">
        עדיין לא שלחתם צ׳ק-אין השבוע. עדכנו את <bdi>{coachName}</bdi> כדי שהמעקב יישאר מדויק.
      </VerdictLine>
    );
  }

  return (
    <VerdictLine kicker="צ׳ק-אין שבועי" className="mb-6">
      טרם שלחתם צ׳ק-אין. הצ׳ק-אין הראשון נותן ל<bdi>{coachName}</bdi> תמונת מצב להתאמת התוכנית.
    </VerdictLine>
  );
}

const MAX_CHECKIN_PHOTOS = 4;

interface StagedPhoto {
  file: File;
  url: string;
}

function RatingSelector({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number) => void;
}) {
  const labelId = useId();
  return (
    <div className="mb-3">
      <span
        id={labelId}
        className="block mb-2"
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--fs-muted)',
        }}
      >
        {label}
      </span>
      <div className="flex gap-2" role="group" aria-labelledby={labelId}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => onChange(n)}
            aria-label={`${label} ${n} מתוך 5`}
            aria-pressed={value === n}
            className={`flex-1 kinetic-number tabular-nums active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-0 ${value === n ? '' : '[@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'}`}
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 'var(--radius-md)',
              background: value === n ? 'var(--nav-pill-bg)' : 'var(--fs-bg)',
              color: value === n ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
              border:
                value === n ? '2px solid var(--fs-accent)' : '1px solid var(--color-border-strong)',
              fontFamily: 'var(--font-mono)',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <span dir="ltr">{n}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function CheckInForm({ onSaved }: { onSaved: () => void }) {
  const [weight, setWeight] = useState('');
  const [mood, setMood] = useState<number | null>(null);
  const [energy, setEnergy] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  // If a check-in row saved but photo upload failed, retain its id so retrying
  // with only the retained photos attaches them to the same check-in.
  const [retryCheckInId, setRetryCheckInId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef(photos);
  useLayoutEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  useEffect(() => {
    return () => {
      for (const p of photosRef.current) URL.revokeObjectURL(p.url);
    };
  }, []);

  const hasTextFields =
    weight.trim().length > 0 || mood !== null || energy !== null || notes.trim().length > 0;
  const hasAnyValue = hasTextFields || photos.length > 0;

  const addFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setPhotoError(null);
    const incoming = Array.from(fileList);
    const room = MAX_CHECKIN_PHOTOS - photos.length;
    if (room <= 0) {
      setPhotoError(`אפשר לצרף עד ${MAX_CHECKIN_PHOTOS} תמונות`);
      return;
    }
    const accepted = incoming.slice(0, room).map((file) => ({
      file,
      url: URL.createObjectURL(file),
    }));
    if (incoming.length > room) setPhotoError(`אפשר לצרף עד ${MAX_CHECKIN_PHOTOS} תמונות`);
    setPhotos((prev) => [...prev, ...accepted]);
  };

  const removePhoto = (index: number) => {
    const target = photos[index];
    if (target) URL.revokeObjectURL(target.url);
    setPhotos((prev) => {
      const next = prev.filter((_, i) => i !== index);
      if (next.length === 0) setRetryCheckInId(null);
      return next;
    });
    setPhotoError(null);
  };

  const submit = async () => {
    if (!hasAnyValue || busy) return;
    setBusy(true);
    setPhotoError(null);

    let checkInId: string | null = !hasTextFields && retryCheckInId ? retryCheckInId : null;
    if (!checkInId) {
      const { error, id } = await submitCheckIn({
        weight: weight ? Number(weight) : null,
        mood,
        energy,
        notes,
      });
      if (error) {
        setBusy(false);
        showToast('שמירת הצ׳ק-אין נכשלה', 'error');
        return;
      }
      checkInId = id;
    }

    let uploadErrorMsg: string | null = null;
    if (checkInId && photos.length > 0) {
      const { refs, errors } = await uploadCheckInPhotos(
        checkInId,
        photos.map((p) => p.file)
      );
      if (refs.length > 0) {
        const { error: linkErr } = await updateCheckInPhotos(checkInId, refs);
        if (linkErr) uploadErrorMsg = 'שמירת התמונות נכשלה. אפשר לנסות שוב.';
      }
      if (!uploadErrorMsg && errors.length > 0) {
        uploadErrorMsg = 'חלק מהתמונות לא הועלו. אפשר לנסות שוב.';
      }
    }

    setBusy(false);
    setWeight('');
    setMood(null);
    setEnergy(null);
    setNotes('');

    if (uploadErrorMsg) {
      // Retain staged photos and surface the error so the user can retry.
      setPhotoError(uploadErrorMsg);
      setRetryCheckInId(checkInId);
      showToast('הצ׳ק-אין נשמר, אך העלאת חלק מהתמונות נכשלה', 'error');
      onSaved();
      return;
    }

    for (const p of photos) URL.revokeObjectURL(p.url);
    setPhotos([]);
    setPhotoError(null);
    setRetryCheckInId(null);
    showToast('הצ׳ק-אין נשמר', 'success');
    onSaved();
  };

  return (
    <Section title="צ׳ק-אין שבועי">
      <div
        className="rounded-[var(--radius-2xl)] p-4 sm:p-5"
        style={{
          background: 'var(--fs-surface)',
          border: '1px solid var(--color-border)',
          boxShadow: 'var(--shadow-card)',
        }}
      >
        <div className="mb-3">
          <Input
            label="משקל"
            type="number"
            inputMode="decimal"
            value={weight}
            onChange={(e) => {
              setWeight(e.target.value);
              if (retryCheckInId) setRetryCheckInId(null);
            }}
            placeholder="0.0"
            aria-label="משקל"
            unit="ק״ג"
          />
        </div>
        <RatingSelector
          label="מצב רוח"
          value={mood}
          onChange={(v) => {
            setMood(v);
            if (retryCheckInId) setRetryCheckInId(null);
          }}
        />
        <RatingSelector
          label="אנרגיה"
          value={energy}
          onChange={(v) => {
            setEnergy(v);
            if (retryCheckInId) setRetryCheckInId(null);
          }}
        />
        <div className="mb-3">
          <Textarea
            label="הערות"
            value={notes}
            onChange={(e) => {
              setNotes(e.target.value);
              if (retryCheckInId) setRetryCheckInId(null);
            }}
            rows={2}
            placeholder="איך עבר השבוע?"
            aria-label="הערות צ׳ק-אין"
          />
        </div>

        <div className="mb-4">
          <span
            className="block mb-2"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              fontWeight: 600,
              color: 'var(--fs-muted)',
            }}
          >
            תמונות התקדמות
          </span>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            aria-label="הוספת תמונות התקדמות"
            onChange={(e) => {
              addFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {photos.length > 0 && (
            <div className="grid grid-cols-4 gap-2 mb-2">
              {photos.map((p, i) => (
                <div
                  key={p.url}
                  className="relative overflow-hidden"
                  style={{
                    aspectRatio: '1 / 1',
                    background: 'var(--fs-surface-2)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)',
                  }}
                >
                  <img
                    src={p.url}
                    alt={`תמונת התקדמות ${i + 1}`}
                    className="w-full h-full"
                    style={{ objectFit: 'cover' }}
                  />
                  <button
                    type="button"
                    onClick={() => removePhoto(i)}
                    aria-label={`הסרת תמונה ${i + 1}`}
                    className="absolute active:scale-[0.95] motion-reduce:active:scale-100 transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                    style={{
                      top: 0,
                      insetInlineEnd: 0,
                      width: 44,
                      height: 44,
                      display: 'flex',
                      alignItems: 'flex-start',
                      justifyContent: 'flex-end',
                      padding: 4,
                      background: 'transparent',
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      aria-hidden="true"
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 9999,
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        background: 'var(--color-scrim)',
                        border: '1px solid var(--color-border)',
                        color: '#ffffff',
                      }}
                    >
                      <X size={14} aria-hidden="true" />
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {photos.length < MAX_CHECKIN_PHOTOS && (
            <Button
              variant="secondary"
              fullWidth
              icon={<ImagePlus size={16} aria-hidden="true" />}
              onClick={() => fileInputRef.current?.click()}
              style={{ minHeight: 44 }}
            >
              הוספת תמונות התקדמות
            </Button>
          )}

          {photoError && (
            <p
              role="alert"
              className="mt-2"
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 12,
                fontWeight: 600,
                color: 'var(--color-error-fg)',
              }}
            >
              {photoError}
            </p>
          )}

          <p
            className="mt-2"
            style={{
              fontFamily: 'var(--font-body)',
              fontSize: 12,
              color: 'var(--fs-muted)',
              lineHeight: 1.5,
            }}
          >
            התמונות פרטיות — רק המאמן שלכם יכול לצפות בהן. אפשר לצרף עד{' '}
            <span dir="ltr">{MAX_CHECKIN_PHOTOS}</span> תמונות.
          </p>
        </div>

        <Button
          variant="primary"
          fullWidth
          isLoading={busy}
          disabled={!hasAnyValue || busy}
          onClick={submit}
          style={{ minHeight: 48 }}
        >
          {retryCheckInId && !hasTextFields ? 'נסו שוב להעלות תמונות' : 'שמירת צ׳ק-אין'}
        </Button>
      </div>
    </Section>
  );
}
