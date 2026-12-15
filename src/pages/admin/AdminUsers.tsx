// ============================================================================
// ADMIN — USERS (route /admin, deliberately hidden: no nav link anywhere).
//
// The ONLY coach-creation surface in the app. Pending coach requests (filed by
// trainees through CoachRequestCard) sit on top with approve / reject; below,
// search a user and set them as coach with an optional business name. No
// stats, no charts, no bulk actions. The real gate is the database
// (admin_list_users / admin_set_coach / admin_decide_coach_request all refuse
// a non-admin); this screen and the route guard are UX only.
// ============================================================================

import { ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useReducer } from 'react';
import { Button } from '../../components/ui/Button';
import { showToast } from '../../components/ui/GlobalToast';
import { Input } from '../../components/ui/Input';
import { SkeletonBox } from '../../components/ui/SkeletonLoader';
import {
  type AdminErrorCode,
  type AdminUser,
  listAdminUsers,
  setUserAsCoach,
} from '../../services/admin/adminService';
import CoachRequestsPanel from './CoachRequestsPanel';

/** Service failure code to the user-facing Hebrew message. */
function adminErrorMessage(error: AdminErrorCode): string {
  switch (error) {
    case 'not_admin':
      return 'אין לכם הרשאה לנהל משתמשים';
    case 'unavailable':
      return 'אין חיבור לשרת. נסו שוב מאוחר יותר.';
    default:
      return 'טעינת המשתמשים נכשלה. נסו שוב.';
  }
}

/** Keystroke-to-request delay, so typing a name is one search and not eight. */
const SEARCH_DEBOUNCE_MS = 300;

interface AdminUsersState {
  query: string;
  users: AdminUser[];
  loading: boolean;
  error: AdminErrorCode | null;
  tick: number;
  openFor: string | null;
  businessName: string;
  savingId: string | null;
}

type AdminUsersAction =
  | { type: 'setQuery'; query: string }
  | { type: 'reload' }
  | { type: 'loaded'; users: AdminUser[] }
  | { type: 'failed'; error: AdminErrorCode }
  | { type: 'openForm'; userId: string; defaultBusinessName: string }
  | { type: 'closeForm' }
  | { type: 'setBusinessName'; businessName: string }
  | { type: 'setSavingId'; savingId: string | null };

const INITIAL_STATE: AdminUsersState = {
  query: '',
  users: [],
  loading: true,
  error: null,
  tick: 0,
  openFor: null,
  businessName: '',
  savingId: null,
};

function adminUsersReducer(state: AdminUsersState, action: AdminUsersAction): AdminUsersState {
  switch (action.type) {
    case 'setQuery':
      return { ...state, query: action.query, loading: true };
    case 'reload':
      return { ...state, tick: state.tick + 1, loading: true };
    case 'loaded':
      return { ...state, users: action.users, error: null, loading: false };
    case 'failed':
      return { ...state, users: [], error: action.error, loading: false };
    case 'openForm':
      return { ...state, openFor: action.userId, businessName: action.defaultBusinessName };
    case 'closeForm':
      return { ...state, openFor: null, businessName: '' };
    case 'setBusinessName':
      return { ...state, businessName: action.businessName };
    case 'setSavingId':
      return { ...state, savingId: action.savingId };
  }
}

