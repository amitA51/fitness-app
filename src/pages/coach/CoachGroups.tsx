// ============================================================================
// COACH GROUPS — segments + bulk announcements
// ============================================================================

import { ChevronRight } from 'lucide-react';
import { useMemo, useReducer, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import EmptyState from '../../components/ui/EmptyState';
import { showToast } from '../../components/ui/GlobalToast';
import { Input } from '../../components/ui/Input';
import { Textarea } from '../../components/ui/Textarea';
import { createAssignment } from '../../services/coach/assignmentService';
import {
  createGroup,
  deleteGroup,
  getGroupMemberCounts,
  getGroupMemberIds,
  listGroups,
  setGroupMembers,
} from '../../services/coach/groupService';
import { listClients } from '../../services/coach/relationshipService';
import type { ClientGroup, CoachClient } from '../../types/coach';
import ProgramBuilder from './ProgramBuilder';
import { Checkbox, CoachPage, ListSkeleton, Section, SectionError } from './_shared';
import { useAsyncData } from './useAsyncData';

const EMPTY_COUNTS = new Map<string, number>();

export default function CoachGroups() {
  const {
    data: groups,
    loading,
    error,
    reload,
  } = useAsyncData<ClientGroup[]>(() => listGroups(), []);
  const {
    data: clients,
    loading: clientsLoading,
    error: clientsError,
    reload: reloadClients,
  } = useAsyncData<CoachClient[]>(() => listClients('active'), []);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<ClientGroup | null>(null);

  const groupIdsKey = useMemo(() => groups.map((g) => g.id).join(','), [groups]);
  const { data: memberCounts, reload: reloadCounts } = useAsyncData<Map<string, number>>(
    () =>
      groupIdsKey ? getGroupMemberCounts(groupIdsKey.split(',')) : Promise.resolve(EMPTY_COUNTS),
    EMPTY_COUNTS,
    [groupIdsKey]
  );

  const create = async () => {
    if (!name.trim() || creating) return;
    setCreating(true);
    try {
      await createGroup(name);
      setName('');
      reload();
      showToast('הקבוצה נוצרה', 'success');
    } catch {
      showToast('יצירת הקבוצה נכשלה', 'error');
    } finally {
      setCreating(false);
    }
  };

  return (
    <CoachPage title="קבוצות">
      <Section title="קבוצה חדשה">
        <div className="flex gap-2 items-end">
          <div className="flex-1">
            <Input
              label="שם הקבוצה"
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void create();
                }
              }}
              placeholder="למשל: מתאמני בוקר"
            />
          </div>
          <Button
            type="button"
            variant="primary"
            isLoading={creating}
            disabled={!name.trim()}
            onClick={create}
          >
            יצירה
          </Button>
        </div>
      </Section>

      <Section title="הקבוצות שלי">
        {loading ? (
          <ListSkeleton rows={3} />
        ) : error ? (
          <SectionError onRetry={reload} />
        ) : groups.length === 0 ? (
          <EmptyState
            illustration="habits"
            title="אין קבוצות עדיין"
            description="צרו קבוצה כדי לשלוח הודעות והמלצות לכמה מתאמנים יחד."
          />
        ) : (
          groups.map((g) => {
            const isSelected = selected?.id === g.id;
            const count = memberCounts.get(g.id);
            const countLabel =
              count === undefined
                ? null
                : count === 0
                  ? 'אין חברים'
                  : count === 1
                    ? 'חבר אחד'
                    : `${count} חברים`;
            return (
              <button
                key={g.id}
                type="button"
                aria-expanded={isSelected}
                onClick={() => setSelected(isSelected ? null : g)}
                className={`focus-ring w-full flex items-center gap-3 text-start px-4 py-3 mb-2 min-h-[44px] rounded-[var(--radius-xl)] shadow-[var(--elevation-1)] font-body font-semibold cursor-pointer active:scale-[0.99] motion-reduce:active:scale-100 transition-[background-color,border-color,transform] duration-150 ${
                  isSelected
                    ? 'bg-[var(--nav-pill-bg)] border-2 border-[var(--fs-accent)] text-[var(--nav-pill-text)]'
                    : 'bg-[var(--fs-surface)] border border-[var(--color-border)] text-[var(--fs-ink)] [@media(hover:hover)_and_(pointer:fine)]:hover:bg-[var(--color-surface-hover)] [@media(hover:hover)_and_(pointer:fine)]:hover:border-[var(--color-border-strong)]'
                }`}
              >
                <span className="flex-1 min-w-0">
                  <span className="block">
                    <bdi>{g.name}</bdi>
                  </span>
                  {countLabel !== null && (
                    <span
                      className={`font-body text-xs font-normal ${
                        isSelected
                          ? 'text-[var(--nav-pill-text)] opacity-80'
                          : 'text-[var(--fs-muted)]'
                      }`}
                    >
                      {count !== undefined && count > 1 ? (
                        <>
                          <span dir="ltr">{count}</span> חברים
                        </>
                      ) : (
                        countLabel
                      )}
                    </span>
                  )}
                </span>
                <ChevronRight
                  size={18}
                  aria-hidden="true"
                  className={`shrink-0 ${
                    isSelected
                      ? 'text-[var(--nav-pill-text)] rotate-90'
                      : 'text-[var(--fs-muted)] -scale-x-100'
                  }`}
                />
              </button>
            );
          })
        )}
      </Section>

      {selected && (
        <GroupEditor
          key={selected.id}
          group={selected}
          clients={clients}
          clientsLoading={clientsLoading}
          clientsError={clientsError}
          onReloadClients={reloadClients}
          onSaved={reloadCounts}
          onDeleted={() => {
            setSelected(null);
            reload();
          }}
        />
      )}
    </CoachPage>
  );
}

