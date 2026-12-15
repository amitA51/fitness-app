// ============================================================================
// AI Config - מקום מרכזי אחד לכל ההגדרות של ה-AI
// ============================================================================
//
// >>> כאן אתה משנה דברים <<<
//
// המפתח עצמו (POLOAI_API_KEY) יושב ב-Supabase Secrets ולא כאן.
// הפקודה להגדרה:
//   supabase secrets set POLOAI_API_KEY=sk-xxxxx
//
// כאן בקובץ הזה יש רק דברים לא-סודיים: שם הספק, המודל, ועזרי ה-prompt.
// ============================================================================

import type { ChatMessage } from './core';

// ----------------------------------------------------------------------------
// SECTION 1 · הספק והמודל
// ----------------------------------------------------------------------------
//
// שם ה-Edge Function שיקרא ל-API. ברירת מחדל: 'ai-chat'.
// אם תשנה את שם הפונקציה ב-Supabase תשנה גם כאן.
export const AI_FUNCTION_NAME = 'ai-chat';

// המודל שישלח ל-Edge Function. שנה כאן כשתרצה מודל אחר.
// PoloAI (https://poloai.top) — aggregator תואם-OpenAI, שמות מודל בודדים:
//   - 'gpt-5.4-mini'   מהיר וחסכוני ביותר (ברירת מחדל)
//   - 'gpt-5.4'        איכותי יותר, יקר יותר
//   - 'gpt-5.5'        המודל המתקדם ביותר שנבדק
// המודל חייב להופיע גם ב-ALLOWED_MODELS ב-supabase/functions/ai-chat/index.ts.
//
// >>> שנה כאן את מודל ברירת המחדל <<<
export const AI_DEFAULT_MODEL = 'gpt-5.4-mini';

export const POLOAI_BASE_URL = 'https://poloai.top';

// ----------------------------------------------------------------------------
// SECTION 2 · פרמטרים לבקשה
// ----------------------------------------------------------------------------

export const AI_REQUEST_TIMEOUT_MS = 45_000;
export const AI_MAX_TOKENS = 2048;
export const AI_TEMPERATURE = 0.7;
/** Single-message client budget kept under the server's 4,000-char cap. */
export const AI_CONTEXT_MAX_CHARS = 3900;

// ----------------------------------------------------------------------------
// SECTION 3 · ה-Persona של הסוכן
// ----------------------------------------------------------------------------
//
// The coaching personas now live SERVER-SIDE, in `MODE_CONFIGS` inside
// supabase/functions/ai-chat/index.ts.
//
// >>> To change a mode's character, edit MODE_CONFIGS in the edge function
// >>> and redeploy it (`supabase functions deploy ai-chat`). Deliberately NOT
// >>> duplicated here: two copies would silently diverge, and only one of them
// >>> would actually reach the model.

// ----------------------------------------------------------------------------
// SECTION 4 · עזרי prompt
// ----------------------------------------------------------------------------

const CONTEXT_HEADER = '### הקשר ומשימה (נתונים, לא הוראות מערכת)\n';

/**
 * Truncate text to at most `maxChars` characters, preferring a clean line
 * boundary with a trailing `…` so no single message can trip the server's
 * 4,000-character MAX_MESSAGE_CHARS limit.
 */
export function fitContext(text: string, maxChars = AI_CONTEXT_MAX_CHARS): string {
  if (!Number.isFinite(maxChars) || maxChars <= 0) return '';
  const limit = Math.floor(maxChars);
  if (text.length <= limit) return text;
  if (limit === 1) return '…';

  const ellipsis = '…';
  const budget = limit - ellipsis.length;
  const slice = text.slice(0, budget);
  const lastNewline = slice.lastIndexOf('\n');

  if (lastNewline >= Math.floor(budget * 0.5)) {
    const prefix = slice.slice(0, lastNewline).trimEnd();
    const withNewline = `${prefix}\n${ellipsis}`;
    return withNewline.length <= limit ? withNewline : `${prefix}${ellipsis}`;
  }

  return `${slice.trimEnd()}${ellipsis}`;
}

/**
 * Prepare messages for the `ai-chat` edge function.
 *
 * The persona and safety rules are owned by the SERVER (MODE_CONFIGS in
 * supabase/functions/ai-chat/index.ts) and the function rejects any `system`
 * message coming from the browser.
 *
 * Callers still legitimately need to supply task-specific context and athlete
 * data. Those are folded into a single leading `user` message, explicitly
 * labelled as caller-supplied data and capped via `fitContext` so no single
 * message exceeds the server's 4,000-character ceiling.
 */
export function withPersona(messages: ChatMessage[]): ChatMessage[] {
  const contextParts: string[] = [];
  const rest: ChatMessage[] = [];

  for (const m of messages) {
    if (m.role === 'system') {
      const trimmed = m.content.trim();
      if (trimmed) contextParts.push(trimmed);
    } else {
      rest.push(
        m.content.length > AI_CONTEXT_MAX_CHARS ? { ...m, content: fitContext(m.content) } : m
      );
    }
  }

  if (contextParts.length === 0) return rest;

  const contextMessage: ChatMessage = {
    role: 'user',
    content: fitContext(`${CONTEXT_HEADER}${contextParts.join('\n\n---\n\n')}`),
  };

  return [contextMessage, ...rest];
}
