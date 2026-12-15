// ============================================================================
// useAiCoachChat — State machine, streaming, persistence & scroll hook
// ============================================================================

import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useData } from '../../../contexts/DataContext';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { progressAnswer, strengthSnapshot } from '../../../pages/progress/progressMetrics';
import { grantAiShareConsent, hasAiShareConsent } from '../../../services/ai/aiConsent';
import {
  type Conversation,
  createConversation,
  deleteConversation,
  getAllConversations,
  getCurrentConversation,
} from '../../../services/ai/chat';
import { buildContext, buildSystemPrompt } from '../../../services/ai/contextBuilder';
import { type ChatMessage, streamAiChat } from '../../../services/ai/core';
import { humanizeAIError } from '../../../services/ai/errorMessages';
import { useAiAvailability } from '../../../services/ai/useAiAvailability';
import { type RecoveryLog, getRecoveryLogsByDateRange } from '../../../services/bodyStatsService';
import { toLocalDateStr, todayStr } from '../../../utils/dateUtils';
import { logger } from '../../../utils/logger';
import {
  MAX_HISTORY_MESSAGES,
  QUESTION_MAX_CHARS,
  isAbortError,
  persistAndSyncConversation,
  setCurrentConversationId,
  stampMessage,
} from './coachHelpers';

interface CoachChatState {
  recoveryLogs: RecoveryLog[];
  conversations: Conversation[];
  activeConversation: Conversation | null;
  mobileHistoryOpen: boolean;
  input: string;
  consent: boolean;
  streaming: boolean;
  pendingQuestion: string | null;
  streamingReply: string;
  error: string | null;
  showScrollPill: boolean;
}

type CoachChatAction =
  | { type: 'SET_RECOVERY_LOGS'; logs: RecoveryLog[] }
  | { type: 'HYDRATE_CONVERSATIONS'; all: Conversation[]; active: Conversation | null }
  | { type: 'TOGGLE_MOBILE_HISTORY'; open?: boolean }
  | { type: 'SET_INPUT'; input: string }
  | { type: 'GRANT_CONSENT' }
  | { type: 'START_STREAM'; question: string }
  | { type: 'STREAM_DELTA'; reply: string }
  | { type: 'STREAM_COMMIT'; conversation: Conversation }
  | { type: 'STREAM_ABORTED'; restoredInput?: string }
  | { type: 'STREAM_ERROR'; error: string }
  | { type: 'STREAM_END' }
  | { type: 'NEW_CHAT' }
  | { type: 'SELECT_CONVERSATION'; conversation: Conversation }
  | { type: 'DELETE_CONVERSATION'; id: string; nextActive: Conversation | null }
  | { type: 'SET_SHOW_SCROLL_PILL'; show: boolean };

function createInitialChatState(prefill: string): CoachChatState {
  return {
    recoveryLogs: [],
    conversations: [],
    activeConversation: null,
    mobileHistoryOpen: false,
    input: prefill,
    consent: hasAiShareConsent('coach'),
    streaming: false,
    pendingQuestion: null,
    streamingReply: '',
    error: null,
    showScrollPill: false,
  };
}

