// ============================================================================
// AiCoachPage (/ai-coach) — Unified Strength & Fitness AI Coach Hub
// ============================================================================
// Activates contextBuilder.ts (live training load, recovery, top exercises,
// cardio) + chat.ts (IndexedDB + Supabase cloud `ai_conversations`) with real-
// time SSE streaming via streamAiChat, AbortController Stop control, explicit
// Retry on error, App Store 5.1.2(i) consent ('coach' scope), and Google Play
// AiAnswerFooter reporting. Fresh Steel / Obsidian / High Contrast tokens only.

import { History, Plus, WifiOff } from 'lucide-react';
import { useId, useMemo } from 'react';
import { QuickPromptBar } from '../components/ai/QuickPromptBar';
import { AvailabilityGateCard } from '../components/ai/chat/AvailabilityGateCard';
import { CoachComposer } from '../components/ai/chat/CoachComposer';
import { CoachMessageLog } from '../components/ai/chat/CoachMessageLog';
import { CoachTelemetryStrip } from '../components/ai/chat/CoachTelemetryStrip';
import { CoachWelcomeView } from '../components/ai/chat/CoachWelcomeView';
import { ConversationList } from '../components/ai/chat/ConversationList';
import { useAiCoachChat } from '../components/ai/chat/useAiCoachChat';
import PageHeader from '../components/ui/PageHeader';
import { useAuth } from '../contexts/AuthContext';
import '../components/ai/ai-components.css';

