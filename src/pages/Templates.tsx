/**
 * SparkOS Fitness - Templates Page (Premium Design System)
 * Double-Bezel Cards, Spring Physics, Search + Dismissible Tip + 3-Col Desktop Grid
 */

import { AnimatePresence, m } from 'framer-motion';
import { Plus, Search, Sparkles, X } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import PageHeader from '../components/ui/PageHeader';
import { useMountWhileOpen } from '../hooks/useMountWhileOpen';
import { type SegmentOption, SegmentedControl } from './progress/components/SegmentedControl';
import { CreateTemplateModal } from './templates/components/CreateTemplateModal';
import { TemplateList } from './templates/components/TemplateList';
import { ErrorState, LoadingState } from './templates/components/TemplateStates';
import { TemplateWalletStack } from './templates/components/TemplateWalletStack';
import { containerVariants, itemVariants } from './templates/constants';
import { useTemplates } from './templates/hooks/useTemplates';

const SmartWorkoutBuilderSheet = React.lazy(() =>
  import('../components/ai/SmartWorkoutBuilderSheet').then((mod) => ({
    default: mod.SmartWorkoutBuilderSheet,
  }))
);

const TIP_DISMISSED_KEY = 'sparkos_templates_tip_dismissed';
const VIEW_MODE_KEY = 'sparkos_templates_view';
type TemplateViewMode = 'grid' | 'wallet';

const VIEW_OPTIONS: readonly SegmentOption<TemplateViewMode>[] = [
  { key: 'grid', label: 'כרטיסים' },
  { key: 'wallet', label: 'ארנק' },
];

