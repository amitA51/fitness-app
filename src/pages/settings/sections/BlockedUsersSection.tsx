// ============================================================================
// SETTINGS · BLOCKED USERS — משתמשים חסומים
//
// Lists the people the current user has blocked (listBlockedUsers) and lets
// them unblock each one (unblockUser) with optimistic removal. Matches the
// settings section-card idiom (SectionLabel + settings-surface-card).
//
// All four data states: loading / empty ("לא חסמתם אף אחד") / error / success.
// RTL Hebrew-first. Fresh Steel / Obsidian design system.
// ============================================================================

import { Loader2, UserX } from 'lucide-react';
import { useCallback, useEffect, useReducer, useRef } from 'react';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { SkeletonBox } from '../../../components/ui/SkeletonLoader';
import { listBlockedUsers, unblockUser } from '../../../services/community/communityService';
import type { BlockedUser } from '../../../services/community/types';
import '../settings.css';

const HELPER_STYLE: React.CSSProperties = {
  fontFamily: 'var(--font-body)',
  fontSize: 14,
  color: 'var(--fs-muted)',
  margin: 0,
  lineHeight: 1.5,
};

const ROW_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
  paddingBlock: 12,
};

type LoadState = 'loading' | 'error' | 'ready';

interface BlockedState {
  loadState: LoadState;
  users: BlockedUser[];
  pendingId: string | null;
  rowError: string | null;
}

type BlockedAction =
  | { type: 'load_start' }
  | { type: 'load_success'; users: BlockedUser[] }
  | { type: 'load_error' }
  | { type: 'unblock_start'; userId: string }
  | { type: 'unblock_done' }
  | { type: 'unblock_error'; restore?: BlockedUser };

const INITIAL_STATE: BlockedState = {
  loadState: 'loading',
  users: [],
  pendingId: null,
  rowError: null,
};

function blockedReducer(state: BlockedState, action: BlockedAction): BlockedState {
  switch (action.type) {
    case 'load_start':
      return { ...state, loadState: 'loading', rowError: null };
    case 'load_success':
      return { ...state, loadState: 'ready', users: action.users };
    case 'load_error':
      return { ...state, loadState: 'error' };
    case 'unblock_start':
      return {
        ...state,
        pendingId: action.userId,
        rowError: null,
        users: state.users.filter((u) => u.userId !== action.userId),
      };
    case 'unblock_done':
      return { ...state, pendingId: null };
    case 'unblock_error':
      return {
        ...state,
        pendingId: null,
        users: action.restore ? [...state.users, action.restore] : state.users,
        rowError: 'ביטול החסימה נכשל. נסו שוב.',
      };
  }
}

export function BlockedUsersSection() {
  const [state, dispatch] = useReducer(blockedReducer, INITIAL_STATE);
  const mountedRef = useRef(true);

  const load = useCallback(async () => {
    dispatch({ type: 'load_start' });
    try {
      const list = await listBlockedUsers({ throwOnError: true });
      if (mountedRef.current) dispatch({ type: 'load_success', users: list });
    } catch {
      if (mountedRef.current) dispatch({ type: 'load_error' });
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void listBlockedUsers({ throwOnError: true })
      .then((list) => {
        if (mountedRef.current) dispatch({ type: 'load_success', users: list });
      })
      .catch(() => {
        if (mountedRef.current) dispatch({ type: 'load_error' });
      });
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleUnblock = useCallback(
    async (userId: string) => {
      const removed = state.users.find((u) => u.userId === userId);
      dispatch({ type: 'unblock_start', userId });

      const { error } = await unblockUser(userId);
      if (mountedRef.current) {
        if (error) {
          dispatch(
            removed ? { type: 'unblock_error', restore: removed } : { type: 'unblock_error' }
          );
        } else {
          dispatch({ type: 'unblock_done' });
        }
      }
    },
    [state.users]
  );

  // ── Loading ───────────────────────────────────────────────────────────────
  if (state.loadState === 'loading') {
    return (
      <div className="mb-5">
        <SectionLabel>משתמשים חסומים</SectionLabel>
        <div className="settings-surface-card settings-surface-card--padded" aria-busy="true">
          <SkeletonBox height={44} width="100%" borderRadius="md" />
          <SkeletonBox height={44} width="100%" borderRadius="md" className="mt-3" />
        </div>
      </div>
    );
  }

  // ── Error ─────────────────────────────────────────────────────────────────
  if (state.loadState === 'error') {
    return (
      <div className="mb-5">
        <SectionLabel>משתמשים חסומים</SectionLabel>
        <div className="settings-surface-card settings-surface-card--padded">
          <p role="alert" style={{ ...HELPER_STYLE, color: 'var(--color-error-fg)' }}>
            לא ניתן לטעון את רשימת החסומים כרגע.
          </p>
          <button
            type="button"
            onClick={() => void load()}
            className="settings-accent-btn focus-ring mt-3"
          >
            נסו שוב
          </button>
        </div>
      </div>
    );
  }

  // ── Empty ─────────────────────────────────────────────────────────────────
  if (state.users.length === 0) {
    return (
      <div className="mb-5">
        <SectionLabel>משתמשים חסומים</SectionLabel>
        <div className="settings-surface-card settings-surface-card--padded">
          <output className="settings-empty-status">
            <UserX
              size={32}
              aria-hidden="true"
              style={{ color: 'var(--fs-muted)', opacity: 0.5 }}
            />
            <p style={HELPER_STYLE}>לא חסמתם אף אחד</p>
          </output>
        </div>
      </div>
    );
  }

  // ── Success ───────────────────────────────────────────────────────────────
  return (
    <div className="mb-5">
      <SectionLabel>משתמשים חסומים</SectionLabel>
      <div className="settings-surface-card settings-surface-card--padded">
        <ul aria-label="רשימת משתמשים חסומים" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {state.users.map((user, index) => {
            const name = user.displayName ?? 'משתמש';
            const isPending = state.pendingId === user.userId;
            return (
              <li
                key={user.userId}
                style={{
                  ...ROW_STYLE,
                  borderTop: index === 0 ? 'none' : '1px solid var(--color-border)',
                }}
              >
                <span className="settings-list-name">
                  <bdi>{name}</bdi>
                </span>
                <button
                  type="button"
                  onClick={() => void handleUnblock(user.userId)}
                  disabled={isPending}
                  aria-label={`ביטול חסימה של ${name}`}
                  className="settings-pill-btn focus-ring"
                >
                  {isPending && (
                    <Loader2
                      size={14}
                      aria-hidden="true"
                      className="animate-spin motion-reduce:animate-none"
                    />
                  )}
                  {isPending ? 'מבטלים…' : 'ביטול חסימה'}
                </button>
              </li>
            );
          })}
        </ul>

        {state.rowError && (
          <p
            role="alert"
            style={{ ...HELPER_STYLE, color: 'var(--color-error-fg)', marginTop: 12 }}
          >
            {state.rowError}
          </p>
        )}
      </div>
    </div>
  );
}

export default BlockedUsersSection;
