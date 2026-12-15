// ============================================================================
// PostModerationDialogs — ReportReasonSheet + block/delete ConfirmDialogs
// owned by PostCard (Apple Guideline 1.2 moderation + own-post lifecycle).
// ============================================================================

import { ConfirmDialog } from '../ui/ConfirmDialog';
import { ReportReasonSheet } from './ReportReasonSheet';
import type { PostDialogKind } from './postCardReducer';

export interface PostModerationDialogsProps {
  activeDialog: PostDialogKind | null;
  displayName: string;
  actionPending: boolean;
  onClose: () => void;
  onReportPick: (reason: string) => Promise<void>;
  onBlockConfirm: () => Promise<void>;
  onDeleteConfirm: () => Promise<void>;
}

export function PostModerationDialogs({
  activeDialog,
  displayName,
  actionPending,
  onClose,
  onReportPick,
  onBlockConfirm,
  onDeleteConfirm,
}: PostModerationDialogsProps) {
  return (
    <>
      <ReportReasonSheet
        isOpen={activeDialog === 'report'}
        onClose={onClose}
        onPick={onReportPick}
      />

      <ConfirmDialog
        isOpen={activeDialog === 'block'}
        variant="danger"
        title="חסימת משתמש"
        description={`לחסום את ${displayName}? התוכן שלו לא יוצג לכם.`}
        confirmLabel="חסימה"
        isPending={actionPending}
        pendingLabel="חוסם…"
        onConfirm={() => void onBlockConfirm()}
        onCancel={onClose}
      />

      <ConfirmDialog
        isOpen={activeDialog === 'delete'}
        variant="danger"
        title="מחיקת פוסט"
        description="למחוק את הפוסט הזה? פעולה זו אינה ניתנת לביטול."
        confirmLabel="מחיקה"
        isPending={actionPending}
        pendingLabel="מוחק…"
        onConfirm={() => void onDeleteConfirm()}
        onCancel={onClose}
      />
    </>
  );
}
