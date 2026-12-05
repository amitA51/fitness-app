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
          fontFamily: 'var(--font-mono)',
          fontSize: 10,
          letterSpacing: '-0.01em',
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
            className="flex-1 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)] focus-visible:ring-offset-0"
            style={{
              minWidth: 44,
              minHeight: 44,
              background: value === n ? 'var(--fs-primary)' : 'var(--fs-surface)',
              color: value === n ? 'var(--fs-accent)' : 'var(--fs-muted)',
              border: '1px solid var(--fs-surface-2)',
              fontFamily: 'var(--font-mono)',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {n}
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
    setPhotos((prev) => prev.filter((_, i) => i !== index));
    setPhotoError(null);
  };

  const submit = async () => {
    setBusy(true);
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

    if (id && photos.length > 0) {
      const { refs, errors } = await uploadCheckInPhotos(
        id,
        photos.map((p) => p.file)
      );
      if (refs.length > 0) {
        const { error: linkErr } = await updateCheckInPhotos(id, refs);
        if (linkErr) setPhotoError('שמירת התמונות נכשלה');
      }
      if (errors.length > 0) setPhotoError('חלק מהתמונות לא הועלו');
    }

    setBusy(false);
    for (const p of photos) URL.revokeObjectURL(p.url);
    setWeight('');
    setMood(null);
    setEnergy(null);
    setNotes('');
    setPhotos([]);
    setPhotoError(null);
    showToast('הצ׳ק-אין נשמר', 'success');
    onSaved();
  };

  return (
    <Section title="צ׳ק-אין שבועי">
      <div className="mb-3">
        <Input
          label="משקל"
          type="number"
          inputMode="decimal"
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          placeholder="0.0"
          aria-label="משקל"
          unit='ק"ג'
        />
      </div>
      <RatingSelector label="מצב רוח" value={mood} onChange={setMood} />
      <RatingSelector label="אנרגיה" value={energy} onChange={setEnergy} />
      <div className="mb-3">
        <Textarea
          label="הערות"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={2}
          placeholder="איך עבר השבוע?"
          aria-label="הערות צ׳ק-אין"
        />
      </div>

      <div className="mb-4">
        <span
          className="block mb-2"
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: 10,
            letterSpacing: '-0.01em',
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
          capture="environment"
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
                className="relative"
                style={{
                  aspectRatio: '1 / 1',
                  background: 'var(--fs-surface-2)',
                  border: '1px solid var(--fs-surface-2)',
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
                  className="absolute active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fs-accent)]"
                  style={{
                    top: 2,
                    insetInlineEnd: 2,
                    width: 28,
                    height: 28,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: 'var(--fs-primary)',
                    color: 'var(--color-ink-on-dark)',
                    border: 'none',
                    cursor: 'pointer',
                  }}
                >
                  <X size={14} aria-hidden="true" />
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
              fontFamily: 'var(--font-mono)',
              fontSize: 11,
              letterSpacing: '-0.01em',
              color: 'var(--fs-warn)',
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

      <Button variant="primary" fullWidth isLoading={busy} onClick={submit}>
        שמירת צ׳ק-אין
      </Button>
    </Section>
  );
}