export default function Templates() {
  const [showSmartBuilder, setShowSmartBuilder] = useState(false);
  const smartBuilderMounted = useMountWhileOpen(showSmartBuilder);

  const {
    templates,
    isLoading,
    error,
    showCreateModal,
    setShowCreateModal,
    editingTemplate,
    setEditingTemplate,
    deletingIds,
    favoritingIds,
    favorites,
    regular,
    loadTemplates,
    handleCreate,
    handleUpdate,
    handleToggleFavorite,
    handleDelete,
    handleDuplicate,
    handleStartTemplate,
  } = useTemplates();

  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<TemplateViewMode>(() => {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === 'wallet' ? 'wallet' : 'grid';
    } catch {
      return 'grid';
    }
  });
  const handleViewModeChange = (next: TemplateViewMode) => {
    setViewMode(next);
    try {
      localStorage.setItem(VIEW_MODE_KEY, next);
    } catch {
      /* ignore storage errors */
    }
  };
  const [tipDismissed, setTipDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TIP_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  });

  const dismissTip = () => {
    setTipDismissed(true);
    try {
      localStorage.setItem(TIP_DISMISSED_KEY, 'true');
    } catch {
      /* ignore storage errors */
    }
  };

  const normalizedQuery = query.trim().toLowerCase();
  const filteredFavorites = useMemo(() => {
    if (!normalizedQuery) return favorites;
    return favorites.filter(
      (t) =>
        t.name.toLowerCase().includes(normalizedQuery) ||
        (t.exercises ?? []).some((ex) =>
          (ex.exerciseName || ex.name || '').toLowerCase().includes(normalizedQuery)
        )
    );
  }, [favorites, normalizedQuery]);

  const filteredRegular = useMemo(() => {
    if (!normalizedQuery) return regular;
    return regular.filter(
      (t) =>
        t.name.toLowerCase().includes(normalizedQuery) ||
        (t.exercises ?? []).some((ex) =>
          (ex.exerciseName || ex.name || '').toLowerCase().includes(normalizedQuery)
        )
    );
  }, [regular, normalizedQuery]);

  if (isLoading) return <LoadingState />;
  if (error) return <ErrorState onRetry={loadTemplates} />;

  const sheetTemplate = editingTemplate ?? undefined;

  return (
    <>
      <m.div
        style={{ background: 'var(--fs-bg)' }}
        dir="rtl"
        variants={containerVariants}
        initial="hidden"
        animate="show"
      >
        <PageHeader
          title="תבניות"
          eyebrow={
            <>
              <span dir="ltr">{templates.length}</span> תבניות אימון
            </>
          }
        />

        <div className="page-shell page-shell--wide page-stack" style={{ paddingTop: 12 }}>
          {/* Primary actions (AI Smart Builder + New Template) + quick search bar */}
          <m.div
            variants={itemVariants}
            className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap"
          >
            <div className="flex items-center gap-2.5 flex-wrap">
              <m.button
                type="button"
                whileTap={{ scale: 0.98 }}
                onClick={() => setShowSmartBuilder(true)}
                className="btn-primary focus-ring sm:!w-auto sm:px-5 shrink-0 inline-flex items-center justify-center gap-2"
                style={{ minHeight: 44 }}
                aria-label="בנייה חכמה של אימון בעזרת AI"
              >
                <Sparkles size={17} strokeWidth={2.25} aria-hidden="true" />
                <span>בנייה חכמה (AI)</span>
              </m.button>

              {templates.length > 0 && (
                <m.button
                  type="button"
                  whileTap={{ scale: 0.98 }}
                  onClick={() => setShowCreateModal(true)}
                  className="cta-secondary sm:!w-auto sm:px-6 shrink-0"
                  aria-label="יצירת תבנית חדשה"
                >
                  <Plus size={18} strokeWidth={2.25} aria-hidden="true" />
                  תבנית חדשה
                </m.button>
              )}
            </div>

            {templates.length >= 4 && (
              <div className="relative flex-1 min-w-[200px]">
                <Search
                  size={16}
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    insetInlineStart: 14,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--fs-muted)',
                    pointerEvents: 'none',
                  }}
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="חיפוש תבנית או תרגיל..."
                  aria-label="חיפוש תבניות"
                  className="w-full focus-ring"
                  style={{
                    minHeight: 46,
                    paddingInlineStart: 40,
                    paddingInlineEnd: 14,
                    background: 'var(--fs-surface)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 12,
                    color: 'var(--fs-ink)',
                    fontFamily: 'var(--font-body)',
                    fontSize: 14,
                  }}
                />
              </div>
            )}
            {templates.length >= 2 && (
              <div style={{ minWidth: 168 }}>
                <SegmentedControl
                  options={VIEW_OPTIONS}
                  value={viewMode}
                  onChange={handleViewModeChange}
                  ariaLabel="תצוגת תבניות"
                  idPrefix="templates-view"
                />
              </div>
            )}
          </m.div>

          {templates.length > 0 && !tipDismissed && (
            <m.div
              variants={itemVariants}
              className="fs-tip-banner flex items-start justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontWeight: 600,
                    fontSize: 15,
                    letterSpacing: '-0.015em',
                    color: 'var(--fs-ink)',
                    margin: '0 0 4px',
                  }}
                >
                  תבנית = רשימת התרגילים של אימון קבוע
                </p>
                <p
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontSize: 13.5,
                    lineHeight: 1.45,
                    letterSpacing: '-0.01em',
                    color: 'var(--fs-muted)',
                    margin: 0,
                  }}
                >
                  &quot;התחלת אימון&quot; פותחת את האימון לפי התבנית. &quot;עריכה&quot; מאפשרת לשנות
                  סטים, חזרות, מנוחה וסדר תרגילים.
                </p>
              </div>
              <button
                type="button"
                onClick={dismissTip}
                aria-label="הסתרת ההסבר"
                className="w-11 h-11 rounded-lg flex items-center justify-center shrink-0 hover:bg-[var(--fs-surface-2)] focus-ring"
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--fs-muted)',
                  cursor: 'pointer',
                }}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </m.div>
          )}

          {normalizedQuery && filteredFavorites.length === 0 && filteredRegular.length === 0 ? (
            <div
              className="fs-surface-card text-center py-10 px-4 space-y-2"
              style={{ borderRadius: 'var(--radius-card)' }}
            >
              <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--fs-heading)', margin: 0 }}>
                לא נמצאו תבניות התואמות ל־&quot;{query.trim()}&quot;
              </p>
              <button
                type="button"
                onClick={() => setQuery('')}
                className="cta-ghost focus-ring"
                style={{ marginInline: 'auto' }}
              >
                ניקוי החיפוש
              </button>
            </div>
          ) : viewMode === 'wallet' && filteredFavorites.length + filteredRegular.length > 0 ? (
            <TemplateWalletStack
              templates={[...filteredFavorites, ...filteredRegular]}
              deletingIds={deletingIds}
              favoritingIds={favoritingIds}
              onStart={handleStartTemplate}
              onEdit={setEditingTemplate}
              onToggleFavorite={handleToggleFavorite}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
            />
          ) : (
            <TemplateList
              favorites={filteredFavorites}
              regular={filteredRegular}
              deletingIds={deletingIds}
              favoritingIds={favoritingIds}
              onStart={handleStartTemplate}
              onEdit={setEditingTemplate}
              onToggleFavorite={handleToggleFavorite}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
              onCreateClick={() => setShowCreateModal(true)}
            />
          )}
        </div>
      </m.div>

      <AnimatePresence>
        {(showCreateModal || editingTemplate) && (
          <CreateTemplateModal
            key={editingTemplate?.id ?? 'new-template'}
            template={sheetTemplate}
            onClose={() => {
              setShowCreateModal(false);
              setEditingTemplate(null);
            }}
            onCreate={editingTemplate ? handleUpdate : handleCreate}
          />
        )}
      </AnimatePresence>

      {smartBuilderMounted && (
        <React.Suspense fallback={null}>
          <SmartWorkoutBuilderSheet
            isOpen={showSmartBuilder}
            onClose={() => setShowSmartBuilder(false)}
            onTemplateSaved={() => {
              void loadTemplates();
            }}
          />
        </React.Suspense>
      )}
    </>
  );
}
