import { Square } from 'lucide-react';
import { AiAnswerFooter } from '../../../components/ai/AiAnswerFooter';
import type { CoachTurn } from '../../../services/ai/runningCoach';

interface CoachChatLogProps {
  turns: readonly CoachTurn[];
  pending: string | null;
  asking: boolean;
  streamingText: string;
  subject?: string;
  onStop: () => void;
}

export function CoachChatLog({
  turns,
  pending,
  asking,
  streamingText,
  subject,
  onStop,
}: CoachChatLogProps) {
  const seen = new Map<string, number>();

  return (
    <div className="rc-chat-log" role="log" aria-label="השיחה עם מאמן הריצה">
      {turns.map((turn, i) => {
        const base = `${turn.role}:${turn.content.slice(0, 32)}`;
        const occ = (seen.get(base) ?? 0) + 1;
        seen.set(base, occ);
        const turnKey = `${base}#${occ}`;
        return turn.role === 'user' ? (
          <p key={turnKey} className="rc-msg" data-role="user" dir="auto">
            <span className="sr-only">אתם: </span>
            {turn.content}
          </p>
        ) : (
          <div key={turnKey} className="rc-msg" data-role="assistant">
            <p className="rc-msg-text" dir="auto">
              <span className="sr-only">המאמן: </span>
              {turn.content}
            </p>
            <AiAnswerFooter
              surface="running_coach"
              subject={subject}
              question={turns[i - 1]?.content ?? ''}
              answer={turn.content}
            />
          </div>
        );
      })}
      {pending && (
        <p className="rc-msg" data-role="user" dir="auto">
          <span className="sr-only">אתם: </span>
          {pending}
        </p>
      )}
      {asking && (
        <div className="grid gap-2 justify-items-start w-full">
          {streamingText ? (
            <output className="rc-msg" data-role="assistant" aria-live="polite">
              <p className="rc-msg-text" dir="auto">
                <span className="sr-only">המאמן: </span>
                {streamingText}
                <span aria-hidden="true" className="rc-stream-cursor" />
              </p>
            </output>
          ) : (
            <output className="rc-typing">
              <span className="rc-dots" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              המאמן כותב תשובה…
            </output>
          )}
          <button type="button" onClick={onStop} className="rc-stop-btn focus-ring">
            <Square size={13} aria-hidden="true" />
            עצירה
          </button>
        </div>
      )}
    </div>
  );
}
