import { hasAiShareConsent } from '../../../services/ai/aiConsent';
import type { CoachTurn } from '../../../services/ai/runningCoach';
import { COACH_CHAT_KEY, readCoachChat } from './useCoachChat';

export const QUESTION_MAX_CHARS = 600;
export const KEEP_TURNS = 10;
export const HISTORY_TURNS = 8;

export const RUNNING_COACH_RULES = [
  'אתה מאמן הריצה של המשתמש. ענה בעברית, בגוף שני רבים, קצר ומעשי (עד 8 שורות), בלי הקדמות.',
  'עקרונות: רוב זמן הריצה קל (מבחן הדיבור, עד ~80% מהדופק המקסימלי); אימון קשה אחד-שניים בשבוע, 48 שעות ביניהם;',
  'הריצה הארוכה לא יותר מ-10% מעל הארוכה של החודש האחרון ועד שעתיים וחצי; טמפו ≈ קצב 5 ק״מ ועוד 16 שניות לק״מ;',
  'לפני מרוץ מורידים 40 עד 60% מהנפח ושומרים עצימות; בחום רצים לפי תחושה ודופק ושותים לפי צמא; אין צורך לשנות סוג נחיתה;',
  'קצב צעדים: אין 180 אוניברסלי — תוספת של 5 עד 10% רק למי שפוסע רחוק מדי. מתחילים: ריצה-הליכה, בלי אימונים מהירים עד חצי שעה רצופה 3 פעמים בשבוע.',
  'בטיחות: אל תאבחן. כאב נקודתי בעצם, כאב במנוחה או בלילה, צליעה, כאב בחזה או סחרחורת — הורה לעצור ולפנות לאיש מקצוע.',
  'השתמש רק במספרים שבנתונים. כשאין נתון — אמור זאת ותן כלל אצבע. אל תסתור את ההמלצה לריצה הבאה בלי להסביר למה.',
  'כתוב טווחים במילים ("6:30 עד 7:10", "3 עד 5 דקות") ולא עם מקף, כדי שיוצגו נכון בעברית.',
].join('\n');

export const cleanQuestion = (q: string) =>
  q
    // biome-ignore lint/suspicious/noControlCharactersInRegex: strip control characters from user text
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, QUESTION_MAX_CHARS);

export function writeCoachChat(turns: readonly CoachTurn[]): void {
  try {
    if (turns.length) {
      sessionStorage.setItem(COACH_CHAT_KEY, JSON.stringify(turns.slice(-KEEP_TURNS)));
    } else {
      sessionStorage.removeItem(COACH_CHAT_KEY);
    }
  } catch {
    // Storage blocked: the chat lives only while the screen is open.
  }
}

export function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) return true;
  if (error instanceof Error && error.name === 'AbortError') return true;
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === 'cancelled'
  ) {
    return true;
  }
  return false;
}

export interface CoachChatState {
  turns: CoachTurn[];
  pending: string | null;
  asking: boolean;
  streamingText: string;
  error: string | null;
  text: string;
  consent: boolean;
}

export type CoachChatAction =
  | { type: 'SET_TEXT'; value: string }
  | { type: 'GRANT_CONSENT' }
  | { type: 'ASK_START'; question: string }
  | { type: 'STREAM_UPDATE'; value: string }
  | { type: 'ASK_SUCCESS'; question: string; answer: string }
  | { type: 'ASK_ABORTED'; question: string; partial: string }
  | { type: 'ASK_ERROR'; message: string }
  | { type: 'ASK_DONE' }
  | { type: 'CLEAR' };

export function createInitialChatState(): CoachChatState {
  return {
    turns: readCoachChat(),
    pending: null,
    asking: false,
    streamingText: '',
    error: null,
    text: '',
    consent: hasAiShareConsent('running'),
  };
}

export function coachChatReducer(state: CoachChatState, action: CoachChatAction): CoachChatState {
  switch (action.type) {
    case 'SET_TEXT':
      return { ...state, text: action.value };
    case 'GRANT_CONSENT':
      return { ...state, consent: true };
    case 'ASK_START':
      return {
        ...state,
        pending: action.question,
        asking: true,
        streamingText: '',
        error: null,
      };
    case 'STREAM_UPDATE':
      return { ...state, streamingText: action.value };
    case 'ASK_SUCCESS':
      return {
        ...state,
        turns: [
          ...state.turns,
          { role: 'user' as const, content: action.question },
          { role: 'assistant' as const, content: action.answer },
        ].slice(-KEEP_TURNS),
        pending: null,
        streamingText: '',
      };
    case 'ASK_ABORTED':
      return {
        ...state,
        turns: action.partial
          ? [
              ...state.turns,
              { role: 'user' as const, content: action.question },
              { role: 'assistant' as const, content: action.partial },
            ].slice(-KEEP_TURNS)
          : state.turns,
        text: action.partial ? state.text : action.question,
        pending: null,
        streamingText: '',
      };
    case 'ASK_ERROR':
      return { ...state, error: action.message };
    case 'ASK_DONE':
      return { ...state, asking: false };
    case 'CLEAR':
      return {
        ...state,
        turns: [],
        pending: null,
        streamingText: '',
        error: null,
      };
  }
}
