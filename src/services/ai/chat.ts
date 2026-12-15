// ============================================================================
// AI Chat - Chat management with history
// ============================================================================

import { isSupabaseConfigured } from '../../lib/supabase';
import { generateId } from '../../utils/id';
import { STORES, dbDelete, dbGet, dbGetAll, dbPut } from '../indexedDBCore';
import { queueMutation } from '../offlineQueue';
import { resolveCurrentUserOrNull } from '../supabaseAuth';
import { softDeleteCloudAIConversation, syncAIConversation } from '../supabaseSync';
import { syncWithRetry } from '../syncEngine';
import { type ChatMessage, getAIProvider } from './core';

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: string;
  updatedAt: string;
}

const CURRENT_CONVERSATION_KEY = 'ai_current_conversation';

// Cap the number of historical messages forwarded to the AI provider per turn.
// Long conversations otherwise inflate token cost without improving answers.
const MAX_HISTORY_MESSAGES = 20;

interface StampedChatMessage extends ChatMessage {
  id: string;
  timestamp: string;
}

function readCurrentConversationId(): string | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(CURRENT_CONVERSATION_KEY);
  } catch {
    return null;
  }
}

function writeCurrentConversationId(id: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(CURRENT_CONVERSATION_KEY, id);
  } catch {
    // Private mode / quota exceeded — conversation is still durable in IndexedDB.
  }
}

function clearCurrentConversationId(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(CURRENT_CONVERSATION_KEY);
  } catch {
    // Ignore restricted storage failures.
  }
}

