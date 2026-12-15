// AskConversationLog — multi-turn conversation log and streaming status for ExerciseAskPanel.

import { Square } from 'lucide-react';
import { AiAnswerFooter } from '../../ai/AiAnswerFooter';
import { TutorialSectionTitle } from './TutorialSectionTitle';
import { TUTORIAL_CARD_STYLE, type TutorialTurn } from './tutorialTypes';

interface AskConversationLogProps {
  exerciseName: string;
  turns: readonly TutorialTurn[];
  pendingQuestion: string | null;
  asking: boolean;
  streamingText: string;
  onStop: () => void;
}

const userBubbleClass =
  'm-0 max-w-[90%] justify-self-end px-3.5 py-2.5 text-sm leading-[1.55] whitespace-pre-wrap';

const userBubbleStyle = {
  borderRadius: 'var(--radius-xl)',
  borderEndEndRadius: 'var(--radius-sm)',
  background: 'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
  color: 'var(--fs-ink)',
  fontFamily: 'var(--font-body)',
} as const;

export function AskConversationLog({
  exerciseName,
  turns,
  pendingQuestion,
  asking,
  streamingText,
  onStop,
}: AskConversationLogProps) {
  if (turns.length === 0 && !pendingQuestion) return null;

  return (
    <div role="log" aria-label="השיחה על התרגיל" className="grid gap-2.5 mb-3.5">
      {turns.map((turn, idx) =>
        turn.role === 'user' ? (
          <p key={turn.id} dir="auto" className={userBubbleClass} style={userBubbleStyle}>
            <span className="sr-only">אתם: </span>
            {turn.content}
          </p>
        ) : (
          <div key={turn.id} style={TUTORIAL_CARD_STYLE}>
            <TutorialSectionTitle>תשובת המאמן</TutorialSectionTitle>
            <p
              dir="auto"
              className="m-0 text-[15px] leading-[1.65] whitespace-pre-wrap"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
            >
              {turn.content}
            </p>
            <AiAnswerFooter
              key={`${turns[idx - 1]?.content ?? ''}|${turn.content}`}
              surface="exercise_qa"
              subject={exerciseName}
              question={turns[idx - 1]?.content ?? ''}
              answer={turn.content}
            />
          </div>
        )
      )}

      {pendingQuestion && (
        <p dir="auto" className={userBubbleClass} style={userBubbleStyle}>
          <span className="sr-only">אתם: </span>
          {pendingQuestion}
        </p>
      )}

      {asking && (
        <output className="grid gap-2.5" style={TUTORIAL_CARD_STYLE}>
          <TutorialSectionTitle>תשובת המאמן</TutorialSectionTitle>
          {streamingText ? (
            <p
              dir="auto"
              className="m-0 text-[15px] leading-[1.65] whitespace-pre-wrap"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-ink)' }}
            >
              {streamingText}
            </p>
          ) : (
            <p
              className="m-0 text-sm"
              style={{ fontFamily: 'var(--font-body)', color: 'var(--fs-muted)' }}
            >
              המאמן מנסח תשובה…
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onStop}
              className="inline-flex items-center gap-1.5 min-h-11 px-3.5 rounded-full text-[13px] font-semibold cursor-pointer focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
              style={{
                border: '1px solid var(--fs-edge)',
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-ink)',
                fontFamily: 'var(--font-body)',
              }}
            >
              <Square size={13} aria-hidden="true" />
              עצירה
            </button>
          </div>
        </output>
      )}
    </div>
  );
}
