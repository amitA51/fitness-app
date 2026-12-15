// ============================================================================
// coachHelpers — Constants, markdown block parser, formatting & persistence
// ============================================================================

import { Camera, HeartPulse, Repeat, TrendingUp } from 'lucide-react';
import { isSupabaseConfigured } from '../../../lib/supabase';
import type { Conversation } from '../../../services/ai/chat';
import type { ChatMessage } from '../../../services/ai/core';
import { STORES, dbPut } from '../../../services/indexedDBCore';
import { queueMutation } from '../../../services/offlineQueue';
import { resolveCurrentUserOrNull } from '../../../services/supabaseAuth';
import { syncAIConversation } from '../../../services/supabaseSync';
import { syncWithRetry } from '../../../services/syncEngine';
import type { TrainingLoadRecommendation } from '../../../services/trainingLoadService';
import { generateId } from '../../../utils/id';

export const CURRENT_CONVERSATION_KEY = 'ai_current_conversation';
export const MAX_HISTORY_MESSAGES = 20;
export const QUESTION_MAX_CHARS = 1200;

export const LOAD_RECOMMENDATION_HE: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים לדחיפה',
  maintain: 'שמירה על קצב',
  deload: 'מומלץ דלואד',
  rest: 'מומלץ יום מנוחה',
};

export const WELCOME_STARTERS = [
  {
    id: 'overload',
    title: 'עומס מתקדם והעלאת משקלים',
    subtitle: 'סקירת התקדמות והמלצה להעלאה חכמה',
    prompt: 'סקור את ההתקדמות שלי במשקלים והצע איך להעלות עומס בצורה חכמה השבוע',
    icon: TrendingUp,
    atmo: 'nutrition' as const,
  },
  {
    id: 'form-check',
    title: 'ניתוח טכניקה מהמצלמה',
    subtitle: 'משוב ממוקד על בדיקות התנועה האחרונות',
    prompt: 'נתח את בדיקות הטכניקה האחרונות שלי מהמצלמה',
    icon: Camera,
    atmo: 'readiness' as const,
  },
  {
    id: 'fatigue',
    title: 'עייפות והתאוששות שבועית',
    subtitle: 'בדיקת מוכנות, שינה ועומס מצטבר',
    prompt: 'איך מצב העייפות וההתאוששות שלי השבוע, והאם כדאי להתאים את העומס?',
    icon: HeartPulse,
    atmo: 'rose' as const,
  },
  {
    id: 'swap',
    title: 'החלפת תרגיל לפי כאב או ציוד',
    subtitle: 'חלופות בטוחות שמתאימות לציוד זמין',
    prompt: 'אפשר להציע חלופות לתרגיל בגלל כאב, אי־נוחות או חוסר ציוד?',
    icon: Repeat,
    atmo: 'strength' as const,
  },
] as const;

const MESSAGE_TIME_FMT = new Intl.DateTimeFormat('he-IL', {
  hour: '2-digit',
  minute: '2-digit',
});

const VOLUME_FMT = new Intl.NumberFormat('en-US');

export function formatVolumeNumber(volume: number): string {
  return VOLUME_FMT.format(Math.round(volume));
}

export function formatMessageTime(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return MESSAGE_TIME_FMT.format(date);
}

function stripCoachMarkdownLine(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/^>\s?/, '')
    .replace(/\*\*|__|`/g, '')
    .trim();
}

export type TakeawayTone = 'accent' | 'readiness' | 'warn';

function classifyTakeawayTone(heading: string): TakeawayTone {
  if (/תשומת לב|עייפות|התאוששות|דלואד|זהירות|כאב|עומס גבוה|מנוחה/.test(heading)) {
    return 'warn';
  }
  if (/טכניקה|מצלמה|ניתוח|יציבה|תנועה|צורה/.test(heading)) {
    return 'readiness';
  }
  return 'accent';
}

export type ParsedLine =
  | { kind: 'bullet'; text: string }
  | { kind: 'step'; num: string; text: string }
  | { kind: 'text'; text: string };

export interface ParsedBlock {
  heading?: string;
  tone?: TakeawayTone;
  items: ParsedLine[];
}

export function parseCoachMessageBlocks(text: string): ParsedBlock[] {
  const rawLines = text.split(/\r?\n/);
  const blocks: ParsedBlock[] = [];
  let current: ParsedBlock = { items: [] };

  const pushCurrent = () => {
    if (current.heading || current.items.length > 0) {
      blocks.push(current);
      current = { items: [] };
    }
  };

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const isMdHeading = /^#{1,6}\s+/.test(trimmed);
    const cleaned = stripCoachMarkdownLine(trimmed);
    if (!cleaned) continue;

    // Recognize standalone short colon-terminated headers (e.g. "המלצה לאימון:")
    const isStandaloneLabel =
      !isMdHeading && cleaned.endsWith(':') && cleaned.length <= 36 && !/^[-•*\d]/.test(trimmed);

    if (isMdHeading || isStandaloneLabel) {
      pushCurrent();
      const heading = cleaned.replace(/[:：]+$/, '').trim();
      current = {
        heading,
        tone: classifyTakeawayTone(heading),
        items: [],
      };
      continue;
    }

    const bulletMatch = /^[-•*]\s+/.exec(trimmed);
    if (bulletMatch) {
      const content = stripCoachMarkdownLine(trimmed.slice(bulletMatch[0].length));
      if (content) current.items.push({ kind: 'bullet', text: content });
      continue;
    }

    const stepMatch = /^(\d{1,2})[.)]\s+/.exec(cleaned);
    if (stepMatch?.[1]) {
      const content = cleaned.slice(stepMatch[0].length).trim();
      if (content) current.items.push({ kind: 'step', num: stepMatch[1], text: content });
      continue;
    }

    current.items.push({ kind: 'text', text: cleaned });
  }

  pushCurrent();
  return blocks;
}

export const stampMessage = (msg: ChatMessage): ChatMessage => ({
  ...msg,
  id: msg.id ?? crypto.randomUUID?.() ?? generateId('msg', 8),
  timestamp: msg.timestamp ?? new Date().toISOString(),
});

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

/** Persist conversation to IndexedDB and propagate to Supabase (mirroring chat.ts). */
export async function persistAndSyncConversation(conversation: Conversation): Promise<void> {
  await dbPut(STORES.AI_CONVERSATIONS, conversation);
  try {
    localStorage.setItem(CURRENT_CONVERSATION_KEY, conversation.id);
  } catch {
    // Storage blocked in private browsing
  }

  if (!isSupabaseConfigured()) return;

  const payload = {
    id: conversation.id,
    title: conversation.title,
    messages: conversation.messages.map((m) => {
      const s = stampMessage(m);
      return {
        id: s.id as string,
        role: s.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: s.content,
        timestamp: s.timestamp as string,
      };
    }),
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  };

  const user = await resolveCurrentUserOrNull();
  if (user) {
    syncWithRetry(
      () => syncAIConversation(user.id, payload),
      `syncConversation:${conversation.id}`,
      3,
      { type: 'ai:create', payload }
    );
  } else {
    await queueMutation('ai:create', payload);
  }
}

export function setCurrentConversationId(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_CONVERSATION_KEY, id);
    else localStorage.removeItem(CURRENT_CONVERSATION_KEY);
  } catch {
    // Ignore storage failures
  }
}