function parseUpdatedAt(iso: string): number {
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/**
 * Stamp a persisted message with a stable id and timestamp.
 *
 * Not cosmetic: `unionMessagesById` (cloudMerge) skips any message without an
 * `id` — `if (!msg || !msg.id) continue`. Messages were being written as bare
 * `{ role, content }`, so the moment a conversation was merged from the cloud
 * EVERY local message was silently dropped and the chat came back empty. The
 * timestamp is what orders the union, so both are required.
 */
const stampMessage = (msg: ChatMessage): StampedChatMessage => ({
  ...msg,
  id: msg.id ?? crypto.randomUUID?.() ?? generateId('msg', 8),
  timestamp: msg.timestamp ?? new Date().toISOString(),
});

/**
 * Push a conversation to the cloud, queueing it when offline.
 *
 * Conversations used to be written to IndexedDB only. They were listed in the
 * BULK push, but the only production caller of that is the manual "upload to
 * cloud" button in Settings — so in practice a chat stayed on one device
 * indefinitely and was destroyed by the next account switch.
 *
 * The first fix reached the cloud only for a RESOLVED user: `if (!user) return;`
 * sat above the push, and in this codebase the enqueue IS `syncWithRetry`'s 4th
 * argument (services/syncEngine), so returning there produced NO QUEUE ROW AT
 * ALL. `getCurrentUser()` answers null not just for a guest but for a real
 * account holder whose token refresh failed with a 401 (services/supabaseAuth
 * models that path). For that user the message was written locally, was invisible
 * to the retry engine, the dead-letter store and the sign-out guard — all three
 * read the queue — and `clearUserScopedLocalData` wiped `ai_conversations` while
 * the sign-out dialog reported nothing to lose.
 *
 * Deliberately NO `markRecordUnsynced` here: `mergeAIConversationsFromCloud` has
 * no clear-on-pull for chats, so a marker would stick forever and turn the
 * sign-out warning into permanent noise. Chats stay marker-less like PRs.
 */
const syncConversation = async (conversation: Conversation): Promise<void> => {
  // No cloud configured means nothing to sync to and nothing at risk — mirrors
  // syncWithRetry, which returns early in that case rather than queueing.
  if (!isSupabaseConfigured()) return;
  const payload = {
    id: conversation.id,
    title: conversation.title,
    // Re-stamp defensively. The cloud shape REQUIRES id + timestamp on every
    // message (they are the union key in cloudMerge.unionMessagesById), and a
    // conversation persisted by an older build predates stampMessage. Sending an
    // id-less message would make the merge drop it on the way back down.
    messages: conversation.messages.map((m) => {
      const s = stampMessage(m);
      return {
        id: s.id,
        role: s.role === 'assistant' ? ('assistant' as const) : ('user' as const),
        content: s.content,
        timestamp: s.timestamp,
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
    // `queueMutation` resolves and stamps ownership itself (real account id, or
    // GUEST_OWNER / UNKNOWN_OWNER), so no user id is needed here. An ownerless
    // entry is quarantined into the dead-letter store on replay (claimable from
    // Settings) and re-stamped by `adoptGuestDataForUser` on a first sign-in.
    await queueMutation('ai:create', payload);
  }
};

export async function createConversation(title = 'שיחה חדשה'): Promise<Conversation> {
  const nowIso = new Date().toISOString();
  const conversation: Conversation = {
    // UUID — cloud ai_conversations.id is uuid; PostgREST rejects `conv-...`
    // ids with 22P02, so the bulk push silently dropped these conversations.
    id: crypto.randomUUID?.() || generateId('conv', 5),
    title,
    messages: [],
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await dbPut(STORES.AI_CONVERSATIONS, conversation);
  writeCurrentConversationId(conversation.id);
  return conversation;
}

export async function getCurrentConversation(): Promise<Conversation | null> {
  const convId = readCurrentConversationId();
  if (!convId) return null;

  try {
    return await dbGet<Conversation>(STORES.AI_CONVERSATIONS, convId);
  } catch {
    return null;
  }
}

export async function getOrCreateConversation(): Promise<Conversation> {
  const existing = await getCurrentConversation();
  if (existing) return existing;
  return createConversation();
}

export async function sendMessage(
  userMessage: string,
  systemPrompt?: string,
  signal?: AbortSignal
): Promise<{ response: string; conversation: Conversation }> {
  if (signal?.aborted) {
    throw new DOMException('Request cancelled', 'AbortError');
  }

  const conversation = await getOrCreateConversation();
  if (signal?.aborted) {
    throw new DOMException('Request cancelled', 'AbortError');
  }

  // Trim the slice we forward to the provider. Full history is still
  // persisted locally; only the prompt sent to the AI is capped.
  const recentMessages = conversation.messages.slice(-MAX_HISTORY_MESSAGES);

  const newMessages: ChatMessage[] = [
    ...conversation.messages,
    stampMessage({ role: 'user', content: userMessage }),
  ];

  const provider = getAIProvider();

  const chatMessages: ChatMessage[] = [];
  if (systemPrompt) {
    chatMessages.push({ role: 'system', content: systemPrompt });
  }
  chatMessages.push(...recentMessages, { role: 'user', content: userMessage });

  const response = signal
    ? await provider.chat(chatMessages, { signal })
    : await provider.chat(chatMessages);

  if (signal?.aborted) {
    throw new DOMException('Request cancelled', 'AbortError');
  }

  newMessages.push(stampMessage({ role: 'assistant', content: response }));

  const updatedConversation: Conversation = {
    ...conversation,
    messages: newMessages,
    updatedAt: new Date().toISOString(),
    title: conversation.messages.length === 0 ? userMessage.slice(0, 50) : conversation.title,
  };

  await dbPut(STORES.AI_CONVERSATIONS, updatedConversation);
  // Awaited, not `void`-ed: when auth cannot answer the cloud leg is a
  // `queueMutation`, and a floating promise let the caller (and a closing tab)
  // move on before that row was durable — the same correction
  // `createPersonalExercise` received. The direct push inside stays
  // fire-and-forget, so this does not wait on the network.
  await syncConversation(updatedConversation);

  return { response, conversation: updatedConversation };
}

export async function clearConversation(): Promise<void> {
  const conversation = await getCurrentConversation();
  if (conversation) {
    await dbDelete(STORES.AI_CONVERSATIONS, conversation.id);
    // Same tombstone as deleteConversation. A local-only delete was resurrected
    // by the next pull, because a live cloud row missing locally is re-added.
    if (isSupabaseConfigured()) {
      const user = await resolveCurrentUserOrNull();
      if (user) {
        syncWithRetry(
          () => softDeleteCloudAIConversation(user.id, conversation.id),
          `clearConversation:${conversation.id}`,
          3,
          { type: 'ai:delete', payload: conversation.id }
        );
      } else {
        // The tombstone used to be reachable only with a resolved user, so with
        // a null user the deletion existed on this device only and
        // `mergeAIConversationsFromCloud` re-added the chat on the next pull.
        await queueMutation('ai:delete', conversation.id);
      }
    }
  }
  clearCurrentConversationId();
}

export async function getAllConversations(): Promise<Conversation[]> {
  const all = await dbGetAll<Conversation>(STORES.AI_CONVERSATIONS);
  return [...all].sort((a, b) => parseUpdatedAt(b.updatedAt) - parseUpdatedAt(a.updatedAt));
}

export async function deleteConversation(id: string): Promise<void> {
  await dbDelete(STORES.AI_CONVERSATIONS, id);
  const current = readCurrentConversationId();
  if (current === id) {
    clearCurrentConversationId();
  }

  // Propagate as a cloud soft-delete (tombstone). Without this the conversation
  // was only removed locally — it resurrected on the next pull and never
  // reached the user's other devices. Offline-safe via the mutation queue.
  if (isSupabaseConfigured()) {
    const user = await resolveCurrentUserOrNull();
    if (user) {
      syncWithRetry(
        () => softDeleteCloudAIConversation(user.id, id),
        `deleteConversation:${id}`,
        3,
        { type: 'ai:delete', payload: id }
      );
    } else {
      // The local delete above is unconditional; this enqueue is what makes the
      // deletion survive an auth failure instead of being undone by the pull.
      await queueMutation('ai:delete', id);
    }
  }
}
