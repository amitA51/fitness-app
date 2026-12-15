// WorkoutToolsSheet — secondary-action drawer for the active-workout exercise surface.
// Built on the shared <Sheet> (drag handle, focus trap, safe-area).

import { Check } from 'lucide-react';
import type React from 'react';
import { type ReactNode, memo, useMemo } from 'react';
import { useHapticFeedback } from '../../../hooks/useHapticFeedback';
import { Sheet } from '../../ui/Sheet';
import { splitExerciseName } from '../core/exerciseDisplayName';

export interface WorkoutTool {
  /** Stable key for the row. */
  id: string;
  /** Leading icon (18×18 recommended). */
  icon: ReactNode;
  /** Row title (Hebrew). */
  label: string;
  /** One-line description under the title. */
  caption?: string;
  /** Fired on tap, before the sheet closes. */
  onSelect: () => void;
  /** Accent-tinted row for a currently-active toggle (e.g. "בטל סופרסט"). */
  active?: boolean;
  /** Small accent dot on the icon (e.g. drop-set already has legs). */
  dot?: boolean;
  /** Section this row belongs to. */
  group?: string;
  /** Toggles stay put so several can be flipped in one visit. */
  keepOpen?: boolean;
  /** Reflects an on/off state via aria-pressed. */
  toggle?: boolean;
}

interface WorkoutToolsSheetProps {
  isOpen: boolean;
  onClose: () => void;
  exerciseName: string;
  tools: WorkoutTool[];
}

const toolDotStyle: React.CSSProperties = {
  position: 'absolute',
  top: 2,
  insetInlineEnd: 2,
  width: 7,
  height: 7,
  borderRadius: '50%',
  background: 'var(--fs-accent)',
  border: '1.5px solid var(--fs-surface)',
};

const WorkoutToolsSheet = memo<WorkoutToolsSheetProps>(
  ({ isOpen, onClose, exerciseName, tools }) => {
    const haptics = useHapticFeedback();
    const displayExerciseName = splitExerciseName(exerciseName).primary;

    // Group rows in first-appearance order using O(1) Map lookup.
    const sections = useMemo(() => {
      const groupMap = new Map<string, WorkoutTool[]>();
      for (const tool of tools) {
        const name = tool.group ?? '';
        const existing = groupMap.get(name);
        if (existing) {
          existing.push(tool);
        } else {
          groupMap.set(name, [tool]);
        }
      }
      return Array.from(groupMap, ([name, items]) => ({ name, items }));
    }, [tools]);

    return (
      <Sheet
        isOpen={isOpen}
        onClose={onClose}
        title="כלים"
        ariaLabel={`כלים לתרגיל ${displayExerciseName}`}
      >
        <div className="flex flex-col gap-[18px]">
          {sections.map((section) => (
            <div key={section.name || '_'} className="flex flex-col">
              {section.name && (
                <h3
                  className="mt-0 mb-2 font-semibold text-sm"
                  style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-muted)' }}
                >
                  {section.name}
                </h3>
              )}
              <div className="space-y-2">
                {section.items.map((tool) => (
                  <button
                    key={tool.id}
                    type="button"
                    aria-pressed={tool.toggle ? !!tool.active : undefined}
                    onClick={() => {
                      haptics.selection();
                      tool.onSelect();
                      if (!tool.keepOpen) onClose();
                    }}
                    className="w-full min-h-[56px] flex items-center gap-3 p-3 text-start cursor-pointer transition-ui active:scale-[0.98] motion-reduce:active:scale-100 focus-ring"
                    style={{
                      borderRadius: 'var(--radius-asymmetric)',
                      background: tool.active
                        ? 'color-mix(in srgb, var(--fs-accent) 12%, var(--fs-surface))'
                        : 'var(--fs-surface-2)',
                      border: tool.active
                        ? '1px solid color-mix(in srgb, var(--fs-accent) 40%, transparent)'
                        : '1px solid var(--color-border)',
                    }}
                  >
                    <span
                      className="relative inline-flex items-center justify-center size-7 shrink-0"
                      style={{ color: tool.active ? 'var(--fs-accent-2)' : 'var(--fs-muted)' }}
                    >
                      {tool.icon}
                      {tool.dot && <span aria-hidden="true" style={toolDotStyle} />}
                    </span>

                    <span className="flex flex-col gap-0.5 flex-1 min-w-0">
                      <span
                        className="font-bold text-sm"
                        style={{ fontFamily: 'var(--font-display)', color: 'var(--fs-ink)' }}
                      >
                        {tool.label}
                      </span>
                      {tool.caption && (
                        <span className="text-xs leading-snug" style={{ color: 'var(--fs-muted)' }}>
                          {tool.caption}
                        </span>
                      )}
                    </span>

                    {tool.toggle && tool.active && (
                      <Check
                        size={18}
                        strokeWidth={3}
                        aria-hidden="true"
                        className="shrink-0"
                        style={{ color: 'var(--fs-accent-2)' }}
                      />
                    )}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </Sheet>
    );
  }
);

WorkoutToolsSheet.displayName = 'WorkoutToolsSheet';

export default WorkoutToolsSheet;
