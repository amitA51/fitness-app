// ============================================================================
// MY COACH — AssignmentCard & MacroLine (trainee inbox card)
// ============================================================================

import { Check, Dumbbell, FileText, Megaphone, Play, Utensils } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import type { ProgramDayRef } from '../../services/coach/assignmentService';
import type { Assignment } from '../../types/coach';
import { formatDate } from './_sharedUtils';

const KIND_LABEL: Record<Assignment['kind'], string> = {
  program: 'תוכנית אימון',
  nutrition_target: 'יעד תזונה',
  note: 'המלצה',
  announcement: 'עדכון',
};

// Trailing-edge rail color, keyed by assignment kind. Reuses existing semantic
// tokens only — NEVER --fs-signal (reserved for PR/celebration) and NEVER purple.
const KIND_RAIL_CLS: Record<Assignment['kind'], string> = {
  program: 'bg-[var(--fs-accent)]',
  nutrition_target: 'bg-[var(--fs-warn)]',
  note: 'bg-[var(--fs-accent-2)]',
  announcement: 'bg-[var(--fs-muted)]',
};

const KIND_ICON_COLOR_CLS: Record<Assignment['kind'], string> = {
  program: 'text-[var(--fs-accent-text)]',
  nutrition_target: 'text-[var(--atmo-strength-text)]',
  note: 'text-[var(--fs-accent-text)]',
  announcement: 'text-[var(--fs-muted)]',
};

const TACTILE_CLS =
  'transition-[background-color,border-color,transform] duration-150 active:scale-[0.98] motion-reduce:active:scale-100';

function KindIcon({ kind }: { kind: Assignment['kind'] }) {
  switch (kind) {
    case 'program':
      return <Dumbbell size={13} aria-hidden="true" />;
    case 'nutrition_target':
      return <Utensils size={13} aria-hidden="true" />;
    case 'note':
      return <FileText size={13} aria-hidden="true" />;
    case 'announcement':
      return <Megaphone size={13} aria-hidden="true" />;
  }
}

export interface AssignmentCardProps {
  assignment: Assignment;
  /** The sending coach, shown as "מאת …"; null hides the line (one coach). */
  coachName: string | null;
  days: ProgramDayRef[];
  starting: boolean;
  acked: boolean;
  onStart: (templateId?: string) => void;
  onToggleAck: () => void;
}