export function AiCoachPage() {
  const uid = useId();
  const { clearGuest } = useAuth();
  const chat = useAiCoachChat();

  const {
    availability,
    aiContext,
    stalledExercise,
    conversations,
    activeConversation,
    mobileHistoryOpen,
    input,
    consent,
    streaming,
    pendingQuestion,
    streamingReply,
    error,
    showScrollPill,
    messages,
    isEmpty,
    canSend,
    sendBtnRef,
    inputRef,
    logEndRef,
    goBack,
    scrollToBottom,
    handleStop,
    handleNewChat,
    handleSelectConversation,
    handleDeleteConversation,
    handleSubmit,
    handleRetry,
    handlePickPrompt,
    handleTextareaKeyDown,
    handleChangeInput,
    toggleMobileHistory,
  } = chat;

  const consentId = `${uid}-consent`;

  const headerAction = useMemo(() => {
    if (availability.reason === 'guest' || availability.reason === 'unconfigured') {
      return undefined;
    }
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => toggleMobileHistory()}
          aria-expanded={mobileHistoryOpen}
          aria-label="היסטוריית שיחות"
          className="ai-coach-header-btn lg:hidden focus-ring"
        >
          <History size={16} aria-hidden="true" />
          <span>שיחות</span>
          {conversations.length > 0 && (
            <span
              className="kinetic-number text-[12px] font-bold"
              dir="ltr"
              style={{ color: 'var(--fs-accent-text)' }}
            >
              {conversations.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={handleNewChat}
          disabled={streaming}
          aria-label="שיחה חדשה"
          className="ai-coach-header-btn ai-coach-header-btn--primary focus-ring"
        >
          <Plus size={16} aria-hidden="true" />
          <span className="hidden sm:inline">שיחה חדשה</span>
        </button>
      </div>
    );
  }, [
    availability.reason,
    conversations.length,
    handleNewChat,
    mobileHistoryOpen,
    streaming,
    toggleMobileHistory,
  ]);

  return (
    <div
      className="min-h-screen min-h-[100dvh] flex flex-col"
      style={{ background: 'var(--fs-bg)' }}
      dir="rtl"
      lang="he"
    >
      <PageHeader
        title="מאמן AI"
        eyebrow="כוח, עומס והתאוששות לפי הנתונים שלכם"
        onBack={goBack}
        action={headerAction}
      />

      <div className="page-shell page-shell--wide pt-4">
        {availability.reason === 'guest' ? (
          <AvailabilityGateCard
            icon="login"
            title="מאמן AI אישי"
            body="שיחה עם מאמן כושר שמכיר את האימונים, העומס, השיאים וההתאוששות שלכם זמינה בחשבון מחובר."
            onSignIn={clearGuest}
          />
        ) : availability.reason === 'unconfigured' ? (
          <AvailabilityGateCard
            icon="unavailable"
            title="מאמן ה-AI אינו זמין כרגע"
            body="שירות ה-AI לא זמין כרגע בחיבור זה. נסו שוב מאוחר יותר."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-5 items-start">
            {/* Desktop persistent conversation history rail */}
            <aside
              aria-label="היסטוריית שיחות"
              className="ai-card hidden lg:flex flex-col p-4 sticky top-24"
            >
              <ConversationList
                conversations={conversations}
                activeId={activeConversation?.id ?? null}
                streaming={streaming}
                onSelect={handleSelectConversation}
                onNew={handleNewChat}
                onDelete={(id) => void handleDeleteConversation(id)}
              />
            </aside>

            {/* Active chat column */}
            <div className="flex flex-col gap-3.5 min-w-0">
              {/* Mobile collapsible conversation drawer */}
              {mobileHistoryOpen && (
                <section aria-label="רשימת שיחות" className="ai-card lg:hidden p-4">
                  <ConversationList
                    conversations={conversations}
                    activeId={activeConversation?.id ?? null}
                    streaming={streaming}
                    onSelect={handleSelectConversation}
                    onNew={handleNewChat}
                    onDelete={(id) => void handleDeleteConversation(id)}
                    onCloseMobile={() => toggleMobileHistory(false)}
                  />
                </section>
              )}

              {/* Offline banner (persisted conversations stay readable) */}
              {availability.isOffline && (
                <output className="ai-coach-offline-banner">
                  <WifiOff size={18} aria-hidden="true" className="shrink-0" />
                  <span>
                    אין חיבור לאינטרנט כרגע. אפשר לעיין בשיחות שמורות ולשלוח הודעות חדשות כשהחיבור
                    יחזור.
                  </span>
                </output>
              )}

              {/* Compact live telemetry strip grounding the coach */}
              <CoachTelemetryStrip aiContext={aiContext} />

              {/* Chat panel */}
              <section aria-label="אזור השיחה עם מאמן ה-AI" className="ai-card ai-coach-panel">
                <div
                  role="log"
                  aria-label="השיחה עם מאמן ה-AI"
                  className="grid gap-3 content-start flex-1"
                >
                  {isEmpty ? (
                    <>
                      <CoachWelcomeView
                        aiContext={aiContext}
                        stalledExercise={stalledExercise}
                        disabled={streaming || !availability.available}
                        onPickPrompt={handlePickPrompt}
                      />
                      <div ref={logEndRef} />
                    </>
                  ) : (
                    <CoachMessageLog
                      messages={messages}
                      conversationTitle={activeConversation?.title}
                      pendingQuestion={pendingQuestion}
                      streaming={streaming}
                      streamingReply={streamingReply}
                      showScrollPill={showScrollPill}
                      error={error}
                      logEndRef={logEndRef}
                      onScrollToBottom={scrollToBottom}
                      onRetry={handleRetry}
                    />
                  )}
                </div>

                {/* Quick prompts stay one tap away in active chats too */}
                {!isEmpty && !streaming && availability.available && (
                  <QuickPromptBar
                    context={aiContext}
                    stalledExercise={stalledExercise}
                    onSelect={handlePickPrompt}
                    disabled={streaming || !availability.available}
                    layout="scroll"
                    ariaLabel="שאלות המשך מהירות"
                  />
                )}

                {/* Sticky consent disclosure + message composer */}
                <CoachComposer
                  uid={uid}
                  consentId={consentId}
                  input={input}
                  consent={consent}
                  available={availability.available}
                  streaming={streaming}
                  canSend={canSend}
                  inputRef={inputRef}
                  sendBtnRef={sendBtnRef}
                  onChangeInput={handleChangeInput}
                  onSubmit={handleSubmit}
                  onStop={handleStop}
                  onKeyDown={handleTextareaKeyDown}
                />
              </section>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default AiCoachPage;
