// Fresh Steel / Obsidian design system — active-assignments list with revoke ConfirmDialog

import { Archive } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { showToast } from '../../../components/ui/GlobalToast';
import { archiveAssignment, listCoachAssignments } from '../../../services/coach/assignmentService';
import type { Assignment } from '../../../types/coach';
import { InlineEmpty, ListRow, ListSkeleton, Section, SectionError } from '../_shared';
import { formatDate } from '../_sharedUtils';
import { useAsyncData } from '../useAsyncData';

const KIND_LABEL: Record<Assignment['kind'], string> = {
  program: 'תוכנית אימון',
  nutrition_target: 'יעד תזונה',
  note: 'המלצה',
  announcement: 'הודעה',
};

export function AssignmentsBox({
  clientId,
  refreshKey = 0,
}: {
  clientId: string;
  refreshKey?: number;
}) {
  const {
    data: assignments,
    loading,
    error,
    reload,
  } = useAsyncData<Assignment[]>(
    () => listCoachAssignments(clientId, { throwOnError: true }),
    [],
    [clientId, refreshKey]
  );
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);

  const active = assignments.filter((a) => a.status === 'active');

  const revoke = async (id: string) => {
    const { error: err } = await archiveAssignment(id);
    if (err) {
      showToast('ביטול השיוך נכשל', 'error');
      return;
    }
    showToast('השיוך בוטל', 'success');
    reload();
  };

  return (
    <Section title="שיוכים פעילים">
      {loading ? (
        <ListSkeleton rows={3} />
      ) : error ? (
        <SectionError onRetry={reload} />
      ) : active.length === 0 ? (
        <InlineEmpty>לא נשלחו שיוכים פעילים.</InlineEmpty>
      ) : (
        active.map((a) => (
          <ListRow
            key={a.id}
            label={a.title || KIND_LABEL[a.kind]}
            meta={`${KIND_LABEL[a.kind]} · ${formatDate(a.createdAt)}`}
          >
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setConfirmRevokeId(a.id)}
            >
              <Archive size={14} aria-hidden="true" />
              ביטול
            </Button>
          </ListRow>
        ))
      )}

      <ConfirmDialog
        isOpen={confirmRevokeId !== null}
        variant="warning"
        title="ביטול שיוך"
        description="השיוך יוסר מהמתאמן."
        confirmLabel="ביטול השיוך"
        cancelLabel="חזרה"
        onConfirm={() => {
          const id = confirmRevokeId;
          setConfirmRevokeId(null);
          if (id) void revoke(id);
        }}
        onCancel={() => setConfirmRevokeId(null)}
      />
    </Section>
  );
}
