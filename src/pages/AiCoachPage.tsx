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
  Camera,
  Check,
  ChevronDown,
  Copy,
  HeartPulse,
  History,
  LogIn,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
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
import { useLocation, useNavigate } from 'react-router-dom';
import { AiAnswerFooter } from '../components/ai/AiAnswerFooter';
import { QuickPromptBar } from '../components/ai/QuickPromptBar';
import PageHeader from '../components/ui/PageHeader';
import { SendHaloButton } from '../components/ui/SendHaloButton';
import { useAuth } from '../contexts/AuthContext';
import { useData } from '../contexts/DataContext';
import { useReducedMotion } from '../hooks/useReducedMotion';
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

const WELCOME_STARTERS = [
  {
    id: 'overload',
    title: 'עומס מתקדם והעלאת משקלים',
    subtitle: 'סקירת התקדמות והמלצה להעלאה חכמה',
    prompt: 'סקור את ההתקדמות שלי במשקלים והצע איך להעלות עומס בצורה חכמה השבוע',
    icon: TrendingUp,
  },
  {
    id: 'form-check',
    title: 'ניתוח טכניקה מהמצלמה',
    subtitle: 'משוב ממוקד על בדיקות התנועה האחרונות',
    prompt: 'נתח את בדיקות הטכניקה האחרונות שלי מהמצלמה',
    icon: Camera,
  },
  {
    id: 'fatigue',
    title: 'עייפות והתאוששות שבועית',
    subtitle: 'בדיקת מוכנות, שינה ועומס מצטבר',
    prompt: 'איך מצב העייפות וההתאוששות שלי השבוע, והאם כדאי להתאים את העומס?',
    icon: HeartPulse,
  },
  {
    id: 'swap',
    title: 'החלפת תרגיל לפי כאב או ציוד',
    subtitle: 'חלופות בטוחות שמתאימות לציוד זמין',
    prompt: 'אפשר להציע חלופות לתרגיל בגלל כאב, אי־נוחות או חוסר ציוד?',
    icon: Repeat,
  },
] as const;

function formatMessageTime(iso?: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
}

function stripMarkdownLine(line: string): string {
  return line
    .replace(/^#{1,6}\s+/, '')
    .replace(/\*\*|__/g, '')
    .trim();
}

function FormattedCoachMessage({
  text,
  streaming = false,
}: {
  text: string;
  streaming?: boolean;
}) {
  const lines = useMemo(
    () =>
      text
        .split(/\r?\n/)
        .map((raw) => ({
          isHeading: /^#{1,6}\s+/.test(raw.trim()),
          isBullet: /^[-•*]\s+/.test(raw.trim()),
          clean: stripMarkdownLine(raw).replace(/^[-•*]\s+/, ''),
        }))
        .filter((item) => item.clean.length > 0),
    [text]
  );

  return (
    <div dir="auto" className="space-y-2" style={{ textAlign: 'start' }}>
      {lines.map((line, index) => {
        const isLast = index === lines.length - 1;
        if (line.isHeading) {
          return (
            <h3
              // biome-ignore lint/suspicious/noArrayIndexKey: streamed lines are append-only in display order
              key={index}
              style={{
                margin: index === 0 ? 0 : '10px 0 2px',
                fontFamily: 'var(--font-display)',
                fontSize: 15,
                fontWeight: 700,
                color: 'var(--fs-accent-text)',
                lineHeight: 1.4,
              }}
            >
              {line.clean.replace(/[:：]+$/, '')}
            </h3>
          );
        }
        if (line.isBullet) {
          return (
            <div
              // biome-ignore lint/suspicious/noArrayIndexKey: streamed lines are append-only in display order
              key={index}
              className="flex items-start gap-2.5"
            >
              <span
                aria-hidden="true"
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 'var(--radius-full)',
                  background: 'var(--fs-accent)',
                  marginTop: 9,
                  flexShrink: 0,
                }}
              />
              <p style={{ margin: 0, flex: 1 }}>
                {line.clean}
                {streaming && isLast && (
                  <span
                    aria-hidden="true"
                    className="inline-block align-middle ms-1 animate-pulse motion-reduce:hidden"
                    style={{
                      width: 2,
                      height: 15,
                      borderRadius: 1,
                      background: 'var(--fs-accent)',
                    }}
                  />
                )}
              </p>
            </div>
          );
        }
        return (
          <p
            // biome-ignore lint/suspicious/noArrayIndexKey: streamed lines are append-only in display order
            key={index}
            style={{ margin: 0, whiteSpace: 'pre-wrap' }}
          >
            {line.clean}
            {streaming && isLast && (
              <span
                aria-hidden="true"
                className="inline-block align-middle ms-1 animate-pulse motion-reduce:hidden"
                style={{
                  width: 2,
                  height: 15,
                  borderRadius: 1,
                  background: 'var(--fs-accent)',
                }}
              />
            )}
          </p>
        );
      })}
    </div>
  );
}

