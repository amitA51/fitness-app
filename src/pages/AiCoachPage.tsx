// ============================================================================
// AiCoachPage (/ai-coach) — Unified Strength & Fitness AI Coach Hub
// ============================================================================
// Activates contextBuilder.ts (live training load, recovery, top exercises,
// cardio) + chat.ts (IndexedDB + Supabase cloud `ai_conversations`) with real-
// time SSE streaming via streamAiChat, AbortController Stop control, explicit
// Retry on error, App Store 5.1.2(i) consent ('coach' scope), and Google Play
// AiAnswerFooter reporting. Fresh Steel / Obsidian / High Contrast tokens only.

import {
  AlertCircle,
  History,
  LogIn,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Square,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { AiAnswerFooter } from '../components/ai/AiAnswerFooter';
import { QuickPromptBar } from '../components/ai/QuickPromptBar';
import PageHeader from '../components/ui/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { isSupabaseConfigured } from '../lib/supabase';
import { grantAiShareConsent, hasAiShareConsent } from '../services/ai/aiConsent';
import {
  type Conversation,
  createConversation,
  deleteConversation,
  getAllConversations,
  getCurrentConversation,
} from '../services/ai/chat';
import { buildContext, buildSystemPrompt } from '../services/ai/contextBuilder';
import { type ChatMessage, streamAiChat } from '../services/ai/core';
import { humanizeAIError } from '../services/ai/errorMessages';
import { useAiAvailability } from '../services/ai/useAiAvailability';
import { type RecoveryLog, getRecoveryLogsByDateRange } from '../services/bodyStatsService';
import { STORES, dbPut } from '../services/indexedDBCore';
import { queueMutation } from '../services/offlineQueue';
import { resolveCurrentUserOrNull } from '../services/supabaseAuth';
import { syncAIConversation } from '../services/supabaseSync';
import { syncWithRetry } from '../services/syncEngine';
import type { TrainingLoadRecommendation } from '../services/trainingLoadService';
import { fmtDate, toLocalDateStr, todayStr } from '../utils/dateUtils';
import { generateId } from '../utils/id';
import { logger } from '../utils/logger';
import { progressAnswer, strengthSnapshot } from './progress/progressMetrics';

const CURRENT_CONVERSATION_KEY = 'ai_current_conversation';
const MAX_HISTORY_MESSAGES = 20;
const QUESTION_MAX_CHARS = 1200;

const LOAD_RECOMMENDATION_HE: Record<TrainingLoadRecommendation, string> = {
  push: 'מוכנים לדחיפה',
  maintain: 'שמירה על קצב',
  deload: 'מומלץ דלואד',
  rest: 'מומלץ יום מנוחה',
};

const cardStyle: CSSProperties = {
  background: 'var(--fs-surface)',
  border: '1px solid var(--color-border)',
  borderRadius: 'var(--radius-2xl)',
  boxShadow: 'var(--shadow-card)',
};

const stampMessage = (msg: ChatMessage): ChatMessage => ({
  ...msg,
  id: msg.id ?? crypto.randomUUID?.() ?? generateId('msg', 8),
  timestamp: msg.timestamp ?? new Date().toISOString(),
});

function isAbortError(error: unknown, signal: AbortSignal): boolean {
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
async function persistAndSyncConversation(conversation: Conversation): Promise<void> {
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

function setCurrentConversationId(id: string | null): void {
  try {
    if (id) localStorage.setItem(CURRENT_CONVERSATION_KEY, id);
    else localStorage.removeItem(CURRENT_CONVERSATION_KEY);
  } catch {
    // Ignore storage failures
  }
}

interface GateCardProps {
  title: string;
  body: string;
  icon: 'login' | 'offline' | 'unavailable';
  onSignIn?: () => void;
}

function AvailabilityGateCard({ title, body, icon, onSignIn }: GateCardProps) {
  const uid = useId();
  return (
    <section
      aria-labelledby={`${uid}-h`}
      style={{
        ...cardStyle,
        padding: 20,
        display: 'grid',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span
          aria-hidden="true"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 40,
            height: 40,
            borderRadius: 'var(--radius-full)',
            background: 'var(--fs-surface-2)',
            color: 'var(--fs-accent-text)',
            flexShrink: 0,
          }}
        >
          {icon === 'offline' ? (
            <WifiOff size={18} />
          ) : icon === 'unavailable' ? (
            <AlertCircle size={18} />
          ) : (
            <Sparkles size={18} />
          )}
        </span>
        <h2
          id={`${uid}-h`}
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontSize: 18,
            fontWeight: 600,
            color: 'var(--fs-heading)',
          }}
        >
          {title}
        </h2>
      </div>
      <p
        style={{
          margin: 0,
          fontFamily: 'var(--font-body)',
          fontSize: 15,
          lineHeight: 1.55,
          color: 'var(--fs-muted)',
        }}
      >
        {body}
      </p>
      {onSignIn && (
        <button type="button" className="cta-secondary focus-ring" onClick={onSignIn}>
          <LogIn size={18} className="rtl:-scale-x-100" aria-hidden="true" />
          התחברות או הרשמה
        </button>
      )}
    </section>
  );
}

interface ConversationListProps {
  conversations: Conversation[];
  activeId: string | null;
  streaming: boolean;
  onSelect: (conv: Conversation) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onCloseMobile?: () => void;
}

function ConversationList({
  conversations,
  activeId,
  streaming,
  onSelect,
  onNew,
  onDelete,
  onCloseMobile,
}: ConversationListProps) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <h2
          style={{
            margin: 0,
            fontFamily: 'var(--font-display)',
            fontSize: 16,
            fontWeight: 600,
            color: 'var(--fs-heading)',
          }}
        >
          השיחות שלי
        </h2>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
          <button
            type="button"
            onClick={onNew}
            disabled={streaming}
            className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 'var(--radius-full)',
              border: '1px solid var(--fs-edge)',
              background: 'var(--fs-surface)',
              color: 'var(--fs-ink)',
              fontFamily: 'var(--font-body)',
              fontSize: 13,
              fontWeight: 600,
              cursor: streaming ? 'not-allowed' : 'pointer',
              opacity: streaming ? 0.5 : 1,
            }}
          >
            <Plus size={15} aria-hidden="true" />
            שיחה חדשה
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="סגירת רשימת השיחות"
              className="focus-ring"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 44,
                minHeight: 44,
                borderRadius: 'var(--radius-full)',
                border: 'none',
                background: 'var(--fs-surface-2)',
                color: 'var(--fs-ink)',
                cursor: 'pointer',
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {conversations.length === 0 ? (
        <p
          style={{
            margin: 0,
            padding: '12px 4px',
            fontFamily: 'var(--font-body)',
            fontSize: 14,
            lineHeight: 1.5,
            color: 'var(--fs-muted)',
          }}
        >
          עדיין אין שיחות שמורות. התחילו שאלה ראשונה והשיחה תישמר אוטומטית.
        </p>
      ) : (
        <ul
          style={{
            listStyle: 'none',
            margin: 0,
            padding: 0,
            display: 'flex',
            flexDirection: 'column',
            gap: 6,
            maxHeight: 460,
            overflowY: 'auto',
          }}
        >
          {conversations.map((conv) => {
            const isActive = conv.id === activeId;
            return (
              <li
                key={conv.id}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 4,
                  borderRadius: 'var(--radius-lg)',
                  background: isActive ? 'var(--nav-pill-bg)' : 'var(--fs-surface-2)',
                  color: isActive ? 'var(--nav-pill-text)' : 'var(--fs-ink)',
                  border: isActive
                    ? '1px solid var(--nav-pill-bg)'
                    : '1px solid var(--color-border)',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv)}
                  disabled={streaming}
                  aria-current={isActive ? 'true' : undefined}
                  className="focus-ring text-start"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    minHeight: 48,
                    padding: '10px 12px',
                    border: 'none',
                    background: 'transparent',
                    color: 'inherit',
                    cursor: streaming ? 'not-allowed' : 'pointer',
                    display: 'grid',
                    gap: 2,
                  }}
                >
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      fontWeight: 600,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {conv.title || 'שיחה חדשה'}
                  </span>
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 12,
                      opacity: isActive ? 0.85 : 0.72,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span>{fmtDate(conv.updatedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <span className="kinetic-number">{conv.messages.length}</span> הודעות
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(conv.id)}
                  disabled={streaming}
                  aria-label={`מחיקת השיחה ${conv.title || 'שיחה חדשה'}`}
                  className="focus-ring"
                  style={{
                    flexShrink: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: 44,
                    minHeight: 44,
                    border: 'none',
                    background: 'transparent',
                    color: isActive ? 'var(--nav-pill-text)' : 'var(--fs-muted)',
                    cursor: streaming ? 'not-allowed' : 'pointer',
                    opacity: streaming ? 0.45 : 0.85,
                  }}
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function AiCoachPage() {
  const navigate = useNavigate();
  const uid = useId();
  const { sessions } = useData();
  const { clearGuest } = useAuth();
  const availability = useAiAvailability();

  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryLog[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  const [input, setInput] = useState('');
  const [consent, setConsent] = useState(() => hasAiShareConsent('coach'));
  const [streaming, setStreaming] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [streamingReply, setStreamingReply] = useState('');
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const sendBtnRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const activeConvRef = useRef<Conversation | null>(activeConversation);
  useLayoutEffect(() => {
    activeConvRef.current = activeConversation;
  }, [activeConversation]);

  const consentId = `${uid}-consent`;

  // Load recent recovery logs (last 14 days) so buildContext reflects real recovery.
  useEffect(() => {
    let active = true;
    const start = new Date();
    start.setDate(start.getDate() - 14);
    void getRecoveryLogsByDateRange(toLocalDateStr(start), todayStr())
      .then((logs) => {
        if (active) setRecoveryLogs(logs);
      })
      .catch((err) => {
        logger.ai.warn('Failed to load recovery logs for AI coach context', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Load persisted conversations from IndexedDB on mount.
  useEffect(() => {
    let active = true;
    void Promise.all([getAllConversations(), getCurrentConversation()])
      .then(([all, current]) => {
        if (!active) return;
        setConversations(all);
        if (current) {
          setActiveConversation(current);
        } else if (all[0]) {
          setActiveConversation(all[0]);
          setCurrentConversationId(all[0].id);
        }
      })
      .catch((err) => {
        logger.ai.warn('Failed to load AI conversations', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Abort any in-flight stream on unmount.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const aiContext = useMemo(() => buildContext(sessions, recoveryLogs), [sessions, recoveryLogs]);

  const stalledExercise = useMemo(() => {
    const detected = aiContext.plateauAnalysis?.stalledExercises?.[0]?.exerciseName;
    if (detected) return detected;
    const snapshot = strengthSnapshot(sessions);
    const answer = progressAnswer(snapshot);
    return answer?.kind === 'stalled' ? answer.exerciseName : null;
  }, [aiContext.plateauAnalysis, sessions]);

  const goBack = useCallback(() => {
    const idx = (window.history.state as { idx?: number } | null)?.idx;
    if (idx && idx > 0) navigate(-1);
    else navigate('/');
  }, [navigate]);

  const scrollToBottom = useCallback(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, []);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleNewChat = useCallback(() => {
    if (streaming) return;
    setActiveConversation(null);
    setCurrentConversationId(null);
    setPendingQuestion(null);
    setStreamingReply('');
    setError(null);
    setMobileHistoryOpen(false);
    inputRef.current?.focus();
  }, [streaming]);

  const handleSelectConversation = useCallback(
    (conv: Conversation) => {
      if (streaming) return;
      setActiveConversation(conv);
      setCurrentConversationId(conv.id);
      setPendingQuestion(null);
      setStreamingReply('');
      setError(null);
      setMobileHistoryOpen(false);
    },
    [streaming]
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      if (streaming) return;
      try {
        await deleteConversation(id);
        setConversations((prev) => {
          const next = prev.filter((c) => c.id !== id);
          if (activeConvRef.current?.id === id) {
            const replacement = next[0] ?? null;
            setActiveConversation(replacement);
            setCurrentConversationId(replacement?.id ?? null);
          }
          return next;
        });
      } catch (err) {
        logger.ai.error('Failed to delete AI conversation', err);
      }
    },
    [streaming]
  );

  const runPrompt = useCallback(
    async (rawQuestion: string) => {
      const q = rawQuestion.trim().slice(0, QUESTION_MAX_CHARS);
      if (!q || streaming || !availability.available) return;

      if (!consent) {
        grantAiShareConsent('coach');
        setConsent(true);
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setInput('');
      setPendingQuestion(q);
      setStreamingReply('');
      setError(null);
      setStreaming(true);

      // Scroll newly added turn into view.
      requestAnimationFrame(scrollToBottom);

      let streamed = '';
      const existingConv = activeConvRef.current;
      try {
        const recentHistory = (existingConv?.messages ?? []).slice(-MAX_HISTORY_MESSAGES);
        const systemPrompt = buildSystemPrompt(aiContext);

        const chatMessages: ChatMessage[] = [
          { role: 'system', content: systemPrompt },
          ...recentHistory,
          { role: 'user', content: q },
        ];

        const fullReply = await streamAiChat(
          chatMessages,
          (delta) => {
            streamed += delta;
            if (mountedRef.current && !controller.signal.aborted) {
              setStreamingReply(streamed);
            }
          },
          { signal: controller.signal, mode: 'coach' }
        );

        const finalAnswer = (fullReply || streamed).trim();
        if (!finalAnswer) {
          throw new Error('Empty AI coach reply');
        }

        const baseConv = existingConv ?? (await createConversation(q.slice(0, 50)));
        const updatedConv: Conversation = {
          ...baseConv,
          title: baseConv.messages.length === 0 ? q.slice(0, 50) : baseConv.title,
          messages: [
            ...baseConv.messages,
            stampMessage({ role: 'user', content: q }),
            stampMessage({ role: 'assistant', content: finalAnswer }),
          ],
          updatedAt: new Date().toISOString(),
        };

        await persistAndSyncConversation(updatedConv);

        if (!mountedRef.current) return;
        setActiveConversation(updatedConv);
        setConversations((prev) => {
          const rest = prev.filter((c) => c.id !== updatedConv.id);
          return [updatedConv, ...rest];
        });
        setPendingQuestion(null);
        setStreamingReply('');
        requestAnimationFrame(scrollToBottom);
      } catch (err) {
        if (!mountedRef.current) return;
        if (isAbortError(err, controller.signal)) {
          // User stopped the stream. Persist partial answer if non-empty; otherwise restore input.
          const partial = streamed.trim();
          if (partial) {
            try {
              const baseConv = existingConv ?? (await createConversation(q.slice(0, 50)));
              const updatedConv: Conversation = {
                ...baseConv,
                title: baseConv.messages.length === 0 ? q.slice(0, 50) : baseConv.title,
                messages: [
                  ...baseConv.messages,
                  stampMessage({ role: 'user', content: q }),
                  stampMessage({ role: 'assistant', content: partial }),
                ],
                updatedAt: new Date().toISOString(),
              };
              await persistAndSyncConversation(updatedConv);
              if (mountedRef.current) {
                setActiveConversation(updatedConv);
                setConversations((prev) => [
                  updatedConv,
                  ...prev.filter((c) => c.id !== updatedConv.id),
                ]);
              }
            } catch (saveErr) {
              logger.ai.warn('Failed to persist stopped conversation', saveErr);
            }
          } else {
            setInput(q);
          }
          setPendingQuestion(null);
          setStreamingReply('');
          return;
        }
        logger.ai.error('AI Coach streaming failed', err);
        setError(humanizeAIError(err));
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (mountedRef.current) {
          setStreaming(false);
        }
      }
    },
    [aiContext, availability.available, consent, scrollToBottom, streaming]
  );

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void runPrompt(input);
  };

  const handleRetry = useCallback(() => {
    if (pendingQuestion) {
      void runPrompt(pendingQuestion);
    }
  }, [pendingQuestion, runPrompt]);

  const handlePickPrompt = useCallback(
    (prompt: string) => {
      if (streaming || !availability.available) return;
      if (consent) {
        void runPrompt(prompt);
        return;
      }
      setInput(prompt);
      sendBtnRef.current?.focus();
    },
    [availability.available, consent, runPrompt, streaming]
  );

  const handleTextareaKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (input.trim() && !streaming && availability.available) {
        void runPrompt(input);
      }
    }
  };

  const messages = activeConversation?.messages ?? [];
  const isEmpty = messages.length === 0 && !pendingQuestion;
  const canSend = availability.available && !streaming && input.trim().length > 0;
  const loadLabel = LOAD_RECOMMENDATION_HE[aiContext.trainingLoadRecommendation];

  return (
    <div style={{ background: 'var(--fs-bg)', minHeight: '100%' }} dir="rtl">
      <PageHeader
        title="מאמן AI"
        eyebrow="כוח, עומס והתאוששות לפי הנתונים שלכם"
        onBack={goBack}
        action={
          availability.reason === 'guest' || availability.reason === 'unconfigured' ? undefined : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={() => setMobileHistoryOpen((prev) => !prev)}
                aria-expanded={mobileHistoryOpen}
                aria-label="היסטוריית שיחות"
                className="focus-ring lg:hidden active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid var(--color-border-strong)',
                  background: 'var(--fs-surface)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <History size={16} aria-hidden="true" />
                <span>שיחות</span>
                {conversations.length > 0 && (
                  <span
                    className="kinetic-number"
                    style={{
                      fontSize: 12,
                      color: 'var(--fs-accent-text)',
                      fontWeight: 700,
                    }}
                  >
                    {conversations.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={handleNewChat}
                disabled={streaming}
                aria-label="שיחה חדשה"
                className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 'var(--radius-full)',
                  border: '1px solid var(--fs-edge)',
                  background: 'var(--fs-surface)',
                  color: 'var(--fs-ink)',
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: streaming ? 'not-allowed' : 'pointer',
                  opacity: streaming ? 0.5 : 1,
                }}
              >
                <Plus size={16} aria-hidden="true" />
                <span className="hidden sm:inline">שיחה חדשה</span>
              </button>
            </div>
          )
        }
      />

      <div className="page-shell page-shell--wide" style={{ paddingTop: 16 }}>
        {availability.reason === 'guest' ? (
          <AvailabilityGateCard
            icon="login"
            title="מאמן AI אישי"
            body="שיחה עם מאמן כושר שמכיר את האימונים, העומס, השיאים וההתאוששות שלכם זמינה בחשבון מחובר."
            onSignIn={clearGuest}
          />
        ) : availability.reason === 'unconfigured' ? (
          <AvailabilityGateCard
            icon="unavailable"
            title="מאמן ה-AI אינו זמין כרגע"
            body="שירות ה-AI לא זמין כרגע בחיבור זה. נסו שוב מאוחר יותר."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-5 items-start">
            {/* Desktop persistent conversation history rail */}
            <aside
              aria-label="היסטוריית שיחות"
              className="hidden lg:flex flex-col"
              style={{
                ...cardStyle,
                padding: 16,
                position: 'sticky',
                top: 96,
              }}
            >
              <ConversationList
                conversations={conversations}
                activeId={activeConversation?.id ?? null}
                streaming={streaming}
                onSelect={handleSelectConversation}
                onNew={handleNewChat}
                onDelete={(id) => void handleDeleteConversation(id)}
              />
            </aside>

            {/* Active chat column */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              {/* Mobile collapsible conversation drawer */}
              {mobileHistoryOpen && (
                <section
                  aria-label="רשימת שיחות"
                  className="lg:hidden"
                  style={{ ...cardStyle, padding: 16 }}
                >
                  <ConversationList
                    conversations={conversations}
                    activeId={activeConversation?.id ?? null}
                    streaming={streaming}
                    onSelect={handleSelectConversation}
                    onNew={handleNewChat}
                    onDelete={(id) => void handleDeleteConversation(id)}
                    onCloseMobile={() => setMobileHistoryOpen(false)}
                  />
                </section>
              )}

              {/* Offline banner (persisted conversations stay readable) */}
              {availability.isOffline && (
                <div
                  role="status"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '12px 14px',
                    borderRadius: 'var(--radius-xl)',
                    background: 'color-mix(in srgb, var(--fs-warn) 12%, var(--fs-surface))',
                    border: '1px solid color-mix(in srgb, var(--fs-warn) 42%, var(--color-border))',
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                    lineHeight: 1.5,
                    color: 'var(--fs-ink)',
                  }}
                >
                  <WifiOff size={18} aria-hidden="true" style={{ flexShrink: 0 }} />
                  <span>
                    אין חיבור לאינטרנט כרגע. אפשר לעיין בשיחות שמורות ולשלוח הודעות חדשות כשהחיבור
                    יחזור.
                  </span>
                </div>
              )}

              {/* Compact live telemetry strip grounding the coach */}
              <div
                aria-label="תמונת מצב נוכחית למאמן"
                style={{
                  ...cardStyle,
                  padding: '12px 16px',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px 16px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Sparkles
                    size={16}
                    aria-hidden="true"
                    style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                  />
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    {loadLabel}
                  </span>
                </div>
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: '4px 14px',
                    fontFamily: 'var(--font-body)',
                    fontSize: 13,
                    color: 'var(--fs-muted)',
                  }}
                >
                  <span>
                    מוכנות:{' '}
                    <strong className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
                      {aiContext.readinessScore}/100
                    </strong>
                  </span>
                  {aiContext.streakDays > 0 && (
                    <span>
                      רצף:{' '}
                      <strong className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
                        {aiContext.streakDays}
                      </strong>{' '}
                      ימים
                    </span>
                  )}
                  {aiContext.weeklyVolume > 0 && (
                    <span>
                      נפח שבועי:{' '}
                      <strong className="kinetic-number" style={{ color: 'var(--fs-ink)' }}>
                        {Math.round(aiContext.weeklyVolume).toLocaleString('en-US')}
                      </strong>{' '}
                      ק״ג
                    </span>
                  )}
                </div>
              </div>

              {/* Chat panel */}
              <section
                aria-label="אזור השיחה עם מאמן ה-AI"
                style={{
                  ...cardStyle,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                  minHeight: 420,
                }}
              >
                {/* Message log */}
                <div
                  role="log"
                  aria-label="השיחה עם מאמן ה-AI"
                  style={{
                    display: 'grid',
                    gap: 12,
                    alignContent: 'start',
                    flex: 1,
                  }}
                >
                  {isEmpty ? (
                    <div
                      style={{
                        display: 'grid',
                        gap: 14,
                        paddingBlock: 8,
                      }}
                    >
                      <div style={{ display: 'grid', gap: 6 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <MessageSquare
                            size={18}
                            aria-hidden="true"
                            style={{ color: 'var(--fs-accent-text)' }}
                          />
                          <h2
                            style={{
                              margin: 0,
                              fontFamily: 'var(--font-display)',
                              fontSize: 19,
                              fontWeight: 600,
                              color: 'var(--fs-heading)',
                            }}
                          >
                            על מה נעבוד היום?
                          </h2>
                        </div>
                        <p
                          style={{
                            margin: 0,
                            fontFamily: 'var(--font-body)',
                            fontSize: 14,
                            lineHeight: 1.55,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          בחרו שאלה מהירה או כתבו כל שאלה על אימון, משקלים, דלואד או התאוששות —
                          המאמן עונה לפי הנתונים האמיתיים שלכם.
                        </p>
                      </div>

                      <QuickPromptBar
                        context={aiContext}
                        stalledExercise={stalledExercise}
                        onSelect={handlePickPrompt}
                        disabled={streaming || !availability.available}
                        layout="wrap"
                      />
                    </div>
                  ) : (
                    <>
                      {messages.map((msg, idx) =>
                        msg.role === 'user' ? (
                          <p
                            key={msg.id ?? `u-${idx}`}
                            dir="auto"
                            style={{
                              margin: 0,
                              maxWidth: '88%',
                              justifySelf: 'end',
                              padding: '12px 14px',
                              borderRadius: 'var(--radius-xl)',
                              borderEndEndRadius: 'var(--radius-sm)',
                              background:
                                'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))',
                              color: 'var(--fs-ink)',
                              fontFamily: 'var(--font-body)',
                              fontSize: 15,
                              lineHeight: 1.6,
                              whiteSpace: 'pre-wrap',
                              overflowWrap: 'anywhere',
                            }}
                          >
                            <span className="sr-only">אתם: </span>
                            {msg.content}
                          </p>
                        ) : (
                          <div
                            key={msg.id ?? `a-${idx}`}
                            style={{
                              width: '100%',
                              justifySelf: 'start',
                              padding: '14px 16px',
                              borderRadius: 'var(--radius-xl)',
                              borderEndStartRadius: 'var(--radius-sm)',
                              background: 'var(--fs-surface-2)',
                              color: 'var(--fs-ink)',
                              fontFamily: 'var(--font-body)',
                              fontSize: 15,
                              lineHeight: 1.65,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            <p dir="auto" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                              <span className="sr-only">המאמן: </span>
                              {msg.content}
                            </p>
                            <AiAnswerFooter
                              surface="ai_coach"
                              subject={activeConversation?.title || 'strength_coach'}
                              question={messages[idx - 1]?.content ?? ''}
                              answer={msg.content}
                            />
                          </div>
                        )
                      )}

                      {pendingQuestion && (
                        <p
                          dir="auto"
                          style={{
                            margin: 0,
                            maxWidth: '88%',
                            justifySelf: 'end',
                            padding: '12px 14px',
                            borderRadius: 'var(--radius-xl)',
                            borderEndEndRadius: 'var(--radius-sm)',
                            background:
                              'color-mix(in srgb, var(--fs-accent) 18%, var(--fs-surface))',
                            color: 'var(--fs-ink)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 15,
                            lineHeight: 1.6,
                            whiteSpace: 'pre-wrap',
                            overflowWrap: 'anywhere',
                          }}
                        >
                          <span className="sr-only">אתם: </span>
                          {pendingQuestion}
                        </p>
                      )}

                      {streaming && (
                        <div
                          role="status"
                          style={{
                            width: '100%',
                            justifySelf: 'start',
                            padding: '14px 16px',
                            borderRadius: 'var(--radius-xl)',
                            borderEndStartRadius: 'var(--radius-sm)',
                            background: 'var(--fs-surface-2)',
                            color: 'var(--fs-ink)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 15,
                            lineHeight: 1.65,
                            display: 'grid',
                            gap: 10,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          {streamingReply ? (
                            <p dir="auto" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                              {streamingReply}
                            </p>
                          ) : (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 8,
                                fontSize: 14,
                                color: 'var(--fs-muted)',
                              }}
                            >
                              <Sparkles
                                size={15}
                                aria-hidden="true"
                                style={{ color: 'var(--fs-accent-text)' }}
                              />
                              המאמן מנסח תשובה…
                            </span>
                          )}
                          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              onClick={handleStop}
                              className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                minHeight: 44,
                                padding: '0 14px',
                                borderRadius: 'var(--radius-full)',
                                border: '1px solid var(--fs-edge)',
                                background: 'var(--fs-surface)',
                                color: 'var(--fs-ink)',
                                fontFamily: 'var(--font-body)',
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: 'pointer',
                              }}
                            >
                              <Square size={13} aria-hidden="true" />
                              עצירה
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                  <div ref={logEndRef} />
                </div>

                {/* Error banner with Retry */}
                {error && !streaming && (
                  <div
                    role="alert"
                    style={{
                      display: 'grid',
                      gap: 8,
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-lg)',
                      background: 'color-mix(in srgb, var(--color-error) 9%, var(--fs-surface))',
                      border: '1px solid color-mix(in srgb, var(--color-error) 35%, transparent)',
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      lineHeight: 1.5,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    <span>{error}</span>
                    {pendingQuestion && (
                      <button
                        type="button"
                        onClick={handleRetry}
                        className="cta-ghost focus-ring"
                        style={{
                          justifySelf: 'start',
                          paddingInline: 4,
                          gap: 6,
                          color: 'var(--fs-link)',
                        }}
                      >
                        <RotateCcw size={16} aria-hidden="true" />
                        נסו שוב
                      </button>
                    )}
                  </div>
                )}

                {/* Quick prompts stay one tap away in active chats too */}
                {!isEmpty && !streaming && availability.available && (
                  <QuickPromptBar
                    context={aiContext}
                    stalledExercise={stalledExercise}
                    onSelect={handlePickPrompt}
                    disabled={streaming || !availability.available}
                    layout="scroll"
                    ariaLabel="שאלות המשך מהירות"
                  />
                )}

                {/* Consent disclosure + message composer */}
                <form
                  onSubmit={handleSubmit}
                  style={{
                    display: 'grid',
                    gap: 10,
                    paddingTop: 12,
                    borderTop: '0.5px solid var(--color-separator)',
                  }}
                >
                  <label
                    htmlFor={`${uid}-input`}
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      fontWeight: 600,
                      color: 'var(--fs-ink)',
                    }}
                  >
                    השאלה שלכם למאמן
                  </label>

                  {!consent && (
                    <p
                      id={consentId}
                      style={{
                        margin: 0,
                        padding: '12px 14px',
                        borderRadius: 'var(--radius-lg)',
                        background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                        border: '1px solid color-mix(in srgb, var(--fs-accent) 28%, transparent)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 13,
                        lineHeight: 1.55,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      כדי לענות, השאלה וסיכום נתוני האימונים, העומס וההתאוששות שלכם נשלחים לשירות
                      בינה מלאכותית חיצוני. השם והמייל שלכם לא נשלחים.
                    </p>
                  )}

                  <div style={{ display: 'flex', alignItems: 'flex-end', gap: 8 }}>
                    <textarea
                      ref={inputRef}
                      id={`${uid}-input`}
                      rows={2}
                      dir="auto"
                      maxLength={QUESTION_MAX_CHARS}
                      value={input}
                      disabled={!availability.available}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder="למשל: מה האימון הכי מתאים לי היום?"
                      aria-describedby={consent ? undefined : consentId}
                      style={{
                        flex: 1,
                        minHeight: 48,
                        padding: '11px 14px',
                        borderRadius: 'var(--radius-lg)',
                        border: '1px solid var(--color-border-strong)',
                        background: 'var(--fs-surface)',
                        color: 'var(--fs-ink)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 15,
                        lineHeight: 1.5,
                        resize: 'none',
                        textAlign: 'start',
                      }}
                    />

                    {streaming ? (
                      <button
                        type="button"
                        onClick={handleStop}
                        aria-label="עצירת התשובה"
                        className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6,
                          minHeight: 48,
                          minWidth: 48,
                          padding: '0 16px',
                          borderRadius: 'var(--radius-full)',
                          border: '1px solid var(--fs-edge)',
                          background: 'var(--fs-surface-2)',
                          color: 'var(--fs-ink)',
                          fontFamily: 'var(--font-body)',
                          fontSize: 14,
                          fontWeight: 600,
                          cursor: 'pointer',
                          flexShrink: 0,
                        }}
                      >
                        <Square size={15} aria-hidden="true" />
                        עצירה
                      </button>
                    ) : (
                      <button
                        ref={sendBtnRef}
                        type="submit"
                        aria-disabled={!canSend}
                        aria-describedby={consent ? undefined : consentId}
                        className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 8,
                          minHeight: 48,
                          minWidth: 48,
                          padding: '0 18px',
                          borderRadius: 'var(--radius-full)',
                          border: 'none',
                          background: 'var(--btn-primary-bg)',
                          color: 'var(--btn-primary-text)',
                          fontFamily: 'var(--font-body)',
                          fontSize: 15,
                          fontWeight: 600,
                          cursor: canSend ? 'pointer' : 'default',
                          opacity: canSend ? 1 : 0.5,
                          flexShrink: 0,
                        }}
                      >
                        <Send size={17} className="rtl:-scale-x-100" aria-hidden="true" />
                        <span>{consent ? 'שליחה' : 'אישור ושליחה'}</span>
                      </button>
                    )}
                  </div>
                </form>
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default AiCoachPage;
