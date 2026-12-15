import { Camera, Loader2, UserRound } from 'lucide-react';
import type React from 'react';
import { useRef } from 'react';
import '../settings.css';

const HELPER_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  color: 'var(--fs-muted)',
  marginTop: 4,
};

const ERROR_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 12,
  color: 'var(--color-error-fg)',
  marginTop: 4,
};

export function ProfileAvatarRow({
  avatarUrl,
  initials,
  uploading,
  avatarError,
  onFileSelected,
}: {
  avatarUrl: string | null;
  initials: string;
  uploading: boolean;
  avatarError: string | null;
  onFileSelected: (file: File) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleAvatarFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // allow re-selecting the same file
    if (file) onFileSelected(file);
  };

  return (
    <div className="flex items-center justify-between gap-3 mb-5">
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt="תצוגה מקדימה של תמונת הפרופיל"
          width={64}
          height={64}
          className="size-16 rounded-full object-cover shrink-0"
          style={{ background: 'var(--fs-surface-2)' }}
        />
      ) : (
        <div
          aria-hidden="true"
          className="size-16 rounded-full shrink-0 flex items-center justify-center"
          style={{
            background: 'var(--fs-accent)',
            color: 'var(--color-ink-on-accent)',
          }}
        >
          {initials ? (
            <span
              style={{
                fontFamily: 'var(--font-display)',
                fontWeight: 700,
                fontSize: 24,
                lineHeight: 1,
              }}
            >
              {initials}
            </span>
          ) : (
            <UserRound size={28} aria-hidden="true" />
          )}
        </div>
      )}

      <div className="flex-1">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="settings-pill-btn focus-ring"
        >
          {uploading ? (
            <Loader2
              size={15}
              aria-hidden="true"
              className="animate-spin motion-reduce:animate-none"
            />
          ) : (
            <Camera size={15} aria-hidden="true" />
          )}
          {uploading ? 'מעלים…' : 'החלפת תמונה'}
        </button>
        <p style={HELPER_STYLE}>
          JPG או PNG, עד <span dir="ltr">2MB</span>.
        </p>
        {avatarError && (
          <p role="alert" style={ERROR_STYLE}>
            {avatarError}
          </p>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarFileSelect}
        aria-label="העלאת תמונת פרופיל"
        style={{ display: 'none' }}
      />
    </div>
  );
}