function coachChatReducer(state: CoachChatState, action: CoachChatAction): CoachChatState {
  switch (action.type) {
    case 'SET_RECOVERY_LOGS':
      return { ...state, recoveryLogs: action.logs };
    case 'HYDRATE_CONVERSATIONS':
      return {
        ...state,
        conversations: action.all,
        activeConversation: action.active,
      };
    case 'TOGGLE_MOBILE_HISTORY':
      return {
        ...state,
        mobileHistoryOpen: action.open ?? !state.mobileHistoryOpen,
      };
    case 'SET_INPUT':
      return { ...state, input: action.input };
    case 'GRANT_CONSENT':
      return { ...state, consent: true };
    case 'START_STREAM':
      return {
        ...state,
        input: '',
        pendingQuestion: action.question,
        streamingReply: '',
        error: null,
        streaming: true,
      };
    case 'STREAM_DELTA':
      return { ...state, streamingReply: action.reply };
    case 'STREAM_COMMIT':
      return {
        ...state,
        activeConversation: action.conversation,
        conversations: [
          action.conversation,
          ...state.conversations.filter((c) => c.id !== action.conversation.id),
        ],
        pendingQuestion: null,
        streamingReply: '',
      };
    case 'STREAM_ABORTED':
      return {
        ...state,
        input: action.restoredInput !== undefined ? action.restoredInput : state.input,
        pendingQuestion: null,
        streamingReply: '',
      };
    case 'STREAM_ERROR':
      return { ...state, error: action.error };
    case 'STREAM_END':
      return { ...state, streaming: false };
    case 'NEW_CHAT':
      return {
        ...state,
        activeConversation: null,
        pendingQuestion: null,
        streamingReply: '',
        error: null,
        mobileHistoryOpen: false,
      };
    case 'SELECT_CONVERSATION':
      return {
        ...state,
        activeConversation: action.conversation,
        pendingQuestion: null,
        streamingReply: '',
        error: null,
        mobileHistoryOpen: false,
      };
    case 'DELETE_CONVERSATION': {
      const remaining = state.conversations.filter((c) => c.id !== action.id);
      return {
        ...state,
        conversations: remaining,
        activeConversation:
          state.activeConversation?.id === action.id ? action.nextActive : state.activeConversation,
      };
    }
    case 'SET_SHOW_SCROLL_PILL':
      return state.showScrollPill === action.show
        ? state
        : { ...state, showScrollPill: action.show };
    default:
      return state;
  }
}