function CopyAnswerButton({ content }: { content: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard?.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in restricted contexts
    }
  }, [content]);

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      aria-label={copied ? 'התשובה הועתקה' : 'העתקת התשובה'}
      className="focus-ring inline-flex items-center justify-center active:scale-[0.98] motion-reduce:active:scale-100 transition-colors hover:bg-[var(--fs-overlay-hover)]"
      style={{
        minWidth: 44,
        minHeight: 44,
        borderRadius: 'var(--radius-full)',
        border: 'none',
        background: 'transparent',
        color: copied ? 'var(--fs-accent-text)' : 'var(--fs-muted)',
        cursor: 'pointer',
        marginBlock: -10,
        marginInlineEnd: -10,
      }}
    >
      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
    </button>
  );
}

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
        <button
          type="button"
          className="cta-secondary focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
          onClick={onSignIn}
        >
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
              className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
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
                  className="focus-ring text-start active:scale-[0.99] motion-reduce:active:scale-100"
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
                      <span className="kinetic-number" dir="ltr">
                        {conv.messages.length}
                      </span>{' '}
                      הודעות
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(conv.id)}
                  disabled={streaming}
                  aria-label={`מחיקת השיחה ${conv.title || 'שיחה חדשה'}`}
                  className="focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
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
  const reducedMotion = useReducedMotion();
  const availability = useAiAvailability();

  const [recoveryLogs, setRecoveryLogs] = useState<RecoveryLog[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<Conversation | null>(null);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

  // Another screen can hand over a ready-made question (e.g. a camera form
  // check report) via router state. It lands in the box, not sent: the
  // trainee reads it, adds a line if they like, and sends it themselves.
  const location = useLocation();
  const [input, setInput] = useState(() => {
    const prefill = (location.state as { prefill?: unknown } | null)?.prefill;
    return typeof prefill === 'string' ? prefill.slice(0, QUESTION_MAX_CHARS) : '';
  });
  const [consent, setConsent] = useState(() => hasAiShareConsent('coach'));
  // Consume the hand-over once: a refresh or "back" must not refill the box.
  // biome-ignore lint/correctness/useExhaustiveDependencies: run once on arrival.
  useEffect(() => {
    if ((location.state as { prefill?: unknown } | null)?.prefill) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, []);
  const [streaming, setStreaming] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [streamingReply, setStreamingReply] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showScrollPill, setShowScrollPill] = useState(false);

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
    logEndRef.current?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'end',
    });
  }, [reducedMotion]);

  const messages = activeConversation?.messages ?? [];
  const isEmpty = messages.length === 0 && !pendingQuestion;

  // Track whether the bottom of the chat log is visible to toggle the smooth scroll pill.
  useEffect(() => {
    if (isEmpty || typeof IntersectionObserver === 'undefined') {
      setShowScrollPill(false);
      return;
    }
    const sentinel = logEndRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setShowScrollPill(!entry.isIntersecting);
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isEmpty]);

  // Auto-grow composer textarea cleanly up to 136px.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (!input) {
      el.style.height = '48px';
      return;
    }
    el.style.height = 'auto';
    el.style.height = `${Math.min(136, Math.max(48, el.scrollHeight))}px`;
  }, [input]);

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

  const canSend = availability.available && !streaming && input.trim().length > 0;
  const loadLabel = LOAD_RECOMMENDATION_HE[aiContext.trainingLoadRecommendation];
  const isLoadAttention =
    aiContext.trainingLoadRecommendation === 'deload' ||
    aiContext.trainingLoadRecommendation === 'rest';

  return (
    <div
      className="min-h-screen min-h-[100dvh] flex flex-col"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
    >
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
                    dir="ltr"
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
                  <span
                    aria-hidden="true"
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 'var(--radius-full)',
                      background: isLoadAttention ? 'var(--fs-warn)' : 'var(--fs-accent)',
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontFamily: 'var(--font-body)',
                      fontSize: 14,
                      fontWeight: 700,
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
                    <strong className="kinetic-number" dir="ltr" style={{ color: 'var(--fs-ink)' }}>
                      {aiContext.readinessScore}/100
                    </strong>
                  </span>
                  {aiContext.streakDays > 0 && (
                    <span>
                      רצף:{' '}
                      <strong
                        className="kinetic-number"
                        dir="ltr"
                        style={{ color: 'var(--fs-ink)' }}
                      >
                        {aiContext.streakDays}
                      </strong>{' '}
                      ימים
                    </span>
                  )}
                  {aiContext.weeklyVolume > 0 && (
                    <span>
                      נפח שבועי:{' '}
                      <strong
                        className="kinetic-number"
                        dir="ltr"
                        style={{ color: 'var(--fs-ink)' }}
                      >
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
                        gap: 18,
                        paddingBlock: 6,
                      }}
                    >
                      <div className="flex items-start gap-3">
                        <span
                          aria-hidden="true"
                          className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
                          style={{
                            background: 'var(--fs-panel)',
                            color: 'var(--fs-accent)',
                            border: '1px solid var(--color-border)',
                          }}
                        >
                          <Sparkles size={20} />
                        </span>
                        <div style={{ display: 'grid', gap: 4, minWidth: 0 }}>
                          <h2
                            style={{
                              margin: 0,
                              fontFamily: 'var(--font-display)',
                              fontSize: 20,
                              fontWeight: 700,
                              letterSpacing: '-0.015em',
                              color: 'var(--fs-heading)',
                            }}
                          >
                            על מה נעבוד היום?
                          </h2>
                          <p
                            style={{
                              margin: 0,
                              fontFamily: 'var(--font-body)',
                              fontSize: 14,
                              lineHeight: 1.55,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            המאמן מכיר את האימונים, העומס, ההתאוששות ובדיקות הטכניקה מהמצלמה — בחרו
                            נושא להתחלה או שאלו בחופשיות.
                          </p>
                        </div>
                      </div>

                      {/* 2x2 athletic starter prompt cards */}
                      <div
                        className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
                        role="group"
                        aria-label="נושאי פתיחה למאמן"
                      >
                        {WELCOME_STARTERS.map(({ id, title, subtitle, prompt, icon: Icon }) => (
                          <button
                            key={id}
                            type="button"
                            disabled={streaming || !availability.available}
                            onClick={() => handlePickPrompt(prompt)}
                            className="focus-ring text-start flex items-start gap-3 p-3.5 rounded-2xl hover:bg-[var(--fs-surface-2)] active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 disabled:opacity-50 disabled:cursor-not-allowed"
                            style={{
                              minHeight: 68,
                              background: 'var(--fs-bg)',
                              border: '1px solid var(--color-border)',
                              cursor:
                                streaming || !availability.available ? 'not-allowed' : 'pointer',
                            }}
                          >
                            <span
                              aria-hidden="true"
                              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 mt-0.5"
                              style={{
                                background: 'var(--fs-surface)',
                                border: '1px solid var(--color-border)',
                                color: 'var(--fs-accent-text)',
                              }}
                            >
                              <Icon size={17} />
                            </span>
                            <span className="min-w-0 flex-1 flex flex-col gap-0.5">
                              <span
                                style={{
                                  fontFamily: 'var(--font-body)',
                                  fontSize: 14.5,
                                  fontWeight: 700,
                                  color: 'var(--fs-ink)',
                                  lineHeight: 1.35,
                                }}
                              >
                                {title}
                              </span>
                              <span
                                style={{
                                  fontFamily: 'var(--font-body)',
                                  fontSize: 12.5,
                                  color: 'var(--fs-muted)',
                                  lineHeight: 1.4,
                                }}
                              >
                                {subtitle}
                              </span>
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="space-y-2">
                        <span
                          style={{
                            display: 'block',
                            fontFamily: 'var(--font-body)',
                            fontSize: 12.5,
                            fontWeight: 600,
                            color: 'var(--fs-muted)',
                          }}
                        >
                          שאלות מהירות לפי הנתונים שלכם
                        </span>
                        <QuickPromptBar
                          context={aiContext}
                          stalledExercise={stalledExercise}
                          onSelect={handlePickPrompt}
                          disabled={streaming || !availability.available}
                          layout="wrap"
                        />
                      </div>
                    </div>
                  ) : (
                    <>
                      {messages.map((msg, idx) => {
                        const timeLabel = formatMessageTime(msg.timestamp);
                        return msg.role === 'user' ? (
                          <div
                            key={msg.id ?? `u-${idx}`}
                            style={{
                              maxWidth: '88%',
                              justifySelf: 'end',
                              padding: '12px 15px',
                              borderRadius: 'var(--radius-xl)',
                              borderEndEndRadius: 'var(--radius-sm)',
                              background:
                                'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
                              border:
                                '1px solid color-mix(in srgb, var(--fs-accent) 34%, var(--color-border))',
                              color: 'var(--fs-ink)',
                              fontFamily: 'var(--font-body)',
                              fontSize: 15,
                              lineHeight: 1.6,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            <p dir="auto" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                              <span className="sr-only">אתם: </span>
                              {msg.content}
                            </p>
                            {timeLabel && (
                              <span
                                className="kinetic-number block mt-1 text-end"
                                dir="ltr"
                                style={{
                                  fontSize: 11,
                                  color: 'var(--fs-muted)',
                                }}
                              >
                                {timeLabel}
                              </span>
                            )}
                          </div>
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
                              border: '1px solid var(--color-border)',
                              color: 'var(--fs-ink)',
                              fontFamily: 'var(--font-body)',
                              fontSize: 15,
                              lineHeight: 1.65,
                              overflowWrap: 'anywhere',
                            }}
                          >
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span
                                className="inline-flex items-center gap-1.5"
                                style={{
                                  fontSize: 12,
                                  fontWeight: 700,
                                  color: 'var(--fs-accent-text)',
                                }}
                              >
                                <Sparkles size={13} aria-hidden="true" />
                                מאמן AI
                                {timeLabel && (
                                  <span
                                    className="kinetic-number font-normal ms-1"
                                    dir="ltr"
                                    style={{ color: 'var(--fs-muted)', fontSize: 11 }}
                                  >
                                    {timeLabel}
                                  </span>
                                )}
                              </span>
                              <CopyAnswerButton content={msg.content} />
                            </div>
                            <span className="sr-only">המאמן: </span>
                            <FormattedCoachMessage text={msg.content} />
                            <AiAnswerFooter
                              surface="ai_coach"
                              subject={activeConversation?.title || 'strength_coach'}
                              question={messages[idx - 1]?.content ?? ''}
                              answer={msg.content}
                            />
                          </div>
                        );
                      })}

                      {pendingQuestion && (
                        <div
                          style={{
                            maxWidth: '88%',
                            justifySelf: 'end',
                            padding: '12px 15px',
                            borderRadius: 'var(--radius-xl)',
                            borderEndEndRadius: 'var(--radius-sm)',
                            background:
                              'color-mix(in srgb, var(--fs-accent) 16%, var(--fs-surface))',
                            border:
                              '1px solid color-mix(in srgb, var(--fs-accent) 34%, var(--color-border))',
                            color: 'var(--fs-ink)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 15,
                            lineHeight: 1.6,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          <p dir="auto" style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                            <span className="sr-only">אתם: </span>
                            {pendingQuestion}
                          </p>
                        </div>
                      )}

                      {streaming && (
                        <div
                          role="status"
                          aria-live="polite"
                          aria-busy="true"
                          style={{
                            width: '100%',
                            justifySelf: 'start',
                            padding: '14px 16px',
                            borderRadius: 'var(--radius-xl)',
                            borderEndStartRadius: 'var(--radius-sm)',
                            background: 'var(--fs-surface-2)',
                            border: '1px solid var(--color-border)',
                            color: 'var(--fs-ink)',
                            fontFamily: 'var(--font-body)',
                            fontSize: 15,
                            lineHeight: 1.65,
                            display: 'grid',
                            gap: 10,
                            overflowWrap: 'anywhere',
                          }}
                        >
                          <div className="flex items-center gap-2">
                            <Sparkles
                              size={14}
                              aria-hidden="true"
                              style={{ color: 'var(--fs-accent-text)', flexShrink: 0 }}
                            />
                            <span
                              style={{
                                fontSize: 12.5,
                                fontWeight: 700,
                                color: 'var(--fs-accent-text)',
                              }}
                            >
                              מאמן AI
                            </span>
                            <span
                              aria-hidden="true"
                              className="inline-flex items-center gap-1 ms-1"
                            >
                              <span
                                className="w-1.5 h-1.5 rounded-full animate-pulse motion-reduce:animate-none"
                                style={{ background: 'var(--fs-accent)' }}
                              />
                              <span
                                className="w-1.5 h-1.5 rounded-full animate-pulse motion-reduce:animate-none"
                                style={{
                                  background: 'var(--fs-accent)',
                                  animationDelay: '160ms',
                                }}
                              />
                              <span
                                className="w-1.5 h-1.5 rounded-full animate-pulse motion-reduce:animate-none"
                                style={{
                                  background: 'var(--fs-accent)',
                                  animationDelay: '320ms',
                                }}
                              />
                            </span>
                          </div>

                          {streamingReply ? (
                            <FormattedCoachMessage text={streamingReply} streaming />
                          ) : (
                            <div className="space-y-2.5 py-0.5">
                              <span
                                style={{
                                  display: 'block',
                                  fontSize: 13.5,
                                  color: 'var(--fs-muted)',
                                }}
                              >
                                המאמן מנתח את הנתונים ומנסח תשובה…
                              </span>
                              <div className="space-y-2" aria-hidden="true">
                                <div
                                  className="h-2.5 rounded-full animate-pulse motion-reduce:animate-none"
                                  style={{ width: '78%', background: 'var(--fs-surface)' }}
                                />
                                <div
                                  className="h-2.5 rounded-full animate-pulse motion-reduce:animate-none"
                                  style={{ width: '56%', background: 'var(--fs-surface)' }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  )}
                  <div ref={logEndRef} />
                </div>

                {/* Floating smooth scroll-to-bottom pill */}
                {!isEmpty && showScrollPill && (
                  <div
                    className="flex justify-center"
                    style={{
                      position: 'sticky',
                      bottom:
                        'calc(var(--nav-height, 0px) + env(safe-area-inset-bottom, 0px) + 128px)',
                      zIndex: 12,
                      pointerEvents: 'none',
                      marginBlock: -8,
                    }}
                  >
                    <button
                      type="button"
                      onClick={scrollToBottom}
                      className="focus-ring inline-flex items-center gap-1.5 px-4 active:scale-[0.98] motion-reduce:active:scale-100 transition-[background-color,transform] duration-150"
                      style={{
                        pointerEvents: 'auto',
                        minHeight: 44,
                        borderRadius: 'var(--radius-full)',
                        background: 'var(--fs-surface)',
                        border: '1px solid var(--fs-edge)',
                        boxShadow: 'var(--shadow-elevated)',
                        color: 'var(--fs-ink)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 13,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      <ChevronDown size={16} aria-hidden="true" />
                      להודעה האחרונה
                    </button>
                  </div>
                )}

                {/* Error banner with Retry */}
                {error && !streaming && (
                  <div
                    role="alert"
                    style={{
                      display: 'grid',
                      gap: 8,
                      padding: '12px 14px',
                      borderRadius: 'var(--radius-lg)',
                      background: 'var(--color-error-muted)',
                      border: '1px solid var(--color-error)',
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
                        className="cta-ghost focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                        style={{
                          justifySelf: 'start',
                          minHeight: 44,
                          paddingInline: 6,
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

                {/* Sticky consent disclosure + message composer */}
                <form
                  onSubmit={handleSubmit}
                  style={{
                    position: 'sticky',
                    bottom: 'calc(var(--nav-height, 0px) + env(safe-area-inset-bottom, 0px))',
                    zIndex: 10,
                    display: 'grid',
                    gap: 10,
                    marginInline: -18,
                    marginBottom: -18,
                    paddingInline: 18,
                    paddingTop: 12,
                    paddingBottom: 'calc(14px + env(safe-area-inset-bottom, 0px))',
                    background: 'var(--fs-surface)',
                    borderTop: '1px solid var(--color-border)',
                    borderEndStartRadius: 'var(--radius-2xl)',
                    borderEndEndRadius: 'var(--radius-2xl)',
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor={`${uid}-input`}
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: 'var(--fs-ink)',
                      }}
                    >
                      השאלה שלכם למאמן
                    </label>
                    {input.length >= QUESTION_MAX_CHARS * 0.8 && (
                      <span
                        className="kinetic-number"
                        dir="ltr"
                        style={{
                          fontSize: 12,
                          fontWeight: 600,
                          color:
                            input.length >= QUESTION_MAX_CHARS
                              ? 'var(--color-error-fg)'
                              : 'var(--fs-muted)',
                        }}
                      >
                        {input.length}/{QUESTION_MAX_CHARS}
                      </span>
                    )}
                  </div>

                  {!consent && (
                    <p
                      id={consentId}
                      style={{
                        margin: 0,
                        padding: '10px 12px',
                        borderRadius: 'var(--radius-lg)',
                        background: 'color-mix(in srgb, var(--fs-accent) 10%, var(--fs-surface))',
                        border: '1px solid var(--color-border)',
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
                      rows={1}
                      dir="auto"
                      maxLength={QUESTION_MAX_CHARS}
                      value={input}
                      disabled={!availability.available}
                      onChange={(e) => setInput(e.target.value)}
                      onKeyDown={handleTextareaKeyDown}
                      placeholder="שאלו על אימון היום, טכניקה, עומסים או התאוששות…"
                      aria-label="השאלה שלכם למאמן"
                      aria-describedby={consent ? undefined : consentId}
                      className="focus-ring"
                      style={{
                        flex: 1,
                        minHeight: 48,
                        maxHeight: 136,
                        padding: '11px 14px',
                        borderRadius: 'var(--radius-xl)',
                        border: '1px solid var(--color-border-strong)',
                        background: 'var(--fs-bg)',
                        color: 'var(--fs-ink)',
                        fontFamily: 'var(--font-body)',
                        fontSize: 15,
                        lineHeight: 1.5,
                        resize: 'none',
                        textAlign: 'start',
                        overflowY: 'auto',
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
                          border: '1px solid var(--color-error)',
                          background: 'var(--color-error-muted)',
                          color: 'var(--color-error-fg)',
                          fontFamily: 'var(--font-body)',
                          fontSize: 14,
                          fontWeight: 700,
                          cursor: 'pointer',
                          flexShrink: 0,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <Square size={14} aria-hidden="true" />
                        עצירה
                      </button>
                    ) : (
                      <SendHaloButton
                        ref={sendBtnRef}
                        canSend={canSend}
                        fillRatio={Math.min(1, input.trim().length / 18)}
                        label={consent ? 'שליחה' : 'אישור ושליחה'}
                        ariaDescribedBy={consent ? undefined : consentId}
                      />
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
