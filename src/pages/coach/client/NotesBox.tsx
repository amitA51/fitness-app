// Fresh Steel / Obsidian design system — coach private-notes box

import { useState } from 'react';
import { Button } from '../../../components/ui/Button';
import { showToast } from '../../../components/ui/GlobalToast';
import { Textarea } from '../../../components/ui/Textarea';
import { addCoachNote, listCoachNotes } from '../../../services/coach/checkInService';
import { InlineEmpty, ListRow, ListSkeleton, Section, SectionError } from '../_shared';
import { formatDate } from '../_sharedUtils';
import { useAsyncData } from '../useAsyncData';

export function NotesBox({ clientId }: { clientId: string }) {
  const {
    data: notes,
    loading,
    error,
    reload,
  } = useAsyncData(() => listCoachNotes(clientId), [], [clientId]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const canAdd = body.trim().length > 0;

  const add = async () => {
    if (!canAdd) return;
    setBusy(true);
    const { error: err } = await addCoachNote(clientId, body);
    setBusy(false);
    if (err) {
      showToast('שמירת ההערה נכשלה', 'error');
      return;
    }
    setBody('');
    reload();
  };

  return (
    <Section title="הערות פרטיות">
      <div className="mb-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={2}
          placeholder="הערה פרטית (רק אתם רואים)…"
          aria-label="הערה פרטית"
        />
      </div>
      <Button
        type="button"
        variant="secondary"
        fullWidth
        isLoading={busy}
        disabled={!canAdd}
        onClick={add}
      >
        הוסיפו הערה
      </Button>
      <div className="mt-2">
        {loading ? (
          <ListSkeleton rows={2} />
        ) : error ? (
          <SectionError onRetry={reload} />
        ) : notes.length === 0 ? (
          <InlineEmpty>אין הערות</InlineEmpty>
        ) : (
          notes.map((n) => <ListRow key={n.id} label={n.body} meta={formatDate(n.createdAt)} />)
        )}
      </div>
    </Section>
  );
}