export function useAiCoachChat() {
  const navigate = useNavigate();
  const location = useLocation();
  const { sessions } = useData();
  const reducedMotion = useReducedMotion();
  const availability = useAiAvailability();

  const initialPrefill = (() => {
    const prefill = (location.state as { prefill?: unknown } | null)?.prefill;
    return typeof prefill === 'string' ? prefill.slice(0, QUESTION_MAX_CHARS) : '';
  })();

  const [state, dispatch] = useReducer(coachChatReducer, initialPrefill, createInitialChatState);
  const {
    recoveryLogs,
    conversations,
    activeConversation,
    mobileHistoryOpen,
    input,
    consent,
    streaming,
    pendingQuestion,
    streamingReply,
    error,
    showScrollPill,
  } = state;

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const prefillConsumedRef = useRef(false);
  const sendBtnRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const logEndRef = useRef<HTMLDivElement>(null);
  const activeConvRef = useRef<Conversation | null>(activeConversation);
  const conversationsRef = useRef<Conversation[]>(conversations);

  useLayoutEffect(() => {
    activeConvRef.current = activeConversation;
    conversationsRef.current = conversations;
  }, [activeConversation, conversations]);

  // Consume prefill router state once so refresh/back doesn't refill the box.
  useEffect(() => {
    if (prefillConsumedRef.current) return;
    if ((location.state as { prefill?: unknown } | null)?.prefill) {
      prefillConsumedRef.current = true;
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  // Load recent recovery logs (last 14 days).
  useEffect(() => {
    let active = true;
    const start = new Date();
    start.setDate(start.getDate() - 14);
    void getRecoveryLogsByDateRange(toLocalDateStr(start), todayStr())
      .then((logs) => {
        if (active) dispatch({ type: 'SET_RECOVERY_LOGS', logs });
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
        const resolved = current ?? all[0] ?? null;
        if (!current && all[0]) {
          setCurrentConversationId(all[0].id);
        }
        dispatch({ type: 'HYDRATE_CONVERSATIONS', all, active: resolved });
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

  // Track whether the bottom of the chat log is visible to toggle the scroll pill.
  useEffect(() => {
    if (isEmpty || typeof IntersectionObserver === 'undefined') {
      dispatch({ type: 'SET_SHOW_SCROLL_PILL', show: false });
      return;
    }
    const sentinel = logEndRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          dispatch({ type: 'SET_SHOW_SCROLL_PILL', show: !entry.isIntersecting });
        }
      },
      { threshold: 0.1 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [isEmpty]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const handleNewChat = useCallback(() => {
    if (streaming) return;
    setCurrentConversationId(null);
    dispatch({ type: 'NEW_CHAT' });
    inputRef.current?.focus();
  }, [streaming]);

  const handleSelectConversation = useCallback(
    (conv: Conversation) => {
      if (streaming) return;
      setCurrentConversationId(conv.id);
      dispatch({ type: 'SELECT_CONVERSATION', conversation: conv });
    },
    [streaming]
  );

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      if (streaming) return;
      try {
        await deleteConversation(id);
        const remaining = conversationsRef.current.filter((c) => c.id !== id);
        const replacement = remaining[0] ?? null;
        if (activeConvRef.current?.id === id) {
          setCurrentConversationId(replacement?.id ?? null);
        }
        dispatch({ type: 'DELETE_CONVERSATION', id, nextActive: replacement });
      } catch (err) {
        logger.ai.error('Failed to delete AI conversation', err);
      }
    },
    [streaming]
  );

  const runPrompt = useCallback(
    async (rawQuestion: string) => {
      const q = rawQuestion.trim().slice(0, QUESTION_MAX_CHARS);
      if (!q || streaming || !availability.available || !mountedRef.current) return;

      if (!consent) {
        grantAiShareConsent('coach');
        dispatch({ type: 'GRANT_CONSENT' });
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      dispatch({ type: 'START_STREAM', question: q });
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
              dispatch({ type: 'STREAM_DELTA', reply: streamed });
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

        if (mountedRef.current) {
          dispatch({ type: 'STREAM_COMMIT', conversation: updatedConv });
          requestAnimationFrame(scrollToBottom);
        }
      } catch (err) {
        if (!mountedRef.current) return;
        if (isAbortError(err, controller.signal)) {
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
                dispatch({ type: 'STREAM_COMMIT', conversation: updatedConv });
              }
            } catch (saveErr) {
              logger.ai.warn('Failed to persist stopped conversation', saveErr);
              dispatch({ type: 'STREAM_ABORTED' });
            }
          } else {
            dispatch({ type: 'STREAM_ABORTED', restoredInput: q });
          }
          return;
        }
        logger.ai.error('AI Coach streaming failed', err);
        dispatch({ type: 'STREAM_ERROR', error: humanizeAIError(err) });
      } finally {
        if (abortRef.current === controller) {
          abortRef.current = null;
        }
        if (mountedRef.current) {
          dispatch({ type: 'STREAM_END' });
        }
      }
    },
    [aiContext, availability.available, consent, scrollToBottom, streaming]
  );

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      void runPrompt(input);
    },
    [input, runPrompt]
  );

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
      dispatch({ type: 'SET_INPUT', input: prompt });
      sendBtnRef.current?.focus();
    },
    [availability.available, consent, runPrompt, streaming]
  );

  const handleTextareaKeyDown = useCallback(
    (e: KeyboardEvent<HTMLTextAreaElement>) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (input.trim() && !streaming && availability.available) {
          void runPrompt(input);
        }
      }
    },
    [availability.available, input, runPrompt, streaming]
  );

  const handleChangeInput = useCallback((value: string) => {
    dispatch({ type: 'SET_INPUT', input: value });
  }, []);

  const toggleMobileHistory = useCallback((open?: boolean) => {
    dispatch({ type: 'TOGGLE_MOBILE_HISTORY', open });
  }, []);

  const canSend = availability.available && !streaming && input.trim().length > 0;

  return {
    availability,
    aiContext,
    stalledExercise,
    conversations,
    activeConversation,
    mobileHistoryOpen,
    input,
    consent,
    streaming,
    pendingQuestion,
    streamingReply,
    error,
    showScrollPill,
    messages,
    isEmpty,
    canSend,
    sendBtnRef,
    inputRef,
    logEndRef,
    goBack,
    scrollToBottom,
    handleStop,
    handleNewChat,
    handleSelectConversation,
    handleDeleteConversation,
    handleSubmit,
    handleRetry,
    handlePickPrompt,
    handleTextareaKeyDown,
    handleChangeInput,
    toggleMobileHistory,
  };
}
