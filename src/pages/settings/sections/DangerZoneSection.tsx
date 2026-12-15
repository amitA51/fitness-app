import { AlertCircle, Trash2, UserX } from 'lucide-react';
import { useReducer } from 'react';
import { AnnualInput } from '../../../components/ui/AnnualInput';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { SettingsCard } from '../../../components/ui/SettingsCard';
import { SectionLabel } from '../../../components/ui/SettingsSectionLabel';
import { useAuth } from '../../../contexts/AuthContext';
import { deleteAccount, deleteAccountErrorMessage } from '../../../services/accountService';

interface Props {
  onDeleteAll: () => void;
}

interface DangerZoneState {
  confirmDataOpen: boolean;
  confirmAccountOpen: boolean;
  emailInput: string;
  deleting: boolean;
  accountError: string | null;
}

type DangerZoneAction =
  | { type: 'set_confirm_data'; open: boolean }
  | { type: 'set_confirm_account'; open: boolean }
  | { type: 'set_email'; value: string }
  | { type: 'delete_start' }
  | { type: 'delete_failed'; message: string }
  | { type: 'delete_succeeded' };

const INITIAL_STATE: DangerZoneState = {
  confirmDataOpen: false,
  confirmAccountOpen: false,
  emailInput: '',
  deleting: false,
  accountError: null,
};

function dangerZoneReducer(state: DangerZoneState, action: DangerZoneAction): DangerZoneState {
  switch (action.type) {
    case 'set_confirm_data':
      return { ...state, confirmDataOpen: action.open };
    case 'set_confirm_account':
      return { ...state, confirmAccountOpen: action.open };
    case 'set_email':
      return { ...state, emailInput: action.value, accountError: null };
    case 'delete_start':
      return { ...state, accountError: null, deleting: true };
    case 'delete_failed':
      return { ...state, deleting: false, accountError: action.message };
    case 'delete_succeeded':
      return { ...state, deleting: false, confirmAccountOpen: false };
  }
}

/**
 * Privacy danger-zone. Two deliberately DIFFERENT destructive actions:
 *
 * 1. "מחיקת נתוני האימון" — clears the device and synced training tables,
 *    keeping the account.
 * 2. "מחיקת החשבון" — full account erasure (services/accountService), gated by
 *    typing the account email.
 */