export function AssignmentCard({
  assignment: a,
  coachName,
  days,
  starting,
  acked,
  onStart,
  onToggleAck,
}: AssignmentCardProps) {
  const hasMultiDays = days.length > 0;
  const isProgram = a.kind === 'program';
  const title = a.title || KIND_LABEL[a.kind];

  return (
    <article
      className={`relative border border-[var(--color-border)] rounded-[var(--radius-xl)] overflow-hidden p-4 pe-[22px] transition-[background-color,border-color] duration-150 ${
        acked
          ? 'bg-[var(--fs-surface-2)] shadow-none'
          : 'bg-[var(--fs-surface)] shadow-[var(--elevation-1)]'
      }`}
    >
      {/* Trailing-edge accent rail — inline-END edge, color-coded by kind. */}
      <span
        aria-hidden="true"
        className={`absolute end-0 top-0 bottom-0 w-1 ${KIND_RAIL_CLS[a.kind]}`}
      />

      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-1.5">
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-0.5 rounded-full border border-[var(--color-border)] text-[var(--fs-ink)] font-body ${
                acked ? 'bg-[var(--fs-surface)]' : 'bg-[var(--fs-surface-2)]'
              }`}
            >
              <span className={KIND_ICON_COLOR_CLS[a.kind]}>
                <KindIcon kind={a.kind} />
              </span>
              {KIND_LABEL[a.kind]}
            </span>

            <span
              dir="ltr"
              className="kinetic-number tabular-nums text-xs font-medium text-[var(--fs-muted)] font-body"
            >
              {formatDate(a.createdAt)}
            </span>

            {acked && (
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-[color-mix(in_srgb,var(--fs-accent)_16%,var(--fs-surface))] border border-[color-mix(in_srgb,var(--fs-accent)_34%,var(--color-border))] text-[var(--fs-accent-text)] font-body">
                טופל
              </span>
            )}
          </div>

          <div
            className={`font-body text-base font-bold leading-[1.35] text-[var(--fs-ink)] ${
              acked ? 'line-through' : ''
            }`}
          >
            <bdi>{title}</bdi>
          </div>

          {coachName !== null && (
            <div className="font-body text-[12.5px] font-medium text-[var(--fs-muted)] mt-[3px]">
              מאת <bdi>{coachName}</bdi>
            </div>
          )}

          {typeof a.payload.text === 'string' && a.payload.text.trim() !== '' && (
            <p
              dir="auto"
              className="font-body text-sm text-[var(--fs-ink)] leading-relaxed mt-2 mb-0"
            >
              {a.payload.text}
            </p>
          )}

          {a.kind === 'nutrition_target' && <MacroLine payload={a.payload} />}
        </div>

        {/* Mark-complete toggle (local acknowledgement). */}
        <button
          type="button"
          onClick={onToggleAck}
          aria-label={acked ? `ביטול הסימון "טופל" של ${title}` : `סימון "${title}" כטופל`}
          aria-pressed={acked}
          className={`focus-ring shrink-0 size-11 inline-flex items-center justify-center rounded-full cursor-pointer border-[1.5px] ${TACTILE_CLS} ${
            acked
              ? 'bg-[var(--nav-pill-bg)] text-[var(--nav-pill-text)] border-[var(--fs-accent)]'
              : 'bg-[var(--fs-surface)] text-[var(--fs-ink)] border-[var(--color-border-strong)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)]'
          }`}
        >
          <Check size={17} strokeWidth={acked ? 3 : 2.2} aria-hidden="true" />
        </button>
      </div>

      {/* Prominent Play affordance for programs. */}
      {isProgram &&
        (hasMultiDays ? (
          <div className="flex flex-col gap-2 mt-3.5">
            {days.map((day) => (
              <Button
                key={day.templateId}
                type="button"
                variant="primary"
                size="sm"
                fullWidth
                isLoading={starting}
                onClick={() => onStart(day.templateId)}
                className="min-h-[48px] justify-start gap-2"
              >
                <Play size={15} aria-hidden="true" />
                <bdi>{day.name}</bdi>
              </Button>
            ))}
          </div>
        ) : a.templateId ? (
          <Button
            type="button"
            variant="primary"
            fullWidth
            isLoading={starting}
            onClick={() => onStart()}
            className="min-h-[48px] mt-3.5 gap-2"
          >
            <Play size={16} aria-hidden="true" />
            התחילו אימון
          </Button>
        ) : null)}
    </article>
  );
}

/** Compact macro pills for nutrition_target cards (numbers stay LTR). */
function MacroLine({ payload }: { payload: Record<string, unknown> }) {
  const { calories, protein, carbs, fat } = payload;
  const items: { key: string; label: string; value: string; unit: string }[] = [];
  if (typeof calories === 'number') {
    items.push({ key: 'cal', label: 'קלוריות', value: String(calories), unit: '' });
  }
  if (typeof protein === 'number') {
    items.push({ key: 'pro', label: 'חלבון', value: String(protein), unit: 'גרם' });
  }
  if (typeof carbs === 'number') {
    items.push({ key: 'carb', label: 'פחמימות', value: String(carbs), unit: 'גרם' });
  }
  if (typeof fat === 'number') {
    items.push({ key: 'fat', label: 'שומן', value: String(fat), unit: 'גרם' });
  }

  if (items.length === 0) return null;

  return (
    <ul className="list-none p-0 m-0 flex flex-wrap gap-1.5 mt-2.5" aria-label="יעדי תזונה">
      {items.map((item) => (
        <li
          key={item.key}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs bg-[var(--fs-surface-2)] border border-[var(--color-border)] text-[var(--fs-ink)] font-body"
        >
          <span className="text-[var(--fs-muted)]">{item.label}:</span>
          <span dir="ltr" className="kinetic-number tabular-nums font-bold">
            {item.value}
          </span>
          {item.unit && <span>{item.unit}</span>}
        </li>
      ))}
    </ul>
  );
}
