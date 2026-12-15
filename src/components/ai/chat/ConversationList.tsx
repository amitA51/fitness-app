// ============================================================================
// ConversationList — Desktop rail & mobile drawer conversation history list
// ============================================================================

import { Plus, Trash2, X } from 'lucide-react';
import { memo } from 'react';
import type { Conversation } from '../../../services/ai/chat';
import { fmtDate } from '../../../utils/dateUtils';

interface ConversationListProps {
  conversations: Conversation[];
  activeId: string | null;
  streaming: boolean;
  onSelect: (conv: Conversation) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onCloseMobile?: () => void;
}

export const ConversationList = memo(function ConversationList({
  conversations,
  activeId,
  streaming,
  onSelect,
  onNew,
  onDelete,
  onCloseMobile,
}: ConversationListProps) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="ai-heading-sm font-semibold">השיחות שלי</h2>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onNew}
            disabled={streaming}
            className="ai-coach-header-btn ai-coach-header-btn--primary focus-ring"
          >
            <Plus size={15} aria-hidden="true" />
            שיחה חדשה
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="סגירת רשימת השיחות"
              className="ai-coach-icon-close focus-ring"
            >
              <X size={18} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {conversations.length === 0 ? (
        <p className="ai-body-muted py-3 px-1" style={{ fontSize: 14 }}>
          עדיין אין שיחות שמורות. התחילו שאלה ראשונה והשיחה תישמר אוטומטית.
        </p>
      ) : (
        <ul className="ai-coach-conv-list">
          {conversations.map((conv) => {
            const isActive = conv.id === activeId;
            return (
              <li
                key={conv.id}
                className={
                  isActive ? 'ai-coach-conv-item ai-coach-conv-item--active' : 'ai-coach-conv-item'
                }
              >
                <button
                  type="button"
                  onClick={() => onSelect(conv)}
                  disabled={streaming}
                  aria-current={isActive ? 'true' : undefined}
                  className="ai-coach-conv-select focus-ring active:scale-[0.99] motion-reduce:active:scale-100"
                >
                  <span className="text-[14px] font-semibold truncate">
                    {conv.title || 'שיחה חדשה'}
                  </span>
                  <span
                    className="inline-flex items-center gap-1.5 text-[12px]"
                    style={{ opacity: isActive ? 0.85 : 0.72 }}
                  >
                    <span>{fmtDate(conv.updatedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <span className="kinetic-number" dir="ltr">
                        {conv.messages.length}
                      </span>{' '}
                      הודעות
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(conv.id)}
                  disabled={streaming}
                  aria-label={`מחיקת השיחה ${conv.title || 'שיחה חדשה'}`}
                  className="ai-coach-conv-delete focus-ring active:scale-[0.98] motion-reduce:active:scale-100"
                >
                  <Trash2 size={16} aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});