interface EditorState {
  draftMembers: Set<string> | null;
  announcement: string;
  savingMembers: boolean;
  broadcasting: boolean;
  deleting: boolean;
  confirmDelete: boolean;
  programOpen: boolean;
}

const INITIAL_EDITOR_STATE: EditorState = {
  draftMembers: null,
  announcement: '',
  savingMembers: false,
  broadcasting: false,
  deleting: false,
  confirmDelete: false,
  programOpen: false,
};

type EditorAction =
  | { type: 'setMembers'; members: Set<string> }
  | { type: 'setAnnouncement'; value: string }
  | { type: 'setSavingMembers'; value: boolean }
  | { type: 'setBroadcasting'; value: boolean }
  | { type: 'setDeleting'; value: boolean }
  | { type: 'setConfirmDelete'; value: boolean }
  | { type: 'setProgramOpen'; value: boolean };

function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'setMembers':
      return { ...state, draftMembers: action.members };
    case 'setAnnouncement':
      return { ...state, announcement: action.value };
    case 'setSavingMembers':
      return { ...state, savingMembers: action.value };
    case 'setBroadcasting':
      return { ...state, broadcasting: action.value };
    case 'setDeleting':
      return { ...state, deleting: action.value };
    case 'setConfirmDelete':
      return { ...state, confirmDelete: action.value };
    case 'setProgramOpen':
      return { ...state, programOpen: action.value };
  }
}

