import { Cake, Ruler, Scale, Target, User, Users, Zap } from 'lucide-react';
import { useId } from 'react';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SettingsRow } from '../../../components/ui/SettingsRow';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { Divider } from '../components/Divider';
import { IconBox } from '../components/IconBox';
import { SavedIndicator } from '../components/SavedIndicator';
import { SettingsSelect } from '../components/SettingsSelect';
import type { ActivityLevel, Gender, UserProfile, WeightGoal } from '../types';
import { ACTIVITY_LEVEL_OPTIONS, GENDER_OPTIONS, WEIGHT_GOAL_OPTIONS } from '../types';

/**
 * Fixed-column metric input so `גיל`, `גובה`, and `משקל` align vertically with
 * zero zig-zag across variable-width Hebrew unit labels (`שנים`, `ס״מ`, `ק״ג`).
 */
function ProfileMetricInput({
  value,
  onChange,
  min,
  max,
  step,
  inputMode = 'numeric',
  placeholder,
  unit,
  label,
}: {
  value: number | '';
  onChange: (val: number | '') => void;
  min?: number;
  max?: number;
  step?: string;
  inputMode?: 'numeric' | 'decimal';
  placeholder?: string;
  unit: string;
  label: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <input
        type="number"
        inputMode={inputMode}
        pattern={inputMode === 'numeric' ? '[0-9]*' : '[0-9]*[.,]?[0-9]*'}
        step={step}
        dir="ltr"
        enterKeyHint="done"
        aria-label={`${label} (${unit})`}
        min={min}
        max={max}
        value={value}
        onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))}
        placeholder={placeholder}
        className="focus-ring kinetic-number"
        style={{
          width: '84px',
          minHeight: '44px',
          paddingBlock: '6px',
          paddingInline: '10px',
          textAlign: 'center',
          fontFamily: 'var(--font-mono)',
          fontSize: '14px',
          fontWeight: 600,
          backgroundColor: 'var(--fs-surface)',
          border: '1px solid var(--color-border-strong)',
          borderRadius: 12,
          color: 'var(--fs-ink)',
        }}
      />
      <span
        aria-hidden="true"
        style={{
          width: '36px',
          flexShrink: 0,
          textAlign: 'start',
          fontFamily: 'var(--font-body)',
          fontSize: '12.5px',
          fontWeight: 600,
          color: 'var(--fs-muted)',
        }}
      >
        {unit}
      </span>
    </div>
  );
}

interface Props {
  profile: UserProfile;
  /** Debounced autosave — for free-text / number fields. */
  updateProfile: (p: UserProfile) => void;
  /** Immediate autosave — for discrete choices (selects). */
  commitProfile: (p: UserProfile) => void;
  profileSaved: boolean;
}

export function ProfileSection({ profile, updateProfile, commitProfile, profileSaved }: Props) {
  const nameInputId = useId();
  return (
    <div className="mb-5">
      {/* "פרטים אישיים" (private metrics), distinct from the public-facing
          "פרופיל ציבורי" editor below — the two used to both read "פרופיל" with
          their own avatars, reading as a duplicate. The editable avatar now
          lives only in the public editor; this card is metrics-only. */}
      <SectionLabel trailing={<SavedIndicator saved={profileSaved} />}>פרטים אישיים</SectionLabel>

      <SettingsCard>
        {/* Name */}
        <div className="flex flex-col">
          <div className="flex items-center gap-3 ps-4 pe-4 py-3.5 min-h-[52px]">
            <IconBox>
              <User size={15} aria-hidden="true" />
            </IconBox>
            <label
              htmlFor={nameInputId}
              className="flex-1"
              style={{
                fontFamily: 'var(--font-hebrew)',
                fontSize: '15px',
                fontWeight: 500,
                color: 'var(--fs-ink)',
                cursor: 'pointer',
              }}
            >
              שם
            </label>
            <input
              id={nameInputId}
              type="text"
              dir="auto"
              value={profile.name}
              onChange={(e) => updateProfile({ ...profile, name: e.target.value })}
              placeholder="הזינו שם…"
              className="focus-ring"
              style={{
                width: '144px',
                minHeight: '44px',
                padding: '6px 10px',
                fontSize: '14px',
                backgroundColor: 'var(--fs-surface)',
                border: '1px solid var(--color-border-strong)',
                borderRadius: 12,
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-hebrew)',
                textAlign: 'start',
              }}
            />
          </div>
          <Divider />
        </div>

        {/* Age — Lucide icon like every other row (the old "גיל" text badge
            duplicated the label). */}
        <SettingsRow icon={<Cake size={15} aria-hidden="true" />} label="גיל" divider={true}>
          <ProfileMetricInput
            value={profile.age}
            onChange={(v) => updateProfile({ ...profile, age: v })}
            min={10}
            max={100}
            placeholder="—"
            label="גיל"
            unit="שנים"
          />
        </SettingsRow>

        {/* Height — Lucide icon; the old "גב'" text badge read like "גברת". */}
        <SettingsRow icon={<Ruler size={15} aria-hidden="true" />} label="גובה" divider={true}>
          <ProfileMetricInput
            value={profile.height}
            onChange={(v) => updateProfile({ ...profile, height: v })}
            min={100}
            max={250}
            placeholder="—"
            label="גובה"
            unit="ס״מ"
          />
        </SettingsRow>

        {/* Weight (kg) — feeds the TDEE auto-calc in the Nutrition screen */}
        <SettingsRow
          icon={<Scale size={15} aria-hidden="true" style={{ color: 'var(--fs-accent-text)' }} />}
          label="משקל"
          divider={true}
        >
          <ProfileMetricInput
            value={profile.weight}
            onChange={(v) => updateProfile({ ...profile, weight: v })}
            min={30}
            max={300}
            step="0.1"
            inputMode="decimal"
            placeholder="—"
            label="משקל"
            unit="ק״ג"
          />
        </SettingsRow>

        {/* Gender — feeds the TDEE BMR formula */}
        <SettingsSelect<Gender>
          value={profile.gender}
          options={GENDER_OPTIONS}
          onChange={(gender) => commitProfile({ ...profile, gender })}
          label="מין"
          icon={<Users size={15} aria-hidden="true" />}
          divider={true}
        />

        {/* Weight goal */}
        <SettingsSelect<WeightGoal>
          value={profile.weightGoal}
          options={WEIGHT_GOAL_OPTIONS}
          onChange={(weightGoal) => commitProfile({ ...profile, weightGoal })}
          label="מטרת משקל"
          icon={<Target size={15} aria-hidden="true" />}
          divider={true}
        />

        {/* Activity level */}
        <SettingsSelect<ActivityLevel>
          value={profile.activityLevel}
          options={ACTIVITY_LEVEL_OPTIONS}
          onChange={(activityLevel) => commitProfile({ ...profile, activityLevel })}
          label="רמת פעילות"
          icon={<Zap size={15} aria-hidden="true" />}
          divider={false}
        />
      </SettingsCard>
    </div>
  );
}
