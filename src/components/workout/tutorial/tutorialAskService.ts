// Async grounded per-exercise Q&A runner for ExerciseAskPanel.

import type { ChatMessage } from '../../../services/ai/core';
import { MAX_TUTORIAL_TURNS, type TutorialTurn } from './tutorialTypes';

interface RequestExerciseAnswerParams {
  exerciseName: string;
  equipment?: string;
  question: string;
  history: readonly TutorialTurn[];
  signal: AbortSignal;
  onDelta: (accumulatedText: string) => void;
}

export interface ExerciseAnswerOutcome {
  answer: string;
  humanizeError: (error: unknown) => string;
}

const DEFAULT_HUMANIZE = () => 'לא הצלחנו לענות כרגע. נסו שוב.';

export async function requestExerciseAnswer({
  exerciseName,
  equipment,
  question,
  history,
  signal,
  onDelta,
}: RequestExerciseAnswerParams): Promise<{ answer: string; streamed: string }> {
  if (signal.aborted) {
    const abortErr = new Error('Cancelled');
    abortErr.name = 'AbortError';
    throw abortErr;
  }

  let streamed = '';
  let humanize: (error: unknown) => string = DEFAULT_HUMANIZE;

  try {
    const [ai, dataSvc, errMod, core] = await Promise.all([
      import('../../../services/ai'),
      import('../../../services/dataService'),
      import('../../../services/ai/errorMessages'),
      import('../../../services/ai/core'),
    ]);

    humanize = errMod.humanizeAIError;
    const sessions = await dataSvc.getWorkoutSessions(100);

    const grounding = ai.buildExerciseGrounding(
      exerciseName,
      sessions,
      equipment ? { equipment } : {}
    );
    const safeName = ai.sanitizeForPrompt(exerciseName);
    const safeQuestion = ai.sanitizeForPrompt(question, 500) || question;
    const safeGrounding = grounding ? ai.sanitizeForPrompt(grounding, 900) : '';
    const systemContent = safeGrounding
      ? `תתייחס לשאלה שמתייחסת לתרגיל: ${safeName}. נתוני המשתמש (התבסס עליהם, אל תמציא מספרים אחרים): ${safeGrounding}. ענה בעברית, בגוף שני רבים, קצר ומעשי.`
      : `תתייחס לשאלה שמתייחסת לתרגיל: ${safeName}. ענה בעברית, בגוף שני רבים, קצר ומעשי. אל תמציא מספרים ספציפיים אם אין לך נתונים.`;

    const messages: ChatMessage[] = [
      { role: 'system', content: systemContent },
      ...history.slice(-MAX_TUTORIAL_TURNS).map((t) => ({ role: t.role, content: t.content })),
      { role: 'user', content: safeQuestion },
    ];

    const fullReply = await core.streamAiChat(
      messages,
      (delta) => {
        streamed += delta;
        if (!signal.aborted) {
          onDelta(streamed);
        }
      },
      { signal, mode: 'coach' }
    );

    const answer = (fullReply || streamed).trim();
    if (!answer) {
      throw new Error('Empty exercise Q&A reply');
    }
    return { answer, streamed };
  } catch (error) {
    const wrapped = Object.assign(new Error('Exercise Q&A error'), {
      cause: error,
      streamed,
      humanizedMessage: humanize(error),
    });
    throw wrapped;
  }
}