function GroupEditor({
  group,
  clients,
  clientsLoading,
  clientsError,
  onReloadClients,
  onSaved,
  onDeleted,
}: {
  group: ClientGroup;
  clients: CoachClient[];
  clientsLoading: boolean;
  clientsError: string | null;
  onReloadClients: () => void;
  onSaved: () => void;
  onDeleted: () => void;
}) {
  const {
    data: loadedMemberIds,
    loading: membersLoading,
    error: membersError,
    reload: reloadMembers,
  } = useAsyncData<string[] | null>(() => getGroupMemberIds(group.id), null, [group.id]);

  const [state, dispatch] = useReducer(editorReducer, INITIAL_EDITOR_STATE);

  const loadedSet = useMemo(() => new Set(loadedMemberIds ?? []), [loadedMemberIds]);
  const members = state.draftMembers ?? loadedSet;
  const membersReady = !membersLoading && !membersError && loadedMemberIds !== null;

  const allClientIds = useMemo(() => clients.map((c) => c.clientId), [clients]);

  const toggle = (clientId: string) => {
    const next = new Set(members);
    if (next.has(clientId)) next.delete(clientId);
    else next.add(clientId);
    dispatch({ type: 'setMembers', members: next });
  };

  const saveMembers = async () => {
    if (!membersReady || state.savingMembers) return;
    dispatch({ type: 'setSavingMembers', value: true });
    try {
      const { error } = await setGroupMembers(group.id, [...members]);
      showToast(
        error ? 'שמירת חברי הקבוצה נכשלה' : 'חברי הקבוצה נשמרו',
        error ? 'error' : 'success'
      );
      if (!error) onSaved();
    } catch {
      showToast('שמירת חברי הקבוצה נכשלה', 'error');
    } finally {
      dispatch({ type: 'setSavingMembers', value: false });
    }
  };

  const broadcast = async () => {
    if (!state.announcement.trim()) return;
    dispatch({ type: 'setBroadcasting', value: true });
    try {
      await createAssignment({
        kind: 'announcement',
        title: group.name,
        payload: { text: state.announcement.trim() },
        groupId: group.id,
      });
      dispatch({ type: 'setAnnouncement', value: '' });
      showToast('העדכון נשלח לקבוצה', 'success');
    } catch {
      showToast('השליחה נכשלה', 'error');
    } finally {
      dispatch({ type: 'setBroadcasting', value: false });
    }
  };

  const confirmDeleteGroup = async () => {
    if (state.deleting) return;
    dispatch({ type: 'setDeleting', value: true });
    try {
      const { error } = await deleteGroup(group.id);
      if (error) {
        showToast('מחיקת הקבוצה נכשלה', 'error');
        return;
      }
      dispatch({ type: 'setConfirmDelete', value: false });
      onDeleted();
    } catch {
      showToast('מחיקת הקבוצה נכשלה', 'error');
    } finally {
      dispatch({ type: 'setDeleting', value: false });
    }
  };

  return (
    <Section title={`עריכת "${group.name}"`}>
      <div className="mb-3">
        {clientsLoading || membersLoading ? (
          <ListSkeleton rows={3} />
        ) : clientsError ? (
          <SectionError onRetry={onReloadClients} />
        ) : membersError ? (
          <SectionError onRetry={reloadMembers} />
        ) : clients.length === 0 ? (
          <EmptyState illustration="generic" size="small" title="אין מתאמנים פעילים להוספה" />
        ) : (
          <>
            <div className="flex gap-4 mb-2">
              <button
                type="button"
                onClick={() => dispatch({ type: 'setMembers', members: new Set(allClientIds) })}
                className="focus-ring min-h-[44px] px-1 py-2.5 bg-transparent border-0 cursor-pointer rounded-[var(--radius-sm)] font-body text-[13px] font-semibold text-[var(--fs-accent-text)] active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150"
              >
                בחירת הכול
              </button>
              <button
                type="button"
                onClick={() => dispatch({ type: 'setMembers', members: new Set() })}
                className="focus-ring min-h-[44px] px-1 py-2.5 bg-transparent border-0 cursor-pointer rounded-[var(--radius-sm)] font-body text-[13px] font-semibold text-[var(--fs-accent-text)] active:scale-[0.98] motion-reduce:active:scale-100 transition-transform duration-150"
              >
                ניקוי הבחירה
              </button>
            </div>
            {clients.map((c) => (
              <Checkbox
                key={c.id}
                checked={members.has(c.clientId)}
                onChange={() => toggle(c.clientId)}
                label={c.clientProfile?.displayName ?? 'מתאמן'}
              />
            ))}
          </>
        )}
      </div>
      <Button
        type="button"
        variant="primary"
        fullWidth
        isLoading={state.savingMembers}
        disabled={!membersReady || clientsLoading || Boolean(clientsError)}
        onClick={saveMembers}
      >
        שמרו חברים
      </Button>

      <div className="mt-4">
        <div className="mb-2">
          <Textarea
            value={state.announcement}
            onChange={(e) => dispatch({ type: 'setAnnouncement', value: e.target.value })}
            rows={2}
            placeholder="עדכון לכל חברי הקבוצה…"
            aria-label="עדכון לקבוצה"
          />
        </div>
        <Button
          type="button"
          variant="secondary"
          fullWidth
          isLoading={state.broadcasting}
          onClick={broadcast}
        >
          שלחו עדכון לקבוצה
        </Button>
      </div>

      <div className="mt-4">
        <Button
          type="button"
          variant="primary"
          fullWidth
          onClick={() => dispatch({ type: 'setProgramOpen', value: true })}
        >
          שיוך תוכנית לקבוצה
        </Button>
      </div>

      <ProgramBuilder
        groupId={group.id}
        isOpen={state.programOpen}
        onClose={() => dispatch({ type: 'setProgramOpen', value: false })}
      />

      <Button
        type="button"
        variant="ghost"
        fullWidth
        className="mt-3 text-[var(--fs-muted)]"
        onClick={() => dispatch({ type: 'setConfirmDelete', value: true })}
      >
        מחיקת הקבוצה
      </Button>

      <ConfirmDialog
        isOpen={state.confirmDelete}
        variant="danger"
        title="מחיקת קבוצה"
        description={`הקבוצה "${group.name}" תימחק לצמיתות. החברים יישארו מתאמנים פעילים.`}
        confirmLabel="מחיקה"
        cancelLabel="חזרה"
        onConfirm={confirmDeleteGroup}
        onCancel={() => dispatch({ type: 'setConfirmDelete', value: false })}
      />
    </Section>
  );
}
