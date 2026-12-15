import {
  Bot,
  ChevronLeft,
  Dumbbell,
  Footprints,
  LayoutList,
  RotateCcw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { type CSSProperties, type ReactNode, memo, useMemo } from 'react';
import { useIsRTL } from '../../hooks/useIsRTL';
import type { WorkoutTemplate } from '../../types';
import { Stagger, StaggerItem } from '../motion/Stagger';
import { Sheet } from '../ui/Sheet';
import { TACTILE_PRESS } from './surfaceStyles';

interface StartWorkoutSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Most-recently used template, when one exists — enables the "continue" option. */
  lastUsedTemplate: WorkoutTemplate | null;
  /** Repeat the last-used template. */
  onContinueLast: () => void;
  /** Open the template library to pick one. */
  onPickTemplate: () => void;
  /** Start a blank workout with no template. */
  onEmptyWorkout: () => void;
  /** Open the running / cardio screen. */
  onCardio: () => void;
  /** Open the AI / offline Smart Workout Builder sheet. */
  onSmartBuilder?: () => void;
  /** Open the AI Coach screen (`/ai-coach`). */
  onAiCoach?: () => void;
}

interface StartOptionProps {
  icon: ReactNode;
  title: ReactNode;
  subtitle: string;
  /** Optional badge above the title (e.g. "מומלץ"). */
  badge?: string;
  accent?: boolean;
  onClick: () => void;
}

const StartOption = memo(function StartOption({
  icon,
  title,
  subtitle,
  badge,
  accent = false,
  onClick,
}: StartOptionProps) {
  const isRTL = useIsRTL();
  return (
    <button
      type="button"
      onClick={onClick}
      className={`choice-row focus-ring ${TACTILE_PRESS}`}
      data-accent={accent ? 'true' : undefined}
    >
      <span
        className="choice-row-icon"
        aria-hidden="true"
        style={{
          color: accent ? 'var(--color-ink-on-accent)' : 'var(--fs-accent-text)',
        }}
      >
        {icon}
      </span>
      <span style={{ flex: 1, minWidth: 0, display: 'grid', gap: 3 }}>
        {badge && (
          <span
            style={{
              display: 'inline-flex',
              alignSelf: 'start',
              padding: accent ? '2px 8px' : 0,
              borderRadius: accent ? 'var(--radius-full)' : 0,
              background: accent
                ? 'color-mix(in srgb, var(--fs-accent) 16%, transparent)'
                : 'transparent',
              fontFamily: 'var(--font-body)',
              fontSize: 11.5,
              fontWeight: 700,
              lineHeight: 1.25,
              color: accent ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
            }}
          >
            {badge}
          </span>
        )}
        <span
          style={{
            fontFamily: 'var(--font-display)',
            fontWeight: 700,
            fontSize: 16.5,
            lineHeight: 1.2,
            color: 'var(--fs-heading)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {title}
        </span>
        <span
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 13,
            lineHeight: 1.35,
            color: 'var(--fs-muted)',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {subtitle}
        </span>
      </span>
      <ChevronLeft
        size={18}
        aria-hidden="true"
        style={{
          flexShrink: 0,
          color: accent ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
          transform: isRTL ? undefined : 'rotate(180deg)',
        }}
      />
    </button>
  );
});

const STAGGER_LIST_STYLE: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 };
const ICON_CONTINUE = <RotateCcw size={20} strokeWidth={2} aria-hidden="true" />;
const ICON_SMART_BUILDER = <Wand2 size={20} strokeWidth={2} aria-hidden="true" />;
const ICON_SPARKLES = <Sparkles size={20} strokeWidth={2} aria-hidden="true" />;
const ICON_TEMPLATES = <LayoutList size={20} strokeWidth={2} aria-hidden="true" />;
const ICON_EMPTY = <Dumbbell size={20} strokeWidth={2} aria-hidden="true" />;
const ICON_CARDIO = <Footprints size={20} strokeWidth={2} aria-hidden="true" />;
const ICON_AI_COACH = <Bot size={20} strokeWidth={2} aria-hidden="true" />;

/**
 * The single entry point for starting a workout from the dashboard.
 * First-run clarity: when there is no last-used template, "בחרו תבנית מוכנה" is the
 * accent/recommended path. Empty workout is secondary.
 */
export const StartWorkoutSheet = memo(function StartWorkoutSheet({
  isOpen,
  onClose,
  lastUsedTemplate,
  onContinueLast,
  onPickTemplate,
  onEmptyWorkout,
  onCardio,
  onSmartBuilder,
  onAiCoach,
}: StartWorkoutSheetProps) {
  const hasLast = Boolean(lastUsedTemplate);
  const lastTemplateName = lastUsedTemplate?.name ?? null;
  const continueTitle = useMemo(
    () =>
      lastTemplateName ? (
        <>
          המשך · <bdi>{lastTemplateName}</bdi>
        </>
      ) : null,
    [lastTemplateName]
  );

  return (
    <Sheet isOpen={isOpen} onClose={onClose} title="התחלת אימון">
      <p
        style={{
          fontFamily: 'var(--font-body)',
          fontSize: 14,
          lineHeight: 1.5,
          color: 'var(--fs-muted)',
          margin: '0 0 14px',
          textAlign: 'start',
        }}
      >
        {hasLast
          ? 'בחרו איך להתחיל — מומלץ להמשיך מהתבנית האחרונה.'
          : 'מומלץ לבחור תבנית מוכנה עם תרגילים. אימון ריק מתאים אם אתם יודעים בדיוק מה תרצו.'}
      </p>

      <Stagger stagger={0.04} style={STAGGER_LIST_STYLE}>
        {continueTitle && (
          <StaggerItem>
            <StartOption
              accent
              badge="מומלץ"
              icon={ICON_CONTINUE}
              title={continueTitle}
              subtitle="התבנית האחרונה שלכם"
              onClick={onContinueLast}
            />
          </StaggerItem>
        )}
        {onSmartBuilder && (
          <StaggerItem>
            <StartOption
              icon={ICON_SMART_BUILDER}
              title="בניית אימון חכם (AI)"
              subtitle="אימון מותאם לציוד, לזמן ולמוכנות השרירים שלכם"
              onClick={onSmartBuilder}
            />
          </StaggerItem>
        )}
        <StaggerItem>
          <StartOption
            accent={!hasLast}
            badge={!hasLast ? 'מומלץ למתחילים' : undefined}
            icon={hasLast ? ICON_TEMPLATES : ICON_SPARKLES}
            title="בחרו תבנית מוכנה"
            subtitle="תרגילים מוכנים מראש — פשוט להתחיל"
            onClick={onPickTemplate}
          />
        </StaggerItem>
        <StaggerItem>
          <StartOption
            icon={ICON_EMPTY}
            title="אימון ריק"
            subtitle="הוסיפו תרגילים תוך כדי — למתקדמים"
            onClick={onEmptyWorkout}
          />
        </StaggerItem>
        <StaggerItem>
          <StartOption
            icon={ICON_CARDIO}
            title="ריצה או אירובי"
            subtitle="ריצה, הליכה, רכיבה, הליכון ועוד — עם שעון ו־GPS"
            onClick={onCardio}
          />
        </StaggerItem>
        {onAiCoach && (
          <StaggerItem>
            <StartOption
              icon={ICON_AI_COACH}
              title="מאמן AI"
              subtitle="שאלו מה כדאי לאמן היום או קבלו התאמות בזמן אמת"
              onClick={onAiCoach}
            />
          </StaggerItem>
        )}
      </Stagger>
    </Sheet>
  );
});

export default StartWorkoutSheet;
