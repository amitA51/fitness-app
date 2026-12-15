// ============================================================================
// MESSAGE THREAD — async coach<->client conversation (shared by both roles)
// ============================================================================

import { Fragment, useCallback, useEffect, useReducer, useRef } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { showToast } from '../../components/ui/GlobalToast';
import { Z_INDEX } from '../../constants/zIndex';
import { useAuth } from '../../contexts/AuthContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { getThreadPage, markThreadRead, sendMessage } from '../../services/coach/messageService';
import { getProfilesByIds } from '../../services/coach/profileService';
import { subscribeToThread } from '../../services/coach/realtime';
import type { Message } from '../../types/coach';
import { ThreadBubble } from './ThreadBubble';
import { ThreadComposer } from './ThreadComposer';
import { DayDivider } from './ThreadDayDivider';
import { TypingDots } from './TypingDots';
import { CoachPage, ListSkeleton } from './_shared';
import { isSameLocalDay } from './messageTime';
import type { QuickReplyCategory } from './quickReplyUtils';
import { useAsyncData } from './useAsyncData';

/**
 * Sticky shell header for this screen only: the CoachPage <header> whose next
 * sibling holds the thread. Opaque so bubbles scroll under it, not through it.
 */
const THREAD_HEADER_CSS = `header:has(+ div [data-message-thread]) {
  position: sticky;
  top: 0;
  z-index: ${Z_INDEX.sticky};
  background: var(--fs-bg);
}`;

interface ThreadState {
  messages: Message[];
  body: string;
  loading: boolean;
  sending: boolean;
  error: boolean;
  sendError: boolean;
  hasMore: boolean;
  loadingEarlier: boolean;
  liveAnnouncement: string;
}

const INITIAL_THREAD_STATE: ThreadState = {
  messages: [],
  body: '',
  loading: true,
  sending: false,
  error: false,
  sendError: false,
  hasMore: false,
  loadingEarlier: false,
  liveAnnouncement: '',
};

type ThreadAction =
  | { type: 'loadStart' }
  | { type: 'loaded'; messages: Message[]; hasMore: boolean }
  | { type: 'loadError' }
  | { type: 'setBody'; value: string }
  | { type: 'loadEarlierStart' }
  | { type: 'prependMessages'; messages: Message[]; hasMore: boolean }
  | { type: 'loadEarlierEnd' }
  | { type: 'appendLive'; message: Message; announce: boolean }
  | { type: 'sendStart'; optimistic: Message }
  | { type: 'sendFailed'; tempId: string; restoreText: string }
  | { type: 'reconcile'; latest: Message[] }
  | { type: 'sendDone' };

function threadReducer(state: ThreadState, action: ThreadAction): ThreadState {
  switch (action.type) {
    case 'loadStart':
      return { ...state, error: false };
    case 'loaded':
      return {
        ...state,
        messages: action.messages,
        hasMore: action.hasMore,
        loading: false,
        error: false,
      };
    case 'loadError':
      return { ...state, error: true, loading: false };
    case 'setBody':
      return { ...state, body: action.value, sendError: false };
    case 'loadEarlierStart':
      return { ...state, loadingEarlier: true };
    case 'prependMessages': {
      const ids = new Set(state.messages.map((m) => m.id));
      const fresh = action.messages.filter((m) => !ids.has(m.id));
      return {
        ...state,
        messages: [...fresh, ...state.messages],
        hasMore: action.hasMore,
      };
    }
    case 'loadEarlierEnd':
      return { ...state, loadingEarlier: false };
    case 'appendLive': {
      const exists = state.messages.some((x) => x.id === action.message.id);
      return {
        ...state,
        messages: exists ? state.messages : [...state.messages, action.message],
        liveAnnouncement: action.announce ? 'הודעה חדשה התקבלה' : state.liveAnnouncement,
      };
    }
    case 'sendStart':
      return {
        ...state,
        sending: true,
        sendError: false,
        body: '',
        messages: [...state.messages, action.optimistic],
      };
    case 'sendFailed':
      return {
        ...state,
        sending: false,
        sendError: true,
        body: action.restoreText,
        messages: state.messages.filter((x) => x.id !== action.tempId),
      };
    case 'reconcile': {
      const ids = new Set(action.latest.map((m) => m.id));
      const firstAt = action.latest[0]?.createdAt ?? '';
      const older = state.messages.filter(
        (m) => !ids.has(m.id) && !m.id.startsWith('temp-') && (m.createdAt ?? '') < firstAt
      );
      return { ...state, messages: [...older, ...action.latest] };
    }
    case 'sendDone':
      return { ...state, sending: false };
  }
}

