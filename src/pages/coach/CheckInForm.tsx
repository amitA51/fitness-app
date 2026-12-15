// ============================================================================
// Trainee Weekly Check-In Form & Status Lead (extracted from MyCoach.tsx)
// ============================================================================

import { ImagePlus, X } from 'lucide-react';
import { useEffect, useId, useReducer, useRef } from 'react';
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
} from '../../services/coach/checkInService';
import { getWeekStart, toLocalDateStr } from '../../utils/dateUtils';
import { Section } from './_shared';
import { useAsyncData } from './useAsyncData';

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
  } = useAsyncData(() => listCheckIns(userId), [], [userId], refreshKey);

  // Silent until we have real data — additive, never a false status above the page.
  if (loading || error) return null;

  const weekStartStr = toLocalDateStr(getWeekStart(new Date()));
  let submittedThisWeek = 0;
  for (const c of checkIns) {
    if (c.date >= weekStartStr) submittedThisWeek += 1;
  }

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
const RATING_VALUES = [1, 2, 3, 4, 5] as const;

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
        className="block mb-2 font-body text-xs font-semibold text-[var(--fs-muted)]"
      >
        {label}
      </span>
      <fieldset aria-labelledby={labelId} className="flex gap-2 border-0 p-0 m-0">
        {RATING_VALUES.map((n) => {
          const active = value === n;
          return (
            <button
              key={n}
              type="button"
              onClick={() => onChange(n)}
              aria-label={`${label} ${n} מתוך 5`}
              aria-pressed={active}
              className={`focus-ring flex-1 min-w-[44px] min-h-[44px] rounded-[var(--radius-md)] font-mono font-bold cursor-pointer kinetic-number tabular-nums active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 ${
                active
                  ? 'bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] border-2 border-[var(--fs-accent)]'
                  : 'bg-[var(--fs-bg)] text-[var(--fs-ink)] border border-[var(--color-border-strong)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
              }`}
            >
              <span dir="ltr">{n}</span>
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}

function CheckInPhotoPicker({
  photos,
  photoError,
  onAddFiles,
  onRemovePhoto,
}: {
  photos: StagedPhoto[];
  photoError: string | null;
  onAddFiles: (files: FileList | null) => void;
  onRemovePhoto: (index: number) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="mb-4">
      <span className="block mb-2 font-body text-xs font-semibold text-[var(--fs-muted)]">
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
          onAddFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {photos.length > 0 && (
        <div className="grid grid-cols-4 gap-2 mb-2">
          {photos.map((p, i) => (
            <div
              key={p.url}
              className="relative aspect-square overflow-hidden bg-[var(--fs-surface-2)] border border-[var(--color-border)] rounded-[var(--radius-md)]"
            >
              <img
                src={p.url}
                alt={`תמונת התקדמות ${i + 1}`}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => onRemovePhoto(i)}
                aria-label={`הסרת תמונה ${i + 1}`}
                className="focus-ring absolute top-0 end-0 size-11 flex items-start justify-end p-1 bg-transparent border-0 cursor-pointer active:scale-[0.95] motion-reduce:active:scale-100 transition-transform duration-150"
              >
                <span
                  aria-hidden="true"
                  className="size-6 rounded-full inline-flex items-center justify-center bg-[var(--color-scrim)] border border-[var(--color-border)] text-white"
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
          type="button"
          variant="secondary"
          fullWidth
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px]"
        >
          <ImagePlus size={16} aria-hidden="true" />
          הוספת תמונות התקדמות
        </Button>
      )}

      {photoError && (
        <p
          role="alert"
          className="mt-2 mb-0 font-body text-xs font-semibold text-[var(--color-error-fg)]"
        >
          {photoError}
        </p>
      )}

      <p className="mt-2 mb-0 font-body text-xs text-[var(--fs-muted)] leading-[1.5]">
        התמונות פרטיות, ורק המאמן שלכם יכול לצפות בהן. אפשר לצרף עד{' '}
        <span dir="ltr">{MAX_CHECKIN_PHOTOS}</span> תמונות.
      </p>
    </div>
  );
}

interface CheckInFormState {
  weight: string;
  mood: number | null;
  energy: number | null;
  notes: string;
  photos: StagedPhoto[];
  photoError: string | null;
  retryCheckInId: string | null;
  busy: boolean;
}

const INITIAL_CHECKIN_STATE: CheckInFormState = {
  weight: '',
  mood: null,
  energy: null,
  notes: '',
  photos: [],
  photoError: null,
  retryCheckInId: null,
  busy: false,
};

type CheckInAction =
  | { type: 'setWeight'; value: string }
  | { type: 'setMood'; value: number }
  | { type: 'setEnergy'; value: number }
  | { type: 'setNotes'; value: string }
  | { type: 'addPhotos'; accepted: StagedPhoto[]; error: string | null }
  | { type: 'removePhoto'; index: number }
  | { type: 'setPhotoError'; value: string | null }
  | { type: 'submitStart' }
  | { type: 'submitFailed' }
  | { type: 'photoRetry'; checkInId: string | null; error: string }
  | { type: 'resetAll' };

function checkInReducer(state: CheckInFormState, action: CheckInAction): CheckInFormState {
  switch (action.type) {
    case 'setWeight':
      return { ...state, weight: action.value, retryCheckInId: null };
    case 'setMood':
      return { ...state, mood: action.value, retryCheckInId: null };
    case 'setEnergy':
      return { ...state, energy: action.value, retryCheckInId: null };
    case 'setNotes':
      return { ...state, notes: action.value, retryCheckInId: null };
    case 'addPhotos':
      return {
        ...state,
        photos: [...state.photos, ...action.accepted],
        photoError: action.error,
      };
    case 'removePhoto': {
      const next = state.photos.filter((_, i) => i !== action.index);
      return {
        ...state,
        photos: next,
        retryCheckInId: next.length === 0 ? null : state.retryCheckInId,
        photoError: null,
      };
    }
    case 'setPhotoError':
      return { ...state, photoError: action.value };
    case 'submitStart':
      return { ...state, busy: true, photoError: null };
    case 'submitFailed':
      return { ...state, busy: false };
    case 'photoRetry':
      return {
        ...state,
        busy: false,
        weight: '',
        mood: null,
        energy: null,
        notes: '',
        photoError: action.error,
        retryCheckInId: action.checkInId,
      };
    case 'resetAll':
      return INITIAL_CHECKIN_STATE;
  }
}

export function CheckInForm({ onSaved }: { onSaved: () => void }) {
  const [form, dispatch] = useReducer(checkInReducer, INITIAL_CHECKIN_STATE);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const tracked = objectUrlsRef.current;
    return () => {
      for (const url of tracked) URL.revokeObjectURL(url);
      tracked.clear();
    };
  }, []);

  const hasTextFields =
    form.weight.trim().length > 0 ||
    form.mood !== null ||
    form.energy !== null ||
    form.notes.trim().length > 0;
  const hasAnyValue = hasTextFields || form.photos.length > 0;

  const addFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    const room = MAX_CHECKIN_PHOTOS - form.photos.length;
    if (room <= 0) {
      dispatch({ type: 'setPhotoError', value: `אפשר לצרף עד ${MAX_CHECKIN_PHOTOS} תמונות` });
      return;
    }
    const accepted = incoming.slice(0, room).map((file) => {
      const url = URL.createObjectURL(file);
      objectUrlsRef.current.add(url);
      return { file, url };
    });
    const error = incoming.length > room ? `אפשר לצרף עד ${MAX_CHECKIN_PHOTOS} תמונות` : null;
    dispatch({ type: 'addPhotos', accepted, error });
  };

  const removePhoto = (index: number) => {
    const target = form.photos[index];
    if (target) {
      URL.revokeObjectURL(target.url);
      objectUrlsRef.current.delete(target.url);
    }
    dispatch({ type: 'removePhoto', index });
  };

  const submit = async () => {
    if (!hasAnyValue || form.busy) return;
    dispatch({ type: 'submitStart' });

    let checkInId: string | null =
      !hasTextFields && form.retryCheckInId ? form.retryCheckInId : null;
    if (!checkInId) {
      const { error, id } = await submitCheckIn({
        weight: form.weight ? Number(form.weight) : null,
        mood: form.mood,
        energy: form.energy,
        notes: form.notes,
      });
      if (error) {
        dispatch({ type: 'submitFailed' });
        showToast('שמירת הצ׳ק-אין נכשלה', 'error');
        return;
      }
      checkInId = id;
    }

    let uploadErrorMsg: string | null = null;
    if (checkInId && form.photos.length > 0) {
      const { refs, errors } = await uploadCheckInPhotos(
        checkInId,
        form.photos.map((p) => p.file)
      );
      if (refs.length > 0) {
        const { error: linkErr } = await updateCheckInPhotos(checkInId, refs);
        if (linkErr) uploadErrorMsg = 'שמירת התמונות נכשלה. אפשר לנסות שוב.';
      }
      if (!uploadErrorMsg && errors.length > 0) {
        uploadErrorMsg = 'חלק מהתמונות לא הועלו. אפשר לנסות שוב.';
      }
    }

    if (uploadErrorMsg) {
      dispatch({ type: 'photoRetry', checkInId, error: uploadErrorMsg });
      showToast('הצ׳ק-אין נשמר, אך העלאת חלק מהתמונות נכשלה', 'error');
      onSaved();
      return;
    }

    for (const p of form.photos) {
      URL.revokeObjectURL(p.url);
      objectUrlsRef.current.delete(p.url);
    }
    dispatch({ type: 'resetAll' });
    showToast('הצ׳ק-אין נשמר', 'success');
    onSaved();
  };

  return (
    <Section title="צ׳ק-אין שבועי">
      <div className="rounded-[var(--radius-2xl)] p-4 sm:p-5 bg-[var(--fs-surface)] border border-[var(--color-border)] shadow-[var(--shadow-card)]">
        <div className="mb-3">
          <Input
            label="משקל"
            type="number"
            inputMode="decimal"
            dir="ltr"
            value={form.weight}
            onChange={(e) => dispatch({ type: 'setWeight', value: e.target.value })}
            placeholder="0.0"
            aria-label="משקל"
            unit="ק״ג"
          />
        </div>
        <RatingSelector
          label="מצב רוח"
          value={form.mood}
          onChange={(v) => dispatch({ type: 'setMood', value: v })}
        />
        <RatingSelector
          label="אנרגיה"
          value={form.energy}
          onChange={(v) => dispatch({ type: 'setEnergy', value: v })}
        />
        <div className="mb-3">
          <Textarea
            label="הערות"
            value={form.notes}
            onChange={(e) => dispatch({ type: 'setNotes', value: e.target.value })}
            rows={2}
            placeholder="איך עבר השבוע?"
            aria-label="הערות צ׳ק-אין"
          />
        </div>

        <CheckInPhotoPicker
          photos={form.photos}
          photoError={form.photoError}
          onAddFiles={addFiles}
          onRemovePhoto={removePhoto}
        />

        <Button
          type="button"
          variant="primary"
          fullWidth
          isLoading={form.busy}
          disabled={!hasAnyValue || form.busy}
          onClick={submit}
          className="min-h-[48px]"
        >
          {form.retryCheckInId && !hasTextFields ? 'נסו שוב להעלות תמונות' : 'שמירת צ׳ק-אין'}
        </Button>
      </div>
    </Section>
  );
}