export default function AdminUsers() {
  const [state, dispatch] = useReducer(adminUsersReducer, INITIAL_STATE);
  const { query, users, loading, error, tick, openFor, businessName, savingId } = state;

  const reload = useCallback(() => dispatch({ type: 'reload' }), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` is a re-run trigger, not a value the body reads (same pattern as coach/_shared useAsyncData)
  useEffect(() => {
    let cancelled = false;

    const timer = window.setTimeout(() => {
      void listAdminUsers(query).then((result) => {
        if (cancelled) return;
        if (result.ok) {
          dispatch({ type: 'loaded', users: result.data });
        } else {
          dispatch({ type: 'failed', error: result.error });
        }
      });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, tick]);

  const openForm = (user: AdminUser) => {
    dispatch({
      type: 'openForm',
      userId: user.userId,
      defaultBusinessName: user.displayName ?? '',
    });
  };

  const closeForm = () => {
    dispatch({ type: 'closeForm' });
  };

  const confirmSetCoach = async (user: AdminUser) => {
    dispatch({ type: 'setSavingId', savingId: user.userId });
    const result = await setUserAsCoach(user.userId, businessName);
    dispatch({ type: 'setSavingId', savingId: null });

    if (result.ok) {
      showToast('החשבון הוגדר כמאמן', 'success');
      closeForm();
      reload();
      return;
    }
    showToast(
      result.error === 'not_admin' ? adminErrorMessage(result.error) : 'ההגדרה כמאמן נכשלה',
      'error'
    );
  };

  return (
    <div
      dir="rtl"
      lang="he"
      className="min-h-screen min-h-[100dvh]"
      style={{ background: 'var(--fs-bg)' }}
    >
      <div style={{ maxWidth: 720, marginInline: 'auto' }}>
        <header
          className="flex items-center gap-3 px-5 py-4"
          style={{ borderBottom: '1px solid var(--fs-surface-2)' }}
        >
          <ShieldCheck
            size={20}
            aria-hidden="true"
            className="shrink-0"
            style={{ color: 'var(--fs-accent-text)' }}
          />
          <div className="flex-1 min-w-0">
            <h1
              style={{
                fontFamily: 'var(--font-display)',
                fontSize: 20,
                fontWeight: 700,
                color: 'var(--fs-heading)',
                margin: 0,
              }}
            >
              ניהול משתמשים
            </h1>
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 13,
                color: 'var(--fs-muted)',
                margin: 0,
              }}
            >
              הדרך היחידה להגדיר חשבון כמאמן.
            </p>
          </div>
        </header>

        <main id="main-content" className="p-5">
          <CoachRequestsPanel onApproved={reload} />

          <Input
            label="חיפוש משתמש"
            type="text"
            value={query}
            onChange={(e) => dispatch({ type: 'setQuery', query: e.target.value })}
            placeholder="שם או כתובת אימייל"
            autoComplete="off"
            className="mb-5"
          />

          {loading ? (
            <output aria-busy="true" aria-label="טוען משתמשים" className="block space-y-2">
              {[0, 1, 2, 3].map((row) => (
                <SkeletonBox key={row} height={68} width="100%" borderRadius="14px" />
              ))}
            </output>
          ) : error ? (
            <div
              role="alert"
              className="flex flex-col items-center gap-3 text-center"
              style={{
                padding: '20px 16px',
                background: 'var(--fs-surface)',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-asymmetric)',
                boxShadow: 'var(--shadow-card)',
              }}
            >
              <p
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 14,
                  color: 'var(--fs-muted)',
                  lineHeight: 1.6,
                  margin: 0,
                }}
              >
                {adminErrorMessage(error)}
              </p>
              <Button variant="secondary" size="sm" onClick={reload}>
                נסו שוב
              </Button>
            </div>
          ) : users.length === 0 ? (
            <p
              style={{
                fontFamily: 'var(--font-body)',
                fontSize: 14,
                color: 'var(--fs-muted)',
                textAlign: 'center',
                padding: '24px 16px',
                margin: 0,
              }}
            >
              {query.trim() ? 'לא נמצא משתמש שמתאים לחיפוש' : 'אין משתמשים להצגה'}
            </p>
          ) : (
            <ul className="list-none p-0 m-0">
              {users.map((user) => {
                const label = user.displayName ?? user.email ?? user.userId;
                const isOpen = openFor === user.userId;
                return (
                  <li
                    key={user.userId}
                    className="px-4 py-3"
                    style={{
                      background: 'var(--fs-surface)',
                      border: '1px solid var(--color-border)',
                      borderRadius: 'var(--radius-asymmetric)',
                      boxShadow: 'var(--shadow-card)',
                      marginBottom: 10,
                    }}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 15,
                            fontWeight: 600,
                            color: 'var(--fs-ink)',
                          }}
                        >
                          {/* User-generated, may be Latin inside the RTL layout. */}
                          <bdi>{label}</bdi>
                        </div>
                        {user.email && (
                          <bdi
                            dir="ltr"
                            className="block"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              fontSize: 12,
                              color: 'var(--fs-muted)',
                            }}
                          >
                            {user.email}
                          </bdi>
                        )}
                      </div>

                      {user.role === 'coach' ? (
                        <span
                          className="shrink-0 px-2.5 py-1"
                          style={{
                            fontFamily: 'var(--font-body)',
                            fontSize: 12,
                            fontWeight: 600,
                            color: 'var(--fs-accent-text)',
                            background: 'var(--fs-surface-2)',
                            border: '1px solid var(--color-border)',
                            borderRadius: 'var(--radius-full)',
                          }}
                        >
                          מאמן
                        </span>
                      ) : (
                        !isOpen && (
                          <Button
                            variant="secondary"
                            size="sm"
                            className="shrink-0"
                            aria-label={`הגדרת ${label} כמאמן`}
                            onClick={() => openForm(user)}
                          >
                            הגדרה כמאמן
                          </Button>
                        )
                      )}
                    </div>

                    {isOpen && (
                      <div
                        className="mt-3 pt-3 flex flex-col gap-3"
                        style={{ borderTop: '1px solid var(--fs-surface-2)' }}
                      >
                        <Input
                          label="שם העסק"
                          value={businessName}
                          onChange={(e) =>
                            dispatch({ type: 'setBusinessName', businessName: e.target.value })
                          }
                          placeholder="לא חובה"
                          autoComplete="off"
                        />
                        <div className="flex gap-2">
                          <Button
                            variant="primary"
                            size="sm"
                            loading={savingId === user.userId}
                            loadingLabel="מגדיר…"
                            onClick={() => void confirmSetCoach(user)}
                          >
                            הגדרה כמאמן
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={savingId === user.userId}
                            onClick={closeForm}
                          >
                            ביטול
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </main>
      </div>
    </div>
  );
}