export default function MessageThread({ viewer }: { viewer: 'coach' | 'trainee' }) {
  const { otherId = '' } = useParams<{ otherId: string }>();
  const location = useLocation();
  const triageContext = (location.state as { triageContext?: QuickReplyCategory } | null)
    ?.triageContext;
  const { user } = useAuth();
  const me = user?.id ?? '';
  const coachId = viewer === 'coach' ? me : otherId;
  const clientId = viewer === 'coach' ? otherId : me;

  const [state, dispatch] = useReducer(threadReducer, INITIAL_THREAD_STATE);
  const endRef = useRef<HTMLDivElement | null>(null);
  const didScrollRef = useRef(false);
  const prependingRef = useRef(false);
  const reduced = useReducedMotion();

  const { data: otherName } = useAsyncData<string | null>(
    () =>
      otherId
        ? getProfilesByIds([otherId])
            .then((profiles) => profiles.get(otherId)?.displayName ?? null)
            .catch(() => null)
        : Promise.resolve(null),
    null,
    [otherId]
  );
  const threadTitle = otherName ?? (viewer === 'coach' ? 'שיחה עם מתאמן' : 'שיחה עם המאמן');

  const load = useCallback(
    async (isStale: () => boolean = () => false) => {
      if (!coachId || !clientId) return;
      dispatch({ type: 'loadStart' });
      try {
        const page = await getThreadPage(coachId, clientId);
        if (isStale()) return;
        dispatch({ type: 'loaded', messages: page.messages, hasMore: page.hasMore });
        await markThreadRead(coachId, clientId);
        window.dispatchEvent(new Event('coach:unread-refresh'));
      } catch {
        if (!isStale()) dispatch({ type: 'loadError' });
      }
    },
    [coachId, clientId]
  );

  const loadEarlier = async () => {
    const oldest = state.messages.find((m) => !m.id.startsWith('temp-'))?.createdAt;
    if (!oldest || state.loadingEarlier) return;
    dispatch({ type: 'loadEarlierStart' });
    prependingRef.current = true;
    const prevHeight = document.documentElement.scrollHeight;
    const prevY = window.scrollY;
    try {
      const page = await getThreadPage(coachId, clientId, oldest);
      dispatch({ type: 'prependMessages', messages: page.messages, hasMore: page.hasMore });
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const delta = document.documentElement.scrollHeight - prevHeight;
          if (delta > 0) window.scrollTo({ top: prevY + delta });
        })
      );
    } catch {
      prependingRef.current = false;
      showToast('טעינת ההודעות הקודמות נכשלה', 'error');
    } finally {
      dispatch({ type: 'loadEarlierEnd' });
    }
  };

  useEffect(() => {
    if (!coachId || !clientId) return;
    let cancelled = false;
    void load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [coachId, clientId, load]);

  useEffect(() => {
    if (!coachId || !clientId) return;
    return subscribeToThread(coachId, clientId, (msg) => {
      const isIncoming = msg.senderId !== me;
      dispatch({ type: 'appendLive', message: msg, announce: isIncoming });
      if (isIncoming) {
        void markThreadRead(coachId, clientId).then(() =>
          window.dispatchEvent(new Event('coach:unread-refresh'))
        );
      }
    });
  }, [coachId, clientId, me]);

  useEffect(() => {
    if (state.messages.length === 0) return;
    if (prependingRef.current) {
      prependingRef.current = false;
      return;
    }
    const behavior: ScrollBehavior = reduced || !didScrollRef.current ? 'auto' : 'smooth';
    didScrollRef.current = true;
    endRef.current?.scrollIntoView({ behavior });
  }, [state.messages, reduced]);

  const handleSend = async () => {
    const text = state.body.trim();
    if (!text || state.sending) return;
    const tempId = `temp-${Date.now()}`;
    const optimistic: Message = {
      id: tempId,
      coachId,
      clientId,
      senderId: me,
      body: text,
      attachments: [],
      readAt: null,
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: 'sendStart', optimistic });

    const { error } = await sendMessage(coachId, clientId, text);
    if (error) {
      dispatch({ type: 'sendFailed', tempId, restoreText: text });
      return;
    }
    try {
      const page = await getThreadPage(coachId, clientId);
      dispatch({ type: 'reconcile', latest: page.messages });
    } catch {
      // Keep the optimistic bubble; the realtime subscription will catch up.
    }
    dispatch({ type: 'sendDone' });
  };

  return (
    <CoachPage title={threadTitle}>
      <style>{THREAD_HEADER_CSS}</style>
      <output aria-live="polite" aria-atomic="true" className="sr-only">
        {state.liveAnnouncement}
      </output>
      <div
        data-message-thread=""
        className="flex flex-col gap-2 min-h-[50dvh]"
        style={{
          paddingBottom:
            viewer === 'coach'
              ? 'calc(132px + env(safe-area-inset-bottom))'
              : 'calc(72px + env(safe-area-inset-bottom))',
        }}
      >
        {state.loading ? (
          <ListSkeleton rows={4} />
        ) : state.error ? (
          <EmptyState
            illustration="error"
            title="טעינת ההודעות נכשלה"
            description="בדקו את החיבור ונסו שוב."
            action={{ label: 'נסו שוב', onClick: () => void load() }}
          />
        ) : state.messages.length === 0 ? (
          <EmptyState
            illustration="notes"
            title="אין הודעות עדיין"
            description="כתבו את ההודעה הראשונה."
          />
        ) : (
          <>
            {state.hasMore && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                isLoading={state.loadingEarlier}
                onClick={() => void loadEarlier()}
                className="self-center"
                aria-label="טעינת הודעות קודמות"
              >
                הצגת הודעות קודמות
              </Button>
            )}
            {state.messages.map((msg, i) => {
              const prev = i > 0 ? state.messages[i - 1] : null;
              const showDivider =
                !prev || !isSameLocalDay(msg.createdAt ?? '', prev.createdAt ?? '');
              const mine = msg.senderId === me;
              const read = msg.readAt !== null;
              const ariaLabel = mine
                ? read
                  ? 'הודעה שנשלחה, נקראה'
                  : 'הודעה שנשלחה'
                : 'הודעה שהתקבלה';
              return (
                <Fragment key={msg.id}>
                  {showDivider && <DayDivider iso={msg.createdAt} />}
                  <ThreadBubble
                    body={msg.body}
                    createdAt={msg.createdAt}
                    mine={mine}
                    reduced={reduced}
                    read={read}
                    ariaLabel={ariaLabel}
                  />
                </Fragment>
              );
            })}
            {state.sending && (
              <div className="ms-auto me-0">
                <TypingDots />
              </div>
            )}
          </>
        )}
        <div ref={endRef} />
      </div>

      <ThreadComposer
        body={state.body}
        sending={state.sending}
        sendError={state.sendError}
        showQuickReplies={viewer === 'coach'}
        triageContext={triageContext}
        placeholder="הקלידו הודעה…"
        onChange={(value) => dispatch({ type: 'setBody', value })}
        onSend={() => void handleSend()}
      />
    </CoachPage>
  );
}
