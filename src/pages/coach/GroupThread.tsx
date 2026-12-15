// ============================================================================
// GROUP THREAD — group chat screen (shared by coach and member roles)
// ============================================================================

import { Fragment, useCallback, useEffect, useReducer, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import EmptyState from '../../components/ui/EmptyState';
import { showToast } from '../../components/ui/GlobalToast';
import { useAuth } from '../../contexts/AuthContext';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import {
  getGroupThreadPage,
  listGroupThreads,
  markGroupThreadRead,
  sendGroupMessage,
} from '../../services/coach/groupMessageService';
import { getProfilesByIds } from '../../services/coach/profileService';
import { subscribeToGroupThread } from '../../services/coach/realtime';
import type { GroupMessage } from '../../types/coach';
import { ThreadBubble } from './ThreadBubble';
import { ThreadComposer } from './ThreadComposer';
import { DayDivider } from './ThreadDayDivider';
import { TypingDots } from './TypingDots';
import { CoachPage, ListSkeleton, SectionError } from './_shared';
import { isSameLocalDay } from './messageTime';

interface Props {
  viewer: 'coach' | 'member';
}

interface GroupThreadState {
  messages: GroupMessage[];
  groupName: string;
  senderNames: Map<string, string>;
  body: string;
  loading: boolean;
  sending: boolean;
  error: boolean;
  sendError: boolean;
  hasMore: boolean;
  loadingEarlier: boolean;
  liveAnnouncement: string;
}

const INITIAL_STATE: GroupThreadState = {
  messages: [],
  groupName: 'קבוצה',
  senderNames: new Map(),
  body: '',
  loading: true,
  sending: false,
  error: false,
  sendError: false,
  hasMore: false,
  loadingEarlier: false,
  liveAnnouncement: '',
};

type GroupThreadAction =
  | { type: 'loadStart' }
  | { type: 'loaded'; messages: GroupMessage[]; hasMore: boolean; groupName?: string }
  | { type: 'loadError' }
  | { type: 'mergeNames'; entries: [string, string][] }
  | { type: 'setBody'; value: string }
  | { type: 'loadEarlierStart' }
  | { type: 'prependMessages'; messages: GroupMessage[]; hasMore: boolean }
  | { type: 'loadEarlierEnd' }
  | { type: 'appendLive'; message: GroupMessage; announce: boolean }
  | { type: 'sendStart'; optimistic: GroupMessage }
  | { type: 'sendFailed'; tempId: string; restoreText: string }
  | { type: 'reconcile'; latest: GroupMessage[] }
  | { type: 'sendDone' };

function groupThreadReducer(state: GroupThreadState, action: GroupThreadAction): GroupThreadState {
  switch (action.type) {
    case 'loadStart':
      return { ...state, error: false };
    case 'loaded':
      return {
        ...state,
        messages: action.messages,
        hasMore: action.hasMore,
        groupName: action.groupName ?? state.groupName,
        loading: false,
        error: false,
      };
    case 'loadError':
      return { ...state, error: true, loading: false };
    case 'mergeNames': {
      const next = new Map(state.senderNames);
      for (const [id, name] of action.entries) next.set(id, name);
      return { ...state, senderNames: next };
    }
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

export default function GroupThread({ viewer }: Props) {
  const { groupId = '' } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const me = user?.id ?? '';

  const [state, dispatch] = useReducer(groupThreadReducer, INITIAL_STATE);
  const endRef = useRef<HTMLDivElement | null>(null);
  const didScrollRef = useRef(false);
  const prependingRef = useRef(false);
  const knownSendersRef = useRef<Set<string>>(new Set());
  const reduced = useReducedMotion();

  const resolveNames = useCallback(async (ids: string[]) => {
    if (ids.length === 0) return;
    const map = await getProfilesByIds(ids);
    const entries: [string, string][] = [];
    for (const [id, profile] of map) {
      entries.push([id, profile.displayName ?? 'משתתף']);
    }
    if (entries.length > 0) dispatch({ type: 'mergeNames', entries });
  }, []);

  const load = useCallback(
    async (isStale: () => boolean = () => false) => {
      if (!groupId) return;
      dispatch({ type: 'loadStart' });
      try {
        const [page, summaries] = await Promise.all([
          getGroupThreadPage(groupId),
          listGroupThreads(viewer, { throwOnError: true }),
        ]);
        if (isStale()) return;
        const summary = summaries.find((s) => s.groupId === groupId);
        dispatch({
          type: 'loaded',
          messages: page.messages,
          hasMore: page.hasMore,
          groupName: summary?.name,
        });

        const senderSet = new Set<string>();
        for (const msg of page.messages) {
          if (msg.senderId !== me) senderSet.add(msg.senderId);
        }
        knownSendersRef.current = senderSet;
        void resolveNames(Array.from(senderSet));

        await markGroupThreadRead(groupId, viewer);
        window.dispatchEvent(new Event('coach:unread-refresh'));
      } catch {
        if (!isStale()) dispatch({ type: 'loadError' });
      }
    },
    [groupId, viewer, me, resolveNames]
  );

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    void load(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [groupId, load]);

  const loadEarlier = async () => {
    const oldest = state.messages.find((m) => !m.id.startsWith('temp-'))?.createdAt;
    if (!oldest || state.loadingEarlier) return;
    dispatch({ type: 'loadEarlierStart' });
    prependingRef.current = true;
    const prevHeight = document.documentElement.scrollHeight;
    const prevY = window.scrollY;
    try {
      const page = await getGroupThreadPage(groupId, oldest);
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
    if (!groupId) return;
    let markReadTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeToGroupThread(groupId, (msg) => {
      const isIncoming = msg.senderId !== me;
      dispatch({ type: 'appendLive', message: msg, announce: isIncoming });

      if (isIncoming) {
        if (!knownSendersRef.current.has(msg.senderId)) {
          knownSendersRef.current.add(msg.senderId);
          void resolveNames([msg.senderId]);
        }
        if (markReadTimer !== null) clearTimeout(markReadTimer);
        markReadTimer = setTimeout(() => {
          void markGroupThreadRead(groupId, viewer).then(() =>
            window.dispatchEvent(new Event('coach:unread-refresh'))
          );
        }, 1500);
      }
    });
    return () => {
      unsub();
      if (markReadTimer !== null) clearTimeout(markReadTimer);
    };
  }, [groupId, viewer, me, resolveNames]);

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
    const optimistic: GroupMessage = {
      id: tempId,
      groupId,
      senderId: me,
      body: text,
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: 'sendStart', optimistic });

    const { error: sendErr } = await sendGroupMessage(groupId, text);
    if (sendErr) {
      dispatch({ type: 'sendFailed', tempId, restoreText: text });
      return;
    }
    try {
      const page = await getGroupThreadPage(groupId);
      dispatch({ type: 'reconcile', latest: page.messages });
    } catch {
      // Keep the optimistic bubble; realtime will catch up.
    }
    dispatch({ type: 'sendDone' });
  };

  return (
    <CoachPage title={state.groupName} subtitle="צ׳אט קבוצתי">
      <output aria-live="polite" aria-atomic="true" className="sr-only">
        {state.liveAnnouncement}
      </output>

      <div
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
          <SectionError onRetry={() => void load()} />
        ) : state.messages.length === 0 ? (
          <EmptyState
            illustration="notes"
            title="אין הודעות עדיין"
            description="כתבו את ההודעה הראשונה לקבוצה."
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
              const mine = msg.senderId === me;
              const senderLabel = !mine ? (state.senderNames.get(msg.senderId) ?? 'משתתף') : null;
              const prev = i > 0 ? state.messages[i - 1] : null;
              const showDivider =
                !prev || !isSameLocalDay(msg.createdAt ?? '', prev.createdAt ?? '');

              return (
                <Fragment key={msg.id}>
                  {showDivider && <DayDivider iso={msg.createdAt} />}
                  <ThreadBubble
                    body={msg.body}
                    createdAt={msg.createdAt}
                    mine={mine}
                    reduced={reduced}
                    senderLabel={senderLabel}
                    ariaLabel={mine ? 'הודעה שנשלחה' : `הודעה מ${senderLabel}`}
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
        placeholder="כתבו הודעה…"
        onChange={(value) => dispatch({ type: 'setBody', value })}
        onSend={() => void handleSend()}
      />
    </CoachPage>
  );
}