export function DangerZoneSection({ onDeleteAll }: Props) {
  const { user } = useAuth();
  const [state, dispatch] = useReducer(dangerZoneReducer, INITIAL_STATE);

  const accountEmail = user?.email ?? '';
  const canDeleteAccount = accountEmail.length > 0;
  const emailMatches =
    canDeleteAccount && state.emailInput.trim().toLowerCase() === accountEmail.toLowerCase();

  const handleConfirmData = () => {
    dispatch({ type: 'set_confirm_data', open: false });
    onDeleteAll();
  };

  const handleConfirmAccount = async () => {
    dispatch({ type: 'delete_start' });
    const res = await deleteAccount(state.emailInput);

    if (!res.ok) {
      dispatch({ type: 'delete_failed', message: deleteAccountErrorMessage(res.error) });
      return;
    }

    dispatch({ type: 'delete_succeeded' });
    // The account no longer exists and the local mirror was wiped; a full reload
    // is the only honest way to drop every in-memory context.
    window.location.assign('/');
  };

  return (
    <div className="mb-5">
      <SectionLabel tone="danger">אזור מסוכן</SectionLabel>

      {/* ── 1. Training data only ── */}
      <SettingsCard>
        <div className="p-4">
          <p
            style={{
              fontFamily: 'var(--font-hebrew)',
              fontSize: '14px',
              color: 'var(--fs-ink)',
              marginBottom: '6px',
            }}
          >
            {/* A guest has no cloud copy: "ומהענן" would promise a deletion
                that has nothing to act on (deleteAllUserData skips the cloud
                purge when there is no user). */}
            {canDeleteAccount
              ? 'מחיקת נתוני האימון תסיר מהמכשיר ומהענן את האימונים, התבניות, מדידות הגוף, התזונה וההעדפות. פעולה זו אינה הפיכה.'
              : 'מחיקת נתוני האימון תסיר מהמכשיר את האימונים, התבניות, מדידות הגוף, התזונה וההעדפות. פעולה זו אינה הפיכה.'}
          </p>
          {canDeleteAccount && (
            <p
              style={{
                fontFamily: 'var(--font-hebrew)',
                fontSize: '13px',
                color: 'var(--fs-muted)',
                marginBottom: '12px',
              }}
            >
              החשבון עצמו נשאר פעיל, ואפשר להתחיל מחדש מאותה כתובת דוא״ל.
            </p>
          )}
          <div style={canDeleteAccount ? undefined : { marginTop: '12px' }}>
            <Button
              variant="danger"
              fullWidth
              shape="sharp"
              icon={<Trash2 size={16} aria-hidden="true" />}
              onClick={() => dispatch({ type: 'set_confirm_data', open: true })}
            >
              מחיקת נתוני האימון
            </Button>
          </div>
        </div>
      </SettingsCard>

      {/* ── 2. Full account erasure — signed-in only. ── */}
      {canDeleteAccount && (
        <div className="mt-3">
          <SettingsCard>
            <div className="p-4">
              <p
                style={{
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: '14px',
                  color: 'var(--fs-ink)',
                  marginBottom: '6px',
                }}
              >
                מחיקת החשבון תמחק לצמיתות את כל המידע: נתוני אימון, תמונות התקדמות, הקשר עם המאמן,
                ההודעות, ההסכמות והחשבון עצמו.
              </p>
              <p
                style={{
                  fontFamily: 'var(--font-hebrew)',
                  fontSize: '13px',
                  color: 'var(--fs-muted)',
                  marginBottom: '12px',
                }}
              >
                לאישור, הקלידו את כתובת הדוא״ל של החשבון. מומלץ לייצא את הנתונים לפני המחיקה.
              </p>

              <div className="mb-3">
                <AnnualInput
                  label="כתובת הדוא״ל של החשבון"
                  type="email"
                  inputMode="email"
                  value={state.emailInput}
                  onChange={(val) => dispatch({ type: 'set_email', value: val })}
                  placeholder={accountEmail}
                  autoComplete="off"
                />
              </div>

              {state.accountError && !state.confirmAccountOpen && (
                <div
                  role="alert"
                  className="flex items-start gap-2 mb-3"
                  style={{
                    background: 'var(--color-error-muted)',
                    border: '1px solid var(--color-error)',
                    borderRadius: 12,
                    padding: '10px 12px',
                  }}
                >
                  <AlertCircle
                    size={15}
                    style={{ color: 'var(--color-error-fg)', flexShrink: 0, marginTop: 2 }}
                    aria-hidden="true"
                  />
                  <p
                    style={{
                      fontFamily: 'var(--font-hebrew)',
                      fontSize: '13px',
                      color: 'var(--color-error-fg)',
                      margin: 0,
                    }}
                  >
                    {state.accountError}
                  </p>
                </div>
              )}

              <Button
                variant="danger"
                fullWidth
                shape="sharp"
                disabled={!emailMatches || state.deleting}
                icon={<UserX size={16} aria-hidden="true" />}
                onClick={() => dispatch({ type: 'set_confirm_account', open: true })}
              >
                מחיקת החשבון לצמיתות
              </Button>
            </div>
          </SettingsCard>
        </div>
      )}

      <ConfirmDialog
        isOpen={state.confirmDataOpen}
        variant="danger"
        title="מחיקת נתוני האימון"
        description={
          canDeleteAccount
            ? 'האימונים, התבניות, המדידות, התזונה וההעדפות יימחקו מהמכשיר ומהענן. החשבון יישאר פעיל. לא ניתן לבטל פעולה זו.'
            : 'האימונים, התבניות, המדידות, התזונה וההעדפות יימחקו מהמכשיר. לא ניתן לבטל פעולה זו.'
        }
        confirmLabel="אשרו מחיקה"
        cancelLabel="ביטול"
        onConfirm={handleConfirmData}
        onCancel={() => dispatch({ type: 'set_confirm_data', open: false })}
      />

      <ConfirmDialog
        isOpen={state.confirmAccountOpen}
        variant="danger"
        title="מחיקת החשבון לצמיתות"
        description="כל המידע והחשבון עצמו יימחקו ולא ניתן לשחזר אותם. אם יש מנוי פעיל, בטלו אותו לפני המחיקה."
        confirmLabel="מחקו את החשבון"
        cancelLabel="ביטול"
        isPending={state.deleting}
        pendingLabel="מוחקים את החשבון..."
        errorMessage={state.accountError ?? undefined}
        onConfirm={() => void handleConfirmAccount()}
        onCancel={() => {
          if (state.deleting) return;
          dispatch({ type: 'set_confirm_account', open: false });
        }}
      />
    </div>
  );
}
