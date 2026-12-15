// ============================================================================
// PROGRAM BUILDER FOOTER — action bar for builder and post-assign schedule steps
// ============================================================================

import { Button } from '../../components/ui/Button';

interface ProgramBuilderFooterProps {
  isSchedulingStep: boolean;
  clientId?: string | null;
  groupId?: string | null;
  submitError: string;
  scheduleError: string;
  busy: boolean;
  savingTemplate: boolean;
  scheduling: boolean;
  canSaveLibrary: boolean;
  canAssign: boolean;
  onSaveToLibrary: () => void;
  onAssign: () => void;
  onAssignGroup: () => void;
  onSkipSchedule: () => void;
  onSchedule: () => void;
}

export function ProgramBuilderFooter({
  isSchedulingStep,
  clientId,
  groupId,
  submitError,
  scheduleError,
  busy,
  savingTemplate,
  scheduling,
  canSaveLibrary,
  canAssign,
  onSaveToLibrary,
  onAssign,
  onAssignGroup,
  onSkipSchedule,
  onSchedule,
}: ProgramBuilderFooterProps) {
  if (isSchedulingStep) {
    return (
      <>
        {scheduleError && (
          <div role="alert" className="text-[var(--fs-warn)] font-body text-[13px] mb-2">
            {scheduleError}
          </div>
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            fullWidth
            onClick={onSkipSchedule}
            disabled={scheduling}
          >
            דילוג
          </Button>
          <Button
            type="button"
            variant="primary"
            fullWidth
            isLoading={scheduling}
            onClick={onSchedule}
          >
            שיבוץ ליומן
          </Button>
        </div>
      </>
    );
  }

  return (
    <>
      {submitError && (
        <div role="alert" className="text-[var(--fs-warn)] font-body text-[13px] mb-2">
          {submitError}
        </div>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          variant={clientId || groupId ? 'secondary' : 'primary'}
          fullWidth
          isLoading={savingTemplate}
          onClick={onSaveToLibrary}
          disabled={!canSaveLibrary || busy || savingTemplate}
        >
          שמרו בספרייה
        </Button>
        {clientId && (
          <Button
            type="button"
            variant="primary"
            fullWidth
            isLoading={busy}
            onClick={onAssign}
            disabled={!canAssign || busy || savingTemplate}
          >
            שייכו תוכנית
          </Button>
        )}
        {groupId && (
          <Button
            type="button"
            variant="primary"
            fullWidth
            isLoading={busy}
            onClick={onAssignGroup}
            disabled={!canAssign || busy || savingTemplate}
          >
            שייכו לקבוצה
          </Button>
        )}
      </div>
    </>
  );
}
